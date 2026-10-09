#!/bin/bash
# SPDX-License-Identifier: GPL-2.0-or-later
# Copyright (C) 2026 Jozsef Schaffer

set -euo pipefail

if [[ $# -gt 2 ]]; then
    echo "usage: build-colodore-lab.sh [output-directory] [scratch-directory]" >&2
    exit 64
fi

kit_root="$(cd "$(dirname "$0")/.." && pwd)"
output_directory="${1:-/tmp/c64displaykit-lab-app}"
scratch_directory="${2:-/tmp/c64displaykit-lab-build}"
mkdir -p "$output_directory" "$scratch_directory"
output_directory="$(cd "$output_directory" && pwd)"
scratch_directory="$(cd "$scratch_directory" && pwd)"

swift build --package-path "$kit_root/Examples/ColodoreLab" \
    --scratch-path "$scratch_directory" -c release --product colodore-lab
binary_directory="$(swift build --package-path "$kit_root/Examples/ColodoreLab" \
    --scratch-path "$scratch_directory" -c release --show-bin-path)"

app_path="$output_directory/Colodore Lab.app"
mkdir -p "$app_path/Contents/MacOS" "$app_path/Contents/Resources"
install -m 755 "$binary_directory/colodore-lab" "$app_path/Contents/MacOS/colodore-lab"
for resource_name in C64DisplayKit_C64DisplayKit ColodoreLab_ColodoreLab; do
    resource_path="$binary_directory/$resource_name.bundle"
    if [[ ! -d "$resource_path" ]]; then
        echo "Missing package resource bundle: $resource_name" >&2
        exit 1
    fi
    # Copy the bundle's contents to avoid nesting an old bundle on repeat builds.
    mkdir -p "$app_path/Contents/Resources/$resource_name.bundle"
    cp -R "$resource_path/." "$app_path/Contents/Resources/$resource_name.bundle/"
done

cat > "$app_path/Contents/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>CFBundleExecutable</key><string>colodore-lab</string>
    <key>CFBundleIdentifier</key><string>org.c64displaykit.colodorelab</string>
    <key>CFBundleName</key><string>Colodore Lab</string>
    <key>CFBundlePackageType</key><string>APPL</string>
    <key>CFBundleShortVersionString</key><string>0.1</string>
    <key>CFBundleVersion</key><string>1</string>
    <key>LSMinimumSystemVersion</key><string>15.0</string>
    <key>NSHighResolutionCapable</key><true/>
    <key>NSPrincipalClass</key><string>NSApplication</string>
    <key>NSHumanReadableCopyright</key><string>Copyright (C) 2026 Jozsef Schaffer. GPL-2.0-or-later.</string>
</dict>
</plist>
PLIST

codesign --force --sign - \
    --entitlements "$kit_root/Examples/ColodoreLab/ColodoreLab.entitlements" "$app_path"
codesign --verify --deep --strict "$app_path"
printf '%s\n' "$app_path"
