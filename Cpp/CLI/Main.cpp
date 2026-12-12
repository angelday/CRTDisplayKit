// crtdisplaykit: the command-line tool as a console program.

#include "CLI.hpp"

#ifdef _WIN32
#include "WindowsText.hpp"

namespace {

/// Writes UTF-8 to a console as UTF-16, whatever its code page, and to a file or pipe as UTF-8 bytes.
void write(DWORD stream, const std::string& text) {
    if (text.empty()) return;
    HANDLE handle = GetStdHandle(stream);
    if (handle == nullptr || handle == INVALID_HANDLE_VALUE) return;
    DWORD mode = 0;
    DWORD written = 0;
    if (GetConsoleMode(handle, &mode)) {
        std::wstring utf16 = crtdisplaykit::cli::wide(text);
        WriteConsoleW(handle, utf16.data(), static_cast<DWORD>(utf16.size()), &written, nullptr);
    } else {
        WriteFile(handle, text.data(), static_cast<DWORD>(text.size()), &written, nullptr);
    }
}

} // namespace

int wmain(int argc, wchar_t** argv) {
    std::vector<std::string> arguments;
    for (int i = 1; i < argc; ++i) arguments.push_back(crtdisplaykit::cli::utf8(argv[i]));
    crtdisplaykit::cli::Result result = crtdisplaykit::cli::run(arguments);
    write(STD_OUTPUT_HANDLE, result.output);
    write(STD_ERROR_HANDLE, result.errors);
    return result.status;
}

#else
#include <cstdio>

int main(int argc, char** argv) {
    std::vector<std::string> arguments(argv + 1, argv + argc);
    crtdisplaykit::cli::Result result = crtdisplaykit::cli::run(arguments);
    std::fwrite(result.output.data(), 1, result.output.size(), stdout);
    std::fflush(stdout);
    std::fwrite(result.errors.data(), 1, result.errors.size(), stderr);
    return result.status;
}
#endif
