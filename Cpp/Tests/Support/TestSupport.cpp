#include "TestSupport.hpp"

#include <array>
#include <cstdio>
#include <cstdlib>
#include <fstream>
#include <iterator>
#include <stdexcept>

namespace crtdisplaykit::testing {

// MARK: JSON

class JsonParser {
public:
    explicit JsonParser(std::string_view text) : text_(text) {}

    Json document() {
        Json value = parseValue();
        skipSpace();
        if (position_ != text_.size()) {
            fail("text after the document");
        }
        return value;
    }

private:
    [[noreturn]] void fail(const std::string& message) const {
        throw std::runtime_error("JSON: " + message + " at offset " + std::to_string(position_));
    }

    void skipSpace() {
        while (position_ < text_.size()
               && (text_[position_] == ' ' || text_[position_] == '\n' || text_[position_] == '\r'
                   || text_[position_] == '\t')) {
            ++position_;
        }
    }

    char peek() {
        skipSpace();
        if (position_ >= text_.size()) {
            fail("unexpected end");
        }
        return text_[position_];
    }

    void expect(char character) {
        if (peek() != character) {
            fail(std::string("expected '") + character + "'");
        }
        ++position_;
    }

    bool consume(std::string_view word) {
        if (text_.substr(position_, word.size()) == word) {
            position_ += word.size();
            return true;
        }
        return false;
    }

    Json parseValue() {
        Json value;
        char character = peek();
        if (character == '{') {
            ++position_;
            value.kind_ = Json::Kind::object;
            if (peek() == '}') {
                ++position_;
                return value;
            }
            while (true) {
                value.keys_.push_back(parseString());
                expect(':');
                value.items_.push_back(parseValue());
                if (peek() == ',') {
                    ++position_;
                    continue;
                }
                expect('}');
                return value;
            }
        }
        if (character == '[') {
            ++position_;
            value.kind_ = Json::Kind::array;
            if (peek() == ']') {
                ++position_;
                return value;
            }
            while (true) {
                value.items_.push_back(parseValue());
                if (peek() == ',') {
                    ++position_;
                    continue;
                }
                expect(']');
                return value;
            }
        }
        if (character == '"') {
            value.kind_ = Json::Kind::string;
            value.text_ = parseString();
            return value;
        }
        if (consume("true")) {
            value.kind_ = Json::Kind::boolean;
            value.boolean_ = true;
            return value;
        }
        if (consume("false")) {
            value.kind_ = Json::Kind::boolean;
            return value;
        }
        if (consume("null")) {
            return value;
        }
        std::size_t start = position_;
        while (position_ < text_.size() && std::string_view("+-0123456789.eE").find(text_[position_]) != std::string_view::npos) {
            ++position_;
        }
        if (position_ == start) {
            fail("unexpected character");
        }
        value.kind_ = Json::Kind::number;
        value.text_ = std::string(text_.substr(start, position_ - start));
        return value;
    }

    std::string parseString() {
        expect('"');
        std::string result;
        while (true) {
            if (position_ >= text_.size()) {
                fail("unterminated string");
            }
            char character = text_[position_++];
            if (character == '"') {
                return result;
            }
            if (character != '\\') {
                result += character;
                continue;
            }
            if (position_ >= text_.size()) {
                fail("unterminated escape");
            }
            char escape = text_[position_++];
            switch (escape) {
            case '"': result += '"'; break;
            case '\\': result += '\\'; break;
            case '/': result += '/'; break;
            case 'b': result += '\b'; break;
            case 'f': result += '\f'; break;
            case 'n': result += '\n'; break;
            case 'r': result += '\r'; break;
            case 't': result += '\t'; break;
            case 'u': {
                if (position_ + 4 > text_.size()) {
                    fail("short \\u escape");
                }
                unsigned long code = std::strtoul(std::string(text_.substr(position_, 4)).c_str(), nullptr, 16);
                position_ += 4;
                // Code points outside the Basic Multilingual Plane do not occur in the vectors.
                if (code < 0x80) {
                    result += static_cast<char>(code);
                } else if (code < 0x800) {
                    result += static_cast<char>(0xc0 | (code >> 6));
                    result += static_cast<char>(0x80 | (code & 0x3f));
                } else {
                    result += static_cast<char>(0xe0 | (code >> 12));
                    result += static_cast<char>(0x80 | ((code >> 6) & 0x3f));
                    result += static_cast<char>(0x80 | (code & 0x3f));
                }
                break;
            }
            default: fail("unknown escape");
            }
        }
    }

    std::string_view text_;
    std::size_t position_ = 0;
};

Json Json::parse(std::string_view text) {
    return JsonParser(text).document();
}

const Json& Json::operator[](const std::string& key) const {
    if (kind_ == Kind::object) {
        for (std::size_t i = 0; i < keys_.size(); ++i) {
            if (keys_[i] == key) {
                return items_[i];
            }
        }
    }
    throw std::runtime_error("JSON: no member \"" + key + "\"");
}

const Json& Json::operator[](std::size_t index) const {
    if (kind_ != Kind::array || index >= items_.size()) {
        throw std::runtime_error("JSON: no item " + std::to_string(index));
    }
    return items_[index];
}

bool Json::has(const std::string& key) const {
    if (kind_ == Kind::object) {
        for (const std::string& candidate : keys_) {
            if (candidate == key) {
                return true;
            }
        }
    }
    return false;
}

std::size_t Json::size() const {
    return items_.size();
}

const std::vector<Json>& Json::items() const {
    if (kind_ != Kind::array) {
        throw std::runtime_error("JSON: not an array");
    }
    return items_;
}

const std::vector<std::string>& Json::keys() const {
    if (kind_ != Kind::object) {
        throw std::runtime_error("JSON: not an object");
    }
    return keys_;
}

const std::string& Json::string() const {
    if (kind_ != Kind::string) {
        throw std::runtime_error("JSON: not a string");
    }
    return text_;
}

bool Json::boolean() const {
    if (kind_ != Kind::boolean) {
        throw std::runtime_error("JSON: not a boolean");
    }
    return boolean_;
}

std::int64_t Json::integer() const {
    if (kind_ != Kind::number) {
        throw std::runtime_error("JSON: not a number");
    }
    char* end = nullptr;
    long long value = std::strtoll(text_.c_str(), &end, 10);
    if (*end != '\0') {
        throw std::runtime_error("JSON: " + text_ + " is not an integer");
    }
    return value;
}

float Json::number() const {
    if (kind_ != Kind::number) {
        throw std::runtime_error("JSON: not a number");
    }
    // Swift writes a Float as the shortest text that reads back as it; strtof reads it with one rounding.
    return std::strtof(text_.c_str(), nullptr);
}

double Json::real() const {
    if (kind_ != Kind::number) {
        throw std::runtime_error("JSON: not a number");
    }
    return std::strtod(text_.c_str(), nullptr);
}

// MARK: Base64

std::vector<std::uint8_t> base64Decode(std::string_view text) {
    auto value = [](char character) -> int {
        if (character >= 'A' && character <= 'Z') return character - 'A';
        if (character >= 'a' && character <= 'z') return character - 'a' + 26;
        if (character >= '0' && character <= '9') return character - '0' + 52;
        if (character == '+') return 62;
        if (character == '/') return 63;
        return -1;
    };
    if (text.size() % 4 != 0) {
        throw std::runtime_error("base64: length is not a multiple of 4");
    }
    std::vector<std::uint8_t> bytes;
    bytes.reserve(text.size() / 4 * 3);
    for (std::size_t i = 0; i < text.size(); i += 4) {
        int digits[4];
        int count = 0;
        for (int k = 0; k < 4; ++k) {
            char character = text[i + k];
            if (character == '=' && i + 4 == text.size() && k >= 2) {
                digits[k] = 0;
                continue;
            }
            digits[k] = value(character);
            if (digits[k] < 0 || count != k) {
                throw std::runtime_error("base64: invalid character");
            }
            ++count;
        }
        std::uint32_t group = (digits[0] << 18) | (digits[1] << 12) | (digits[2] << 6) | digits[3];
        bytes.push_back(static_cast<std::uint8_t>(group >> 16));
        if (count > 2) bytes.push_back(static_cast<std::uint8_t>(group >> 8));
        if (count > 3) bytes.push_back(static_cast<std::uint8_t>(group));
    }
    return bytes;
}

// MARK: SHA-256

namespace {

constexpr std::array<std::uint32_t, 64> roundConstants{
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
};

std::uint32_t rotateRight(std::uint32_t value, int bits) {
    return (value >> bits) | (value << (32 - bits));
}

void compress(std::array<std::uint32_t, 8>& state, const std::uint8_t* block) {
    std::uint32_t w[64];
    for (int i = 0; i < 16; ++i) {
        w[i] = (std::uint32_t(block[4 * i]) << 24) | (std::uint32_t(block[4 * i + 1]) << 16)
            | (std::uint32_t(block[4 * i + 2]) << 8) | std::uint32_t(block[4 * i + 3]);
    }
    for (int i = 16; i < 64; ++i) {
        std::uint32_t s0 = rotateRight(w[i - 15], 7) ^ rotateRight(w[i - 15], 18) ^ (w[i - 15] >> 3);
        std::uint32_t s1 = rotateRight(w[i - 2], 17) ^ rotateRight(w[i - 2], 19) ^ (w[i - 2] >> 10);
        w[i] = w[i - 16] + s0 + w[i - 7] + s1;
    }
    std::uint32_t a = state[0], b = state[1], c = state[2], d = state[3];
    std::uint32_t e = state[4], f = state[5], g = state[6], h = state[7];
    for (int i = 0; i < 64; ++i) {
        std::uint32_t s1 = rotateRight(e, 6) ^ rotateRight(e, 11) ^ rotateRight(e, 25);
        std::uint32_t choice = (e & f) ^ (~e & g);
        std::uint32_t t1 = h + s1 + choice + roundConstants[i] + w[i];
        std::uint32_t s0 = rotateRight(a, 2) ^ rotateRight(a, 13) ^ rotateRight(a, 22);
        std::uint32_t majority = (a & b) ^ (a & c) ^ (b & c);
        std::uint32_t t2 = s0 + majority;
        h = g;
        g = f;
        f = e;
        e = d + t1;
        d = c;
        c = b;
        b = a;
        a = t1 + t2;
    }
    state[0] += a;
    state[1] += b;
    state[2] += c;
    state[3] += d;
    state[4] += e;
    state[5] += f;
    state[6] += g;
    state[7] += h;
}

} // namespace

std::string sha256(std::span<const std::uint8_t> bytes) {
    std::array<std::uint32_t, 8> state{0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
                                       0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19};
    std::size_t whole = bytes.size() / 64 * 64;
    for (std::size_t offset = 0; offset < whole; offset += 64) {
        compress(state, bytes.data() + offset);
    }
    std::uint8_t tail[128] = {};
    std::size_t remaining = bytes.size() - whole;
    for (std::size_t i = 0; i < remaining; ++i) {
        tail[i] = bytes[whole + i];
    }
    tail[remaining] = 0x80;
    std::size_t tailLength = remaining + 1 + 8 <= 64 ? 64 : 128;
    std::uint64_t bits = std::uint64_t(bytes.size()) * 8;
    for (int i = 0; i < 8; ++i) {
        tail[tailLength - 1 - i] = static_cast<std::uint8_t>(bits >> (8 * i));
    }
    for (std::size_t offset = 0; offset < tailLength; offset += 64) {
        compress(state, tail + offset);
    }
    std::string hex;
    char digits[9];
    for (std::uint32_t word : state) {
        std::snprintf(digits, sizeof(digits), "%08x", word);
        hex += digits;
    }
    return hex;
}

std::vector<std::uint8_t> readFile(const std::string& path) {
    std::ifstream file(path, std::ios::binary);
    if (!file) {
        throw std::runtime_error("Cannot open " + path);
    }
    return std::vector<std::uint8_t>(std::istreambuf_iterator<char>(file), std::istreambuf_iterator<char>());
}

} // namespace crtdisplaykit::testing
