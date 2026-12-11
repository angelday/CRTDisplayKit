#!/bin/sh
set -eu

# Stamps a built Info.plist with the repository's build number, the number of
# commits on HEAD, as CFBundleVersion, and records the commit and whether the
# checkout had uncommitted changes. The app and the extension both run it, so
# they carry the same number.
#
#   build-number.sh BUILT_INFO_PLIST

info_plist="${1:?missing built Info.plist path}"
script_dir="$(CDPATH= cd -- "$(dirname "$0")" && pwd)"
root="$(CDPATH= cd -- "$script_dir/../../.." && pwd)"

build_number="$(git -C "$root" rev-list --count HEAD)"
git_hash="$(git -C "$root" rev-parse --short=8 HEAD)"
git_dirty=0
if [ -n "$(git -C "$root" status --porcelain --untracked-files=no)" ]; then
  git_dirty=1
fi

/usr/libexec/PlistBuddy -c "Set :CFBundleVersion $build_number" "$info_plist"
/usr/libexec/PlistBuddy -c "Delete :CRTViewGitCommit" "$info_plist" 2>/dev/null || true
/usr/libexec/PlistBuddy -c "Add :CRTViewGitCommit string $git_hash" "$info_plist"
/usr/libexec/PlistBuddy -c "Delete :CRTViewGitDirty" "$info_plist" 2>/dev/null || true
/usr/libexec/PlistBuddy -c "Add :CRTViewGitDirty bool $git_dirty" "$info_plist"
echo "CRT View build: $build_number ($git_hash, dirty=$git_dirty)"
