// crtdisplaykit-jobs: the command-line tool for callers that cannot start a console program without a window, such as
// a script that can only open a program through the Windows shell, which passes it no arguments. It is a Windows GUI
// program that opens no window: it takes each job from its job folder, runs crtdisplaykit with the job's arguments, and
// answers with the exit status and output, until no job is left.
//
// The job folder is the folder the first argument names, or crtdisplaykit-jobs in the user's temporary folder
// (GetTempPathW). A caller:
//   1. writes <id>.tmp in the folder, UTF-8 lines: "arg=<argument>" for each argument in order, then "end";
//   2. renames it to <id>.job, so that a runner never reads part of it;
//   3. starts crtdisplaykit-jobs.exe;
//   4. waits for <id>.done, reads it, and deletes it: "exit=<status>", then "out=<line>" for each line of standard
//      output and "err=<line>" for each line of standard error, then "end".
// A job whose first line is "start=<program>" starts that program with the job's arguments instead, without a console
// window, and is answered as soon as the program has started: exit=0, or exit=1 with the reason. It is for callers that
// must open another program with arguments, such as an emulator for a file they wrote.
// Paths in arguments should be absolute: the runner's current directory is whatever started it. Several callers and
// runners may share the folder; every job is answered once.

#include "CLI.hpp"
#include "WindowsText.hpp"

#include <shellapi.h>

#include <string>
#include <vector>

namespace {

using crtdisplaykit::cli::wide;

bool readFile(const std::wstring& path, std::string& out) {
    HANDLE file = CreateFileW(path.c_str(), GENERIC_READ, FILE_SHARE_READ, nullptr, OPEN_EXISTING, 0, nullptr);
    if (file == INVALID_HANDLE_VALUE) return false;
    LARGE_INTEGER size{};
    bool ok = GetFileSizeEx(file, &size) && size.QuadPart < (1 << 24);
    if (ok) {
        out.assign(static_cast<std::size_t>(size.QuadPart), '\0');
        DWORD read = 0;
        ok = out.empty() || (ReadFile(file, out.data(), static_cast<DWORD>(out.size()), &read, nullptr) && read == out.size());
    }
    CloseHandle(file);
    return ok;
}

bool writeFile(const std::wstring& path, const std::string& data) {
    HANDLE file = CreateFileW(path.c_str(), GENERIC_WRITE, 0, nullptr, CREATE_ALWAYS, 0, nullptr);
    if (file == INVALID_HANDLE_VALUE) return false;
    DWORD written = 0;
    bool ok = WriteFile(file, data.data(), static_cast<DWORD>(data.size()), &written, nullptr) && written == data.size();
    CloseHandle(file);
    return ok;
}

std::vector<std::wstring> pendingJobs(const std::wstring& folder) {
    std::vector<std::wstring> ids;
    WIN32_FIND_DATAW found;
    HANDLE find = FindFirstFileW((folder + L"*.job").c_str(), &found);
    if (find == INVALID_HANDLE_VALUE) return ids;
    do {
        std::wstring name = found.cFileName;
        // FindFirstFileW also matches short names; take only what ends in .job.
        if (name.size() > 4 && _wcsicmp(name.c_str() + name.size() - 4, L".job") == 0) {
            ids.push_back(name.substr(0, name.size() - 4));
        }
    } while (FindNextFileW(find, &found));
    FindClose(find);
    return ids;
}

std::vector<std::string> lines(const std::string& text) {
    std::vector<std::string> out;
    std::size_t start = 0;
    while (start < text.size()) {
        std::size_t end = text.find('\n', start);
        if (end == std::string::npos) end = text.size();
        std::string line = text.substr(start, end - start);
        if (!line.empty() && line.back() == '\r') line.pop_back();
        out.push_back(std::move(line));
        start = end + 1;
    }
    return out;
}

/// An argument as CommandLineToArgvW and the C runtime read it back: quoted when it is empty or holds white space or a
/// quote, with the backslashes before a quote, and before the closing quote, doubled.
std::wstring quoted(const std::wstring& argument) {
    if (!argument.empty() && argument.find_first_of(L" \t\n\v\"") == std::wstring::npos) return argument;
    std::wstring out = L"\"";
    std::size_t backslashes = 0;
    for (wchar_t character : argument) {
        if (character == L'\\') {
            ++backslashes;
            continue;
        }
        out.append(character == L'"' ? backslashes * 2 + 1 : backslashes, L'\\');
        backslashes = 0;
        out += character;
    }
    out.append(backslashes * 2, L'\\');
    out += L'"';
    return out;
}

/// Starts a program without waiting for it. A console program gets no console window. The working folder is the
/// program's own, for programs that look for their files beside them.
crtdisplaykit::cli::Result startProgram(const std::string& program, const std::vector<std::string>& arguments) {
    const std::wstring path = wide(program);
    std::wstring commandLine = quoted(path);
    for (const std::string& argument : arguments) commandLine += L" " + quoted(wide(argument));
    const std::size_t separator = path.find_last_of(L"\\/");
    const std::wstring folder = separator == std::wstring::npos ? std::wstring() : path.substr(0, separator);
    STARTUPINFOW startup{};
    startup.cb = sizeof startup;
    PROCESS_INFORMATION process{};
    if (!CreateProcessW(path.c_str(), commandLine.data(), nullptr, nullptr, FALSE, CREATE_NO_WINDOW, nullptr,
                        folder.empty() ? nullptr : folder.c_str(), &startup, &process)) {
        return {1, "", "error: could not start " + program + " (Windows error " + std::to_string(GetLastError()) + ")\n"};
    }
    // The caller that started this runner may bring its windows to the front; let the program do the same.
    AllowSetForegroundWindow(process.dwProcessId);
    CloseHandle(process.hThread);
    CloseHandle(process.hProcess);
    return {0, "", ""};
}

crtdisplaykit::cli::Result runJob(const std::string& job) {
    std::string program;
    std::vector<std::string> arguments;
    bool complete = false;
    bool first = true;
    for (const std::string& line : lines(job)) {
        if (complete) return {64, "", "error: text after end in the job\n"};
        if (line == "end") {
            complete = true;
        } else if (line.rfind("arg=", 0) == 0) {
            arguments.push_back(line.substr(4));
        } else if (first && line.size() > 6 && line.rfind("start=", 0) == 0) {
            program = line.substr(6);
        } else {
            return {64, "", "error: invalid job line " + line + "\n"};
        }
        first = false;
    }
    if (!complete) return {64, "", "error: incomplete job\n"};
    if (!program.empty()) return startProgram(program, arguments);
    try {
        return crtdisplaykit::cli::run(arguments);
    } catch (const std::exception& error) {
        return {1, "", std::string("error: ") + error.what() + "\n"};
    } catch (...) {
        return {1, "", "error: unknown failure\n"};
    }
}

std::wstring jobFolder() {
    std::wstring folder;
    int count = 0;
    if (LPWSTR* arguments = CommandLineToArgvW(GetCommandLineW(), &count)) {
        if (count > 1) folder = arguments[1];
        LocalFree(arguments);
    }
    if (folder.empty()) {
        wchar_t temp[MAX_PATH + 1];
        DWORD length = GetTempPathW(MAX_PATH + 1, temp);
        if (length == 0 || length > MAX_PATH) return {};
        folder = std::wstring(temp, length) + L"crtdisplaykit-jobs";
    }
    if (folder.back() != L'\\' && folder.back() != L'/') folder += L'\\';
    return folder;
}

} // namespace

int WINAPI wWinMain(HINSTANCE, HINSTANCE, PWSTR, int) {
    // Windows shows the working-in-background pointer for a program the shell starts until the program reads its
    // message queue, for up to seconds. This program has no window, so it reads the empty queue once now.
    MSG message;
    PeekMessageW(&message, nullptr, 0, 0, PM_NOREMOVE);

    const std::wstring folder = jobFolder();
    if (folder.empty()) return 1;
    CreateDirectoryW(folder.c_str(), nullptr);

    // Claim and run jobs until a pass claims none. Renaming <id>.job is not a claim: two runners that open it before
    // either renames it both succeed, since the second rename moves the file to the name it already has. Creating
    // <id>.lock with CREATE_NEW is atomic, so exactly one runner takes the lock; it moves the job to <id>.run under the
    // lock and deletes the lock last, so a runner that takes the lock after that finds no job left.
    for (bool claimedAny = true; claimedAny;) {
        claimedAny = false;
        for (const std::wstring& id : pendingJobs(folder)) {
            const std::wstring lock = folder + id + L".lock";
            const std::wstring run = folder + id + L".run";
            HANDLE locked = CreateFileW(lock.c_str(), GENERIC_WRITE, 0, nullptr, CREATE_NEW, 0, nullptr);
            if (locked == INVALID_HANDLE_VALUE) continue;
            CloseHandle(locked);
            if (!MoveFileExW((folder + id + L".job").c_str(), run.c_str(), 0)) {
                DeleteFileW(lock.c_str());
                continue;
            }
            claimedAny = true;

            std::string job;
            crtdisplaykit::cli::Result result =
                readFile(run, job) ? runJob(job) : crtdisplaykit::cli::Result{1, "", "error: could not read the job\n"};
            std::string answer = "exit=" + std::to_string(result.status) + "\n";
            for (const std::string& line : lines(result.output)) answer += "out=" + line + "\n";
            for (const std::string& line : lines(result.errors)) answer += "err=" + line + "\n";
            answer += "end\n";

            // Written under a name callers ignore, then renamed, so that a caller never reads part of it.
            const std::wstring partial = folder + id + L".partial";
            if (writeFile(partial, answer)) {
                MoveFileExW(partial.c_str(), (folder + id + L".done").c_str(), MOVEFILE_REPLACE_EXISTING);
            }
            DeleteFileW(run.c_str());
            DeleteFileW(lock.c_str());
        }
    }
    return 0;
}
