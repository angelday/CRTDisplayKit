#!/bin/zsh
# Builds the CRT View download: the app that carries the Safari extension,
# signed with Developer ID, notarized and stapled, in a disk image that is
# itself signed, notarized and stapled.
#
#   CRTView/Safari/Scripts/package-release.sh [OUTPUT.dmg]
#
# Writes CRT-View.dmg under the repository's .build/crt-view/ unless OUTPUT
# names another path. Keep the published file's name the same every release
# so links to it never change.
#
# Needs a Developer ID Application certificate in the keychain, found
# automatically or named by CRT_VIEW_SIGNING_IDENTITY, and notarytool
# credentials stored once with
#
#   xcrun notarytool store-credentials crt-view
#
# under that profile name, or the one CRT_VIEW_NOTARY_PROFILE names.
#
# The archive is built in its own derived data, never the default one the
# user's Xcode builds use. Xcode registers what it builds with LaunchServices,
# and these copies carry the real bundle identifiers, so Safari could take one
# for the installed extension: every copy is unregistered and deleted when the
# script ends, leaving only the disk image.
set -euo pipefail

extension_root="${0:A:h:h}"
repository_root="${extension_root:h:h}"
output_image="${1:-${repository_root}/.build/crt-view/CRT-View.dmg}"
output_image="${output_image:A}"
output_directory="${output_image:h}"
signing_identity="${CRT_VIEW_SIGNING_IDENTITY:-}"
notary_profile="${CRT_VIEW_NOTARY_PROFILE:-crt-view}"
team_identifier=79C8QZUSFP
lsregister=/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister

if (( $# > 1 )) || [[ "${1:-}" == -* ]]; then
  print -u2 "Usage: ${0:t} [OUTPUT.dmg]"
  exit 1
fi

if [[ -z "${signing_identity}" ]]; then
  # Sign by certificate hash: codesign can misread a non-ASCII certificate name
  # when the calling environment uses a legacy text encoding.
  signing_identity="$(security find-identity -v -p codesigning | awk '/"Developer ID Application:/ { print $2; exit }')"
  if [[ -z "${signing_identity}" ]]; then
    print -u2 "A Developer ID Application certificate is required. Install one, or set CRT_VIEW_SIGNING_IDENTITY."
    exit 1
  fi
fi

if ! xcrun notarytool history --keychain-profile "${notary_profile}" > /dev/null 2>&1; then
  print -u2 "No notarytool credentials under the profile \"${notary_profile}\". Store them with:"
  print -u2 "  xcrun notarytool store-credentials ${notary_profile}"
  exit 1
fi

work_directory="$(mktemp -d /tmp/crt-view-release.XXXXXX)"
derived="${work_directory}/derived"
archive="${work_directory}/CRT View.xcarchive"
export_directory="${work_directory}/export"
image_staging="${work_directory}/image"

unregister() {
  pluginkit -r "$1" 2>/dev/null || true
  "${lsregister}" -u "$1" 2>/dev/null || true
}

cleanup() {
  local app appex
  for app in "${work_directory}"/**/*.app(N); do
    for appex in "${app}"/Contents/PlugIns/*.appex(N); do
      unregister "${appex}"
    done
    unregister "${app}"
  done
  rm -rf "${work_directory}"
}
trap cleanup EXIT

notarize() {
  print "Notarizing ${1:t}..."
  xcrun notarytool submit "$1" --keychain-profile "${notary_profile}" --wait
}

print "Archiving CRT View..."
xcodebuild \
  -project "${extension_root}/CRT View.xcodeproj" \
  -scheme "CRT View" \
  -configuration Release \
  -destination "generic/platform=macOS" \
  -derivedDataPath "${derived}" \
  -archivePath "${archive}" \
  archive > "${work_directory}/archive.log" 2>&1 || {
    grep -E "error:|\*\* ARCHIVE" "${work_directory}/archive.log" | sort -u >&2
    exit 1
  }

export_options="${work_directory}/ExportOptions.plist"
cat > "${export_options}" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>method</key>
	<string>developer-id</string>
	<key>signingStyle</key>
	<string>automatic</string>
	<key>teamID</key>
	<string>${team_identifier}</string>
</dict>
</plist>
PLIST

print "Exporting with Developer ID..."
xcodebuild -exportArchive \
  -archivePath "${archive}" \
  -exportPath "${export_directory}" \
  -exportOptionsPlist "${export_options}" \
  -allowProvisioningUpdates > "${work_directory}/export.log" 2>&1 || {
    grep -E "error:|\*\* EXPORT" "${work_directory}/export.log" | sort -u >&2
    exit 1
  }

app="${export_directory}/CRT View.app"
codesign --verify --deep --strict --verbose=2 "${app}"
signature="$(codesign --display --verbose=2 "${app}" 2>&1)"
if [[ "${signature}" != *$'\n'"Authority=Developer ID Application:"* ]]; then
  print -u2 "The exported app is not signed with Developer ID."
  exit 1
fi
version="$(/usr/libexec/PlistBuddy -c "Print :CFBundleShortVersionString" "${app}/Contents/Info.plist")"
build="$(/usr/libexec/PlistBuddy -c "Print :CFBundleVersion" "${app}/Contents/Info.plist")"

# The app is stapled on its own as well as inside the image, so a copy dragged
# to Applications passes Gatekeeper offline, without the image's ticket.
app_archive="${work_directory}/CRT View.zip"
ditto -c -k --keepParent "${app}" "${app_archive}"
notarize "${app_archive}"
xcrun stapler staple "${app}"

mkdir -p "${image_staging}" "${output_directory}"
ditto "${app}" "${image_staging}/CRT View.app"
ln -s /Applications "${image_staging}/Applications"
image="${work_directory}/CRT-View.dmg"
hdiutil create -volname "CRT View" -srcfolder "${image_staging}" -fs HFS+ -format UDZO -ov "${image}" > /dev/null
codesign --force --timestamp --sign "${signing_identity}" "${image}"
notarize "${image}"
xcrun stapler staple "${image}"
spctl --assess --type open --context context:primary-signature --verbose=2 "${image}"

mv -f "${image}" "${output_image}"
print "CRT View ${version} (${build}): ${output_image}"
