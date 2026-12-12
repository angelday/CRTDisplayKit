# Builds the C++ code with MSVC, CMake and Ninja from Visual Studio 2022 and runs its tests on Windows. Needs the C++
# x64 tools and the C++ CMake tools components.
# Usage: powershell -ExecutionPolicy Bypass -File Cpp\Scripts\check.ps1 [-BuildDirectory <path>]
param([string]$BuildDirectory = (Join-Path $env:TEMP 'crtdisplaykit-cpp-build'))

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$vswhere = Join-Path ${env:ProgramFiles(x86)} 'Microsoft Visual Studio\Installer\vswhere.exe'
$vs = & $vswhere -latest -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 `
    Microsoft.VisualStudio.Component.VC.CMake.Project -property installationPath
if (-not $vs) {
    Write-Error 'Visual Studio 2022 with the C++ x64 tools and the C++ CMake tools is required'
}

# Native commands write to stderr; cmd merges it into stdout so that PowerShell does not stop on it.
New-Item -ItemType Directory -Force $BuildDirectory | Out-Null
$script = Join-Path $BuildDirectory 'check.cmd'
@"
@echo off
call "$(Join-Path $vs 'VC\Auxiliary\Build\vcvars64.bat')" >nul 2>&1 || exit /b 1
cmake -S "$root" -B "$BuildDirectory" -G Ninja -DCMAKE_BUILD_TYPE=Release 2>&1 || exit /b 1
cmake --build "$BuildDirectory" 2>&1 || exit /b 1
ctest --test-dir "$BuildDirectory" --output-on-failure 2>&1 || exit /b 1
"@ | Set-Content -Encoding ASCII $script

$ErrorActionPreference = 'Continue'
& cmd.exe /c $script
exit $LASTEXITCODE
