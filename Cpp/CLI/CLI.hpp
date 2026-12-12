#pragma once

#include <string>
#include <vector>

namespace crtdisplaykit::cli {

/// What a run of the command-line tool printed, as UTF-8, and its exit status: 0, 1 for a failure, or 64 for a usage
/// error.
struct Result {
    int status = 0;
    std::string output;
    std::string errors;
};

/// Runs `crtdisplaykit` with its arguments, as UTF-8 and without the program's name: the Swift package's command-line
/// tool, with the same commands, options, output, and exit statuses. Relative paths resolve against the current
/// directory. It renders on the CPU.
Result run(const std::vector<std::string>& arguments);

} // namespace crtdisplaykit::cli
