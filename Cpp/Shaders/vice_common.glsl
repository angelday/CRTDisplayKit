// What the VICE CRT stages share: their parameters, the tables of one settings
// change, and VICE's 32-bit wrapping integer arithmetic.

// VICECRTParameters, then the full-color channel stage's
// VICEFullColorParameters: how a full-color pixel enters the filter, from
// VICEFullColor and the settings' VICETables. The other stages ignore those.
layout(push_constant) uniform VICECRTParameters {
    uint width;
    uint height;
    int firstRasterLine;
    int oddLineGain;
    uint uOnlyDelayLine;
    float yR;
    float yG;
    float yB;
    float pR;
    float pG;
    float pB;
    float qR;
    float qG;
    float qB;
    float chromaScale;
    float tint;
    int sideWeight;
    int centerWeight;
} parameters;

// VICETables for one settings change, in this layout. The curves' bytes are
// packed four to a word, the first in the low byte.
layout(std430, set = 0, binding = 3) readonly buffer VICECRTTables {
    int side[16];
    int center[16];
    int evenU[16];
    int evenV[16];
    int oddU[16];
    int oddV[16];
    // Picture rows over channel values -256...511.
    uint picture[192];
    // Between-line rows over the sum of two channel values, -512...1023.
    uint between[384];
} tables;

// 32-bit wrapping arithmetic, as VICE's: the bits are those of the two's
// complement result.
int vice_add(int a, int b) {
    return int(uint(a) + uint(b));
}

int vice_sub(int a, int b) {
    return int(uint(a) - uint(b));
}

int vice_mul(int a, int b) {
    return int(uint(a) * uint(b));
}

// Arithmetic shift right, rounding toward negative infinity: GLSL shifts a
// signed value in with its sign bit.
int vice_shift(int value, int bits) {
    return value >> bits;
}

// The low 16 bits, sign extended.
int vice_wrap16(int value) {
    return bitfieldExtract(value, 0, 16);
}

bool vice_is_odd_row(int row) {
    return ((parameters.firstRasterLine + row) & 1) != 0;
}

// Byte `index` of a run of words holding four bytes each.
uint vice_byte(uint word, int index) {
    return (word >> (uint(index & 3) * 8u)) & 0xffu;
}
