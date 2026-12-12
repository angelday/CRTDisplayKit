#pragma once

#include <cstdint>
#include <span>
#include <string>
#include <string_view>
#include <vector>

namespace crtdisplaykit::testing {

/// A parsed JSON value. Numbers keep their text, so that a float reads back with one correct rounding.
class Json {
public:
    enum class Kind { null, boolean, number, string, array, object };

    static Json parse(std::string_view text);

    Kind kind() const { return kind_; }
    const Json& operator[](const std::string& key) const;
    const Json& operator[](std::size_t index) const;
    bool has(const std::string& key) const;
    std::size_t size() const;
    const std::vector<Json>& items() const;
    /// An object's keys in file order.
    const std::vector<std::string>& keys() const;

    const std::string& string() const;
    bool boolean() const;
    std::int64_t integer() const;
    /// The number as a `float`, for values Swift wrote as `Float`.
    float number() const;
    /// The number as a `double`, for values Swift wrote as `Double`.
    double real() const;

private:
    Kind kind_ = Kind::null;
    bool boolean_ = false;
    /// A string's value or a number's text.
    std::string text_;
    /// An array's items, or an object's values in the order of `keys_`.
    std::vector<Json> items_;
    std::vector<std::string> keys_;

    friend class JsonParser;
};

/// Standard base64 with padding.
std::vector<std::uint8_t> base64Decode(std::string_view text);

/// Lowercase hexadecimal SHA-256.
std::string sha256(std::span<const std::uint8_t> bytes);

std::vector<std::uint8_t> readFile(const std::string& path);

} // namespace crtdisplaykit::testing
