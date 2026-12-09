#!/bin/zsh
# Compile-checks CRT View without leaving a registered copy behind.
#
#   Scripts/compile-check.sh [CONFIGURATION]    Release by default
#
# Xcode registers every app it builds with LaunchServices, and Safari picks up
# the extension inside a registered app, so a registered check build could
# stand in for the user's own copy. This one:
#
# - prefixes every bundle identifier with "compilecheck.", so the copy never
#   shares the identity of the user's own app or extension;
# - signs nothing;
# - unregisters the built products from LaunchServices and pluginkit and
#   deletes them as soon as the build ends, whether or not it succeeded.
#
# It builds into /tmp/crtview-agent-build, never the default derived data,
# which the user's own Xcode builds use. Intermediates stay there, so the next
# check is incremental. Prints the scheme's errors, warnings and result, and
# exits nonzero when the build fails; the full log is left in the derived data
# directory.
set -u

configuration="${1:-Release}"
extension_root="${0:A:h:h}"
derived=/tmp/crtview-agent-build
lsregister=/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister

mkdir -p "$derived"
xcconfig="$(mktemp "${TMPDIR:-/tmp}/crtview-compile-check.XXXXXX")"
print 'PRODUCT_BUNDLE_IDENTIFIER = compilecheck.$(inherited)' > "$xcconfig"

unregister() {
  pluginkit -r "$1" 2>/dev/null
  "$lsregister" -u "$1" 2>/dev/null
}

cleanup() {
  local app appex
  for app in "$derived"/Build/Products/*/*.app(N); do
    for appex in "$app"/Contents/PlugIns/*.appex(N); do
      unregister "$appex"
    done
    unregister "$app"
  done
  for appex in "$derived"/Build/Products/*/*.appex(N); do
    unregister "$appex"
  done
  rm -rf "$derived/Build/Products" "$xcconfig"
}
trap cleanup EXIT

scheme="CRT View"
log="$derived/compile-check.log"
print "== $scheme"
build_status=0
xcodebuild \
  -project "$extension_root/CRT View.xcodeproj" \
  -scheme "$scheme" \
  -configuration "$configuration" \
  -destination "platform=macOS" \
  -derivedDataPath "$derived" \
  -xcconfig "$xcconfig" \
  CODE_SIGNING_ALLOWED=NO \
  build > "$log" 2>&1 || build_status=1
grep -E "error:|warning:|\*\* BUILD" "$log" | grep -v appintentsmetadataprocessor | sort -u
exit $build_status
