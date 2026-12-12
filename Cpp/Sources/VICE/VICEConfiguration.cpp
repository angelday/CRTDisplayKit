#include "crtdisplaykit/VICEConfiguration.hpp"

#include <algorithm>
#include <array>
#include <cctype>
#include <cstdint>
#include <optional>
#include <utility>
#include <vector>

namespace crtdisplaykit {

namespace {

using Kind = VICEConfigurationError::Kind;

/// A JSON value: enough of one to check a configuration's keys and the types of its values.
struct Value {
    enum class Type { null, boolean, number, string, array, object };
    Type type = Type::null;
    /// A string's value, or a number's text.
    std::string text;
    std::vector<std::pair<std::string, Value>> members;
};

class Parser {
public:
    explicit Parser(std::string_view text) : text_(text) {}

    Value document() {
        Value value = parseValue(0);
        skipWhitespace();
        if (position_ != text_.size()) fail("unexpected text after the value");
        return value;
    }

private:
    [[noreturn]] void fail(const std::string& message) const {
        throw VICEConfigurationError(Kind::invalidJSON,
                                     "invalid JSON: " + message + " at offset " + std::to_string(position_));
    }

    void skipWhitespace() {
        while (position_ < text_.size()
               && (text_[position_] == ' ' || text_[position_] == '\t' || text_[position_] == '\n'
                   || text_[position_] == '\r')) {
            ++position_;
        }
    }

    bool consume(char c) {
        skipWhitespace();
        if (position_ < text_.size() && text_[position_] == c) {
            ++position_;
            return true;
        }
        return false;
    }

    void expectLiteral(std::string_view literal) {
        if (text_.substr(position_, literal.size()) != literal) fail("invalid literal");
        position_ += literal.size();
    }

    Value parseValue(int depth) {
        if (depth > 64) fail("too deeply nested");
        skipWhitespace();
        if (position_ >= text_.size()) fail("unexpected end");
        Value value;
        char c = text_[position_];
        if (c == '{') {
            ++position_;
            value.type = Value::Type::object;
            if (consume('}')) return value;
            do {
                skipWhitespace();
                if (position_ >= text_.size() || text_[position_] != '"') fail("expected a key");
                std::string key = parseString();
                if (!consume(':')) fail("expected ':'");
                value.members.emplace_back(std::move(key), parseValue(depth + 1));
            } while (consume(','));
            if (!consume('}')) fail("expected ',' or '}'");
        } else if (c == '[') {
            ++position_;
            value.type = Value::Type::array;
            if (consume(']')) return value;
            do {
                value.members.emplace_back(std::string(), parseValue(depth + 1));
            } while (consume(','));
            if (!consume(']')) fail("expected ',' or ']'");
        } else if (c == '"') {
            value.type = Value::Type::string;
            value.text = parseString();
        } else if (c == 't') {
            expectLiteral("true");
            value.type = Value::Type::boolean;
        } else if (c == 'f') {
            expectLiteral("false");
            value.type = Value::Type::boolean;
        } else if (c == 'n') {
            expectLiteral("null");
        } else {
            value.type = Value::Type::number;
            value.text = parseNumber();
        }
        return value;
    }

    std::string parseNumber() {
        std::size_t start = position_;
        auto digits = [&] {
            std::size_t first = position_;
            while (position_ < text_.size() && std::isdigit(static_cast<unsigned char>(text_[position_]))) ++position_;
            return position_ > first;
        };
        if (position_ < text_.size() && text_[position_] == '-') ++position_;
        if (position_ < text_.size() && text_[position_] == '0') {
            ++position_;
        } else if (!digits()) {
            fail("invalid value");
        }
        if (position_ < text_.size() && text_[position_] == '.') {
            ++position_;
            if (!digits()) fail("invalid number");
        }
        if (position_ < text_.size() && (text_[position_] == 'e' || text_[position_] == 'E')) {
            ++position_;
            if (position_ < text_.size() && (text_[position_] == '+' || text_[position_] == '-')) ++position_;
            if (!digits()) fail("invalid number");
        }
        return std::string(text_.substr(start, position_ - start));
    }

    unsigned hexDigits() {
        if (position_ + 4 > text_.size()) fail("invalid escape");
        unsigned value = 0;
        for (int i = 0; i < 4; ++i) {
            char c = text_[position_++];
            value <<= 4;
            if (c >= '0' && c <= '9') value |= static_cast<unsigned>(c - '0');
            else if (c >= 'a' && c <= 'f') value |= static_cast<unsigned>(c - 'a' + 10);
            else if (c >= 'A' && c <= 'F') value |= static_cast<unsigned>(c - 'A' + 10);
            else fail("invalid escape");
        }
        return value;
    }

    static void appendUTF8(std::string& out, unsigned code) {
        if (code < 0x80) {
            out += static_cast<char>(code);
        } else if (code < 0x800) {
            out += static_cast<char>(0xC0 | (code >> 6));
            out += static_cast<char>(0x80 | (code & 0x3F));
        } else if (code < 0x10000) {
            out += static_cast<char>(0xE0 | (code >> 12));
            out += static_cast<char>(0x80 | ((code >> 6) & 0x3F));
            out += static_cast<char>(0x80 | (code & 0x3F));
        } else {
            out += static_cast<char>(0xF0 | (code >> 18));
            out += static_cast<char>(0x80 | ((code >> 12) & 0x3F));
            out += static_cast<char>(0x80 | ((code >> 6) & 0x3F));
            out += static_cast<char>(0x80 | (code & 0x3F));
        }
    }

    std::string parseString() {
        ++position_; // the opening quote
        std::string out;
        while (true) {
            if (position_ >= text_.size()) fail("unterminated string");
            char c = text_[position_++];
            if (c == '"') return out;
            if (static_cast<unsigned char>(c) < 0x20) fail("control character in a string");
            if (c != '\\') {
                out += c;
                continue;
            }
            if (position_ >= text_.size()) fail("unterminated string");
            char escape = text_[position_++];
            switch (escape) {
            case '"': out += '"'; break;
            case '\\': out += '\\'; break;
            case '/': out += '/'; break;
            case 'b': out += '\b'; break;
            case 'f': out += '\f'; break;
            case 'n': out += '\n'; break;
            case 'r': out += '\r'; break;
            case 't': out += '\t'; break;
            case 'u': {
                unsigned code = hexDigits();
                if (code >= 0xD800 && code < 0xDC00) {
                    if (text_.substr(position_, 2) != "\\u") fail("unpaired surrogate");
                    position_ += 2;
                    unsigned low = hexDigits();
                    if (low < 0xDC00 || low >= 0xE000) fail("unpaired surrogate");
                    code = 0x10000 + ((code - 0xD800) << 10) + (low - 0xDC00);
                } else if (code >= 0xDC00 && code < 0xE000) {
                    fail("unpaired surrogate");
                }
                appendUTF8(out, code);
                break;
            }
            default: fail("invalid escape");
            }
        }
    }

    std::string_view text_;
    std::size_t position_ = 0;
};

struct IntegerKey {
    const char* key;
    int VICESettings::*member;
    int lower;
    int upper;
};

// In the Swift package's order: the order it decodes and validates them in.
constexpr std::array<IntegerKey, 9> integerKeys = {{
    {"brightness", &VICESettings::brightness, 0, 2000},
    {"contrast", &VICESettings::contrast, 0, 2000},
    {"saturation", &VICESettings::saturation, 0, 2000},
    {"tint", &VICESettings::tint, 0, 2000},
    {"gamma", &VICESettings::gamma, 0, 4000},
    {"blur", &VICESettings::blur, 0, 1000},
    {"scanline_shade", &VICESettings::scanlineShade, 0, 1000},
    {"odd_line_phase", &VICESettings::oddLinePhase, 0, 2000},
    {"odd_line_offset", &VICESettings::oddLineOffset, 0, 2000},
}};

const Value* member(const Value& object, std::string_view key) {
    const Value* found = nullptr;
    for (const auto& [name, value] : object.members) {
        if (name == key) found = &value;
    }
    return found;
}

/// A JSON integer: no fraction or exponent, within 64 bits.
std::optional<std::int64_t> integer(const Value& value) {
    if (value.type != Value::Type::number) return std::nullopt;
    std::string_view text = value.text;
    bool negative = !text.empty() && text.front() == '-';
    if (negative) text.remove_prefix(1);
    if (text.empty() || text.size() > 18) return std::nullopt;
    std::int64_t result = 0;
    for (char c : text) {
        if (c < '0' || c > '9') return std::nullopt;
        result = result * 10 + (c - '0');
    }
    return negative ? -result : result;
}

std::string modelValue(VICIIModel model) {
    std::string value = name(model);
    std::transform(value.begin(), value.end(), value.begin(),
                   [](unsigned char c) { return static_cast<char>(std::tolower(c)); });
    return value;
}

} // namespace

VICESettings VICEConfiguration::settings(std::string_view json) {
    Value document = Parser(json).document();
    if (document.type != Value::Type::object) throw VICEConfigurationError(Kind::invalidJSON, "not a JSON object");

    std::vector<std::string> known = {"version", "delay_line", "vicii_model"};
    for (const IntegerKey& key : integerKeys) known.emplace_back(key.key);
    std::vector<std::string> unexpected;
    for (const auto& [name, value] : document.members) {
        if (std::find(known.begin(), known.end(), name) == known.end()
            && std::find(unexpected.begin(), unexpected.end(), name) == unexpected.end()) {
            unexpected.push_back(name);
        }
    }
    if (!unexpected.empty()) {
        std::sort(unexpected.begin(), unexpected.end());
        std::string list;
        for (const std::string& name : unexpected) list += (list.empty() ? "" : ", ") + name;
        throw VICEConfigurationError(Kind::unexpectedKeys,
                                     std::string(unexpected.size() == 1 ? "unknown key " : "unknown keys ") + list);
    }

    auto required = [&](const char* key) -> const Value& {
        const Value* value = member(document, key);
        if (!value) throw VICEConfigurationError(Kind::invalidJSON, std::string("missing key ") + key);
        return *value;
    };
    auto requiredInteger = [&](const char* key) {
        std::optional<std::int64_t> value = integer(required(key));
        if (!value) throw VICEConfigurationError(Kind::invalidJSON, std::string(key) + " is not an integer");
        return *value;
    };
    auto requiredString = [&](const char* key) {
        const Value& value = required(key);
        if (value.type != Value::Type::string) {
            throw VICEConfigurationError(Kind::invalidJSON, std::string(key) + " is not a string");
        }
        return value.text;
    };

    std::int64_t version = requiredInteger("version");
    std::array<std::int64_t, integerKeys.size()> values{};
    for (std::size_t i = 0; i < integerKeys.size(); ++i) values[i] = requiredInteger(integerKeys[i].key);
    std::string delayLine = requiredString("delay_line");
    std::string model = requiredString("vicii_model");

    if (version != currentVersion) {
        throw VICEConfigurationError(Kind::unsupportedVersion, "unsupported version " + std::to_string(version)
                                                                   + "; expected " + std::to_string(currentVersion));
    }
    VICESettings settings;
    for (std::size_t i = 0; i < integerKeys.size(); ++i) {
        const IntegerKey& key = integerKeys[i];
        if (values[i] < key.lower || values[i] > key.upper) {
            throw VICEConfigurationError(Kind::outOfRange, std::string(key.key) + " is " + std::to_string(values[i])
                                                               + "; expected an integer from " + std::to_string(key.lower)
                                                               + " through " + std::to_string(key.upper));
        }
        settings.*key.member = static_cast<int>(values[i]);
    }
    if (delayLine == "full") {
        settings.uOnlyDelayLine = false;
    } else if (delayLine == "u-only") {
        settings.uOnlyDelayLine = true;
    } else {
        throw VICEConfigurationError(Kind::invalidValue, "delay_line is " + delayLine + "; expected full or u-only");
    }
    std::optional<VICIIModel> chip = viciiModel(model);
    if (!chip) {
        throw VICEConfigurationError(Kind::invalidValue, "vicii_model is " + model + "; expected 6569r1, 6569, or 8565");
    }
    settings.model = *chip;
    return settings;
}

std::string VICEConfiguration::json(const VICESettings& settings) {
    std::vector<std::pair<std::string, std::string>> members = {
        {"version", std::to_string(currentVersion)},
        {"delay_line", settings.uOnlyDelayLine ? "\"u-only\"" : "\"full\""},
        {"vicii_model", "\"" + modelValue(settings.model) + "\""},
    };
    for (const IntegerKey& key : integerKeys) members.emplace_back(key.key, std::to_string(settings.*key.member));
    std::sort(members.begin(), members.end());
    std::string out = "{\n";
    for (std::size_t i = 0; i < members.size(); ++i) {
        out += "  \"" + members[i].first + "\" : " + members[i].second + (i + 1 < members.size() ? ",\n" : "\n");
    }
    return out + "}";
}

} // namespace crtdisplaykit
