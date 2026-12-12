#pragma once

#include "VICE.hpp"

#include <stdexcept>
#include <string>
#include <string_view>

namespace crtdisplaykit {

/// Why a VICE JSON configuration could not be read. The messages are the Swift package's.
class VICEConfigurationError : public std::runtime_error {
public:
    enum class Kind {
        /// Text that is not a JSON object, or a key that is missing or holds the wrong type.
        invalidJSON,
        unexpectedKeys,
        unsupportedVersion,
        outOfRange,
        invalidValue,
    };

    VICEConfigurationError(Kind kind, const std::string& message) : std::runtime_error(message), kind_(kind) {}

    Kind kind() const { return kind_; }

private:
    Kind kind_;
};

/// The versioned JSON configuration of the VICE renderer, the Swift package's `VICEConfiguration`: `version`, VICE's
/// integer settings on its resource scales under `brightness`, `contrast`, `saturation`, `tint`, `gamma`, `blur`,
/// `scanline_shade`, `odd_line_phase`, and `odd_line_offset`, `delay_line` (`full` or `u-only`), and `vicii_model`
/// (`6569r1`, `6569`, or `8565`). Every key is required and no other is allowed.
namespace VICEConfiguration {

inline constexpr int currentVersion = 1;

/// The validated settings of a configuration. Checks the keys, then the version, the ranges, the delay line, and the
/// model, in that order. Throws `VICEConfigurationError`.
VICESettings settings(std::string_view json);

/// The settings as a configuration, pretty-printed with sorted keys, as the Swift package writes it.
std::string json(const VICESettings& settings);

/// The default settings' configuration, which `crtdisplaykit config` prints.
inline std::string defaultJSON() { return json(VICESettings{}); }

} // namespace VICEConfiguration

} // namespace crtdisplaykit
