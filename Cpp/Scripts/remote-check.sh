#!/bin/bash
# Copies the C++ code and the vectors, pictures and scripts its tests read to a Windows machine over SSH, then builds and tests them there:
# in WSL with Cpp/Scripts/check.sh, and on Windows with MSVC through Cpp/Scripts/check.ps1. The machine needs
# Windows OpenSSH with PowerShell as its shell and Visual Studio 2022 with the C++ x64 tools and CMake, and for the
# WSL run a distribution with CMake, a C++ compiler, and a Vulkan driver.
#
# Usage: Cpp/Scripts/remote-check.sh [--windows | --wsl] [--compile-shaders] <ssh host>
#   --windows, --wsl   runs only that side.
#   --compile-shaders  first compiles Cpp/Shaders in WSL, which needs glslangValidator there, and copies the
#                      generated header back into this checkout.
# After the Windows check passes, the viewer and the example pictures are copied to a directory every account on the
# machine can read, so that a desktop user can open them.
# CRTDISPLAYKIT_REMOTE_DIRECTORY sets the Windows directory to copy to, by default C:/src/CRTDisplayKit,
# CRTDISPLAYKIT_REMOTE_VIEWER_DIRECTORY the viewer's directory, by default C:/src/crtdisplaykit-viewer, and
# CRTDISPLAYKIT_WSL_DISTRIBUTION the WSL distribution, by default WSL's default.
set -euo pipefail

usage() {
    echo "usage: $0 [--windows | --wsl] [--compile-shaders] <ssh host>" >&2
    exit 64
}

windows=1
wsl=1
compile=0
host=
for argument in "$@"; do
    case "$argument" in
        --windows) wsl=0 ;;
        --wsl) windows=0 ;;
        --compile-shaders) compile=1 ;;
        -*) usage ;;
        *) [ -z "$host" ] || usage; host=$argument ;;
    esac
done
[ -n "$host" ] || usage

root=$(git -C "$(dirname "$0")" rev-parse --show-toplevel)
remote=${CRTDISPLAYKIT_REMOTE_DIRECTORY:-C:/src/CRTDisplayKit}
viewer=${CRTDISPLAYKIT_REMOTE_VIEWER_DIRECTORY:-C:/src/crtdisplaykit-viewer}
drive=$(printf '%s' "${remote:0:1}" | tr '[:upper:]' '[:lower:]')
wsl_remote="/mnt/$drive${remote:2}"
wsl_command="wsl"
[ -z "${CRTDISPLAYKIT_WSL_DISTRIBUTION:-}" ] || wsl_command="wsl -d $CRTDISPLAYKIT_WSL_DISTRIBUTION"

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

# wsl.exe writes its own messages in UTF-16.
in_wsl() {
    ssh "$host" "$wsl_command -- $*" 2>&1 | tr -d '\000'
}

echo "Copying Cpp, the vectors, pictures and scripts its tests read, and the example pictures to $host:$remote"
resources=Tests/CRTDisplayKitTests/Resources
(cd "$root" && git ls-files -z -co --exclude-standard -- Cpp "$resources/VICE/*.json" "$resources/CRTGeomDeluxe" \
    "$resources/C64Import" "$resources/ImageImportBaseline/v1/png" "$resources/PaletteMappings" \
    "$resources/VICE/TestImages/strikeforce-320x200.png" Verification/CLI/verify_cli.py ':(glob)Examples/*.png' \
    | COPYFILE_DISABLE=1 tar -cf "$work/tree.tar" --null -T -)
scp -q "$work/tree.tar" "$host:$remote.tar"
ssh "$host" "if (Test-Path '$remote') { Remove-Item -Recurse -Force '$remote' }; New-Item -ItemType Directory -Force '$remote' | Out-Null; tar -xf '$remote.tar' -C '$remote'; exit \$LASTEXITCODE"

if [ "$compile" = 1 ]; then
    echo "Compiling the shaders in WSL"
    in_wsl sh "$wsl_remote/Cpp/Scripts/compile-shaders.sh"
    scp -q "$host:$remote/Cpp/Sources/Vulkan/ShaderCode.hpp" "$root/Cpp/Sources/Vulkan/ShaderCode.hpp"
    echo "Copied the generated header to $root/Cpp/Sources/Vulkan/ShaderCode.hpp"
fi

status=0
if [ "$wsl" = 1 ]; then
    echo "== WSL"
    in_wsl sh "$wsl_remote/Cpp/Scripts/check.sh" || status=1
fi
if [ "$windows" = 1 ]; then
    echo "== Windows"
    if ssh "$host" "powershell -NoProfile -ExecutionPolicy Bypass -File '$remote/Cpp/Scripts/check.ps1'"; then
        echo "Copying the viewer and the example pictures to $host:$viewer"
        ssh "$host" "New-Item -ItemType Directory -Force '$viewer' | Out-Null; Copy-Item -Force (Join-Path \$env:TEMP 'crtdisplaykit-cpp-build/crtdisplaykit-viewer.exe'), '$remote/Examples/*.png' '$viewer'; if (-not \$?) { exit 1 }" \
            || echo "note: the viewer could not be copied; is it running?" >&2
    else
        status=1
    fi
fi
exit $status
