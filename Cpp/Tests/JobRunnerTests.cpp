// Drives crtdisplaykit-jobs.exe as a caller does: job files in a folder, runners started with the folder, answers
// read back. Checks that the runner is a GUI program, so it never opens a console window; renders, indexed export,
// and palettes into a folder with a non-ASCII, percent, and ampersand name; error and usage statuses; malformed jobs;
// start jobs, which start a program with arguments that need quoting; and a burst of jobs claimed by several runners
// at once, each answered exactly once.
//
// Usage: crtdisplaykit-job-runner-tests <crtdisplaykit-jobs.exe> <C64 picture.png>

#include "WindowsText.hpp"

#include <lodepng.h>

#include <array>
#include <chrono>
#include <cstdio>
#include <filesystem>
#include <fstream>
#include <map>
#include <string>
#include <thread>
#include <vector>

namespace fs = std::filesystem;
using crtdisplaykit::cli::utf8;
using crtdisplaykit::cli::wide;

namespace {

int failures = 0;

void check(bool condition, const std::string& what) {
    std::printf("%s %s\n", condition ? "PASS" : "FAIL", what.c_str());
    if (!condition) ++failures;
}

std::string pathText(const fs::path& path) { return utf8(path.wstring()); }

struct Answer {
    int status = -1;
    std::vector<std::string> output;
    std::vector<std::string> errors;
};

class Folder {
public:
    Folder(fs::path runner, fs::path jobs) : runner_(std::move(runner)), jobs_(std::move(jobs)) {
        fs::create_directories(jobs_);
    }

    /// Writes a job as a caller does: a temporary name, then the rename.
    void write(const std::string& id, const std::string& text) {
        fs::path tmp = jobs_ / (id + ".tmp");
        std::ofstream(tmp, std::ios::binary) << text;
        fs::rename(tmp, jobs_ / (id + ".job"));
    }

    void submit(const std::string& id, const std::vector<std::string>& arguments) {
        std::string text;
        for (const std::string& argument : arguments) text += "arg=" + argument + "\n";
        write(id, text + "end\n");
    }

    HANDLE start() {
        std::wstring commandLine = L"\"" + runner_.wstring() + L"\" \"" + jobs_.wstring() + L"\"";
        STARTUPINFOW startup{};
        startup.cb = sizeof startup;
        PROCESS_INFORMATION process{};
        if (!CreateProcessW(runner_.c_str(), commandLine.data(), nullptr, nullptr, FALSE, 0, nullptr, nullptr, &startup,
                            &process)) {
            return nullptr;
        }
        CloseHandle(process.hThread);
        return process.hProcess;
    }

    /// The answer, read and deleted, or a status of -1 after the timeout.
    Answer wait(const std::string& id, std::chrono::seconds timeout = std::chrono::seconds(60)) {
        fs::path done = jobs_ / (id + ".done");
        auto deadline = std::chrono::steady_clock::now() + timeout;
        while (!fs::exists(done)) {
            if (std::chrono::steady_clock::now() > deadline) return {};
            std::this_thread::sleep_for(std::chrono::milliseconds(5));
        }
        std::ifstream in(done, std::ios::binary);
        std::string text((std::istreambuf_iterator<char>(in)), std::istreambuf_iterator<char>());
        in.close();
        fs::remove(done);
        Answer answer;
        bool ended = false;
        std::size_t start = 0;
        while (start < text.size()) {
            std::size_t end = text.find('\n', start);
            std::string line = text.substr(start, end - start);
            start = end == std::string::npos ? text.size() : end + 1;
            if (line.rfind("exit=", 0) == 0) answer.status = std::stoi(line.substr(5));
            else if (line.rfind("out=", 0) == 0) answer.output.push_back(line.substr(4));
            else if (line.rfind("err=", 0) == 0) answer.errors.push_back(line.substr(4));
            else if (line == "end") ended = true;
        }
        if (!ended) answer.status = -2;
        return answer;
    }

    /// Runs one job with one runner and waits for both.
    Answer run(const std::string& id, const std::vector<std::string>& arguments) {
        submit(id, arguments);
        HANDLE process = start();
        Answer answer = wait(id);
        if (process) {
            WaitForSingleObject(process, 60000);
            CloseHandle(process);
        }
        return answer;
    }

    std::vector<std::string> files() const {
        std::vector<std::string> names;
        for (const auto& entry : fs::directory_iterator(jobs_)) names.push_back(pathText(entry.path().filename()));
        return names;
    }

private:
    fs::path runner_;
    fs::path jobs_;
};

bool contains(const std::vector<std::string>& lines, const std::string& line) {
    for (const std::string& candidate : lines) {
        if (candidate == line) return true;
    }
    return false;
}

/// The PNG's size and color type, or zeros.
std::array<unsigned, 3> inspect(const fs::path& path) {
    std::ifstream in(path, std::ios::binary);
    std::vector<unsigned char> data((std::istreambuf_iterator<char>(in)), std::istreambuf_iterator<char>());
    lodepng::State state;
    unsigned width = 0;
    unsigned height = 0;
    if (data.empty() || lodepng_inspect(&width, &height, &state, data.data(), data.size())) return {0, 0, 0};
    return {width, height, static_cast<unsigned>(state.info_png.color.colortype)};
}

/// The subsystem in the executable's PE header: 2 for a GUI program, 3 for a console one.
int subsystem(const fs::path& executable) {
    std::ifstream in(executable, std::ios::binary);
    std::vector<unsigned char> header(4096);
    in.read(reinterpret_cast<char*>(header.data()), static_cast<std::streamsize>(header.size()));
    auto read32 = [&](std::size_t offset) {
        return header[offset] | header[offset + 1] << 8 | header[offset + 2] << 16 | header[offset + 3] << 24;
    };
    std::size_t pe = static_cast<std::size_t>(read32(0x3C));
    if (pe + 24 + 70 > header.size() || read32(pe) != 0x00004550) return -1;
    std::size_t optional = pe + 24;
    return header[optional + 68] | header[optional + 69] << 8;
}

} // namespace

int wmain(int argc, wchar_t** argv) {
    if (argc != 3) {
        std::fprintf(stderr, "usage: crtdisplaykit-job-runner-tests <crtdisplaykit-jobs.exe> <C64 picture.png>\n");
        return 64;
    }
    fs::path runner = fs::absolute(argv[1]);
    fs::path picture = fs::absolute(argv[2]);
    check(subsystem(runner) == IMAGE_SUBSYSTEM_WINDOWS_GUI, "the runner is a GUI program, so it has no console");

    fs::path work = fs::temp_directory_path() / (L"crtdisplaykit-job-runner-tests-" + std::to_wstring(GetCurrentProcessId()));
    fs::remove_all(work);
    // Letters outside the ANSI code page, a cmd variable and cmd metacharacters, which a command line through cmd.exe
    // would garble or expand.
    fs::path awkward = work / L"József Ő 漢字 %PATH% & (x)";
    fs::create_directories(awkward);
    fs::copy_file(picture, awkward / "in.png");
    Folder folder(runner, work / "jobs");
    std::string input = pathText(awkward / "in.png");

    Answer render = folder.run("render", {"--render", "2x", input, pathText(awkward / "out.png")});
    check(render.status == 0, "render: exit status 0");
    check(contains(render.output, "wrote: " + pathText(awkward / "out.png")), "render: reports the output path");
    check(contains(render.output, "output: 600x400 RGBA"), "render: 600x400 output");
    check((inspect(awkward / "out.png") == std::array<unsigned, 3>{600, 400, LCT_RGBA}), "render: 600x400 RGBA PNG");

    Answer indexed = folder.run("indexed", {input, pathText(awkward / "indexed.png")});
    check(indexed.status == 0 && contains(indexed.output, "output: canonical indexed PNG"), "indexed export");
    check(inspect(awkward / "indexed.png")[2] == LCT_PALETTE, "indexed export: an indexed PNG");

    Answer palette = folder.run("palette", {"--palette", pathText(awkward / "palette.png")});
    check(palette.status == 0 && (inspect(awkward / "palette.png") == std::array<unsigned, 3>{256, 20, LCT_RGBA}),
          "palette: 256x20 RGBA PNG");

    Answer missing = folder.run("missing", {"--render", "2x", pathText(awkward / "missing.png"), pathText(awkward / "x.png")});
    check(missing.status == 1, "missing input: exit status 1");
    check(!missing.errors.empty()
              && missing.errors[0] == "error: could not decode PNG at " + pathText(awkward / "missing.png"),
          "missing input: the error names the path");

    Answer usage = folder.run("usage", {"--render", "5x", input});
    check(usage.status == 64 && !usage.errors.empty() && usage.errors[0] == "error: invalid scale 5x; expected 2 or 3",
          "usage error: exit status 64 and its message");

    folder.write("incomplete", "arg=--version\n");
    HANDLE process = folder.start();
    Answer incomplete = folder.wait("incomplete");
    check(incomplete.status == 64 && contains(incomplete.errors, "error: incomplete job"), "a job without end: 64");
    WaitForSingleObject(process, 60000);
    CloseHandle(process);

    Answer version = folder.run("version", {"--version"});
    check(version.status == 0 && version.output.size() == 1, "version");

    // A start job starts a second runner on its own folder. The folder's name has spaces and needs quoting, and its
    // trailing backslash would escape the closing quote if it were not doubled. The second runner answers there.
    Folder second(runner, awkward / "started jobs");
    second.submit("second", {"--version"});
    folder.write("start", "start=" + pathText(runner) + "\narg=" + pathText(awkward / "started jobs") + "\\\nend\n");
    process = folder.start();
    Answer start = folder.wait("start");
    check(start.status == 0 && start.errors.empty(), "start: exit status 0 once the program has started");
    Answer secondAnswer = second.wait("second");
    check(secondAnswer.status == 0 && secondAnswer.output == version.output,
          "start: the started program read its quoted argument and answered in that folder");
    WaitForSingleObject(process, 60000);
    CloseHandle(process);

    Answer startMissing = [&] {
        folder.write("start-missing", "start=" + pathText(awkward / "missing.exe") + "\nend\n");
        HANDLE starter = folder.start();
        Answer answer = folder.wait("start-missing");
        WaitForSingleObject(starter, 60000);
        CloseHandle(starter);
        return answer;
    }();
    check(startMissing.status == 1 && !startMissing.errors.empty()
              && startMissing.errors[0].rfind("error: could not start " + pathText(awkward / "missing.exe"), 0) == 0,
          "start: a missing program is answered with exit status 1 and names it");

    folder.write("start-late", "arg=--version\nstart=" + pathText(runner) + "\nend\n");
    process = folder.start();
    Answer late = folder.wait("start-late");
    check(late.status == 64, "start: a start line after the first line is invalid: 64");
    WaitForSingleObject(process, 60000);
    CloseHandle(process);

    // A burst: 24 jobs and 8 runners started together. Each job must be answered once, and nothing may be left behind.
    constexpr int jobs = 24;
    for (int i = 0; i < jobs; ++i) {
        folder.submit("burst-" + std::to_string(i), {"--palette", pathText(awkward / ("burst-" + std::to_string(i) + ".png"))});
    }
    std::vector<HANDLE> runners;
    for (int i = 0; i < 8; ++i) runners.push_back(folder.start());
    int answered = 0;
    for (int i = 0; i < jobs; ++i) {
        Answer answer = folder.wait("burst-" + std::to_string(i));
        if (answer.status == 0) ++answered;
    }
    for (HANDLE started : runners) {
        if (!started) continue;
        WaitForSingleObject(started, 60000);
        CloseHandle(started);
    }
    check(answered == jobs, "burst: " + std::to_string(answered) + " of " + std::to_string(jobs) + " jobs answered");
    std::vector<std::string> left = folder.files();
    std::string names;
    for (const std::string& name : left) names += " " + name;
    check(left.empty(), "burst: nothing left in the job folder, so no job was answered twice" + names);

    if (failures == 0) fs::remove_all(work);
    std::printf("%s: %d failure(s)\n", failures == 0 ? "passed" : "FAILED", failures);
    return failures == 0 ? 0 : 1;
}
