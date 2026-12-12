#!/bin/sh
# Builds the C++ code with CMake and runs its tests on Linux: the shader code check when glslangValidator is
# installed, then ctest. Usage: sh Cpp/Scripts/check.sh [build directory], by default /tmp/crtdisplaykit-cpp-build.
set -eu

root=$(cd "$(dirname "$0")/.." && pwd)
build=${1:-/tmp/crtdisplaykit-cpp-build}

if command -v "${GLSLANG_VALIDATOR:-glslangValidator}" >/dev/null 2>&1; then
    sh "$root/Scripts/compile-shaders.sh" --check
else
    echo "note: glslangValidator is not installed; the shader code is not checked"
fi
cmake -S "$root" -B "$build" -DCMAKE_BUILD_TYPE=Release
cmake --build "$build" --parallel "$(getconf _NPROCESSORS_ONLN 2>/dev/null || echo 4)"
ctest --test-dir "$build" --output-on-failure
