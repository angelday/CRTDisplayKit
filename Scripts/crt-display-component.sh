#!/bin/zsh
set -euo pipefail

# Builds and checks copies of the <crt-display> component that products in this
# repository carry.
#
#   crt-display-component.sh build esm|iife OUTFILE [--require-committed]
#   crt-display-component.sh stamp FILE
#   crt-display-component.sh check FILE
#
# build runs JavaScript/scripts/build.mjs, so every copy is built with the
# package's options. Its first line is the package's banner:
#
#   // CRTDisplayKit 0.1.0 (3f6a7f7)
#   // CRTDisplayKit 0.1.0 (3f6a7f7, modified)   built from uncommitted changes
#
# --require-committed refuses to build from uncommitted JavaScript changes, so
# the copy can be rebuilt from its stamp alone.
#
# stamp prints a copy's version and commit as one token, 0.1.0-3f6a7f7, for
# cache-busting query strings and deploy messages.
#
# check compares a copy's stamp with this checkout and prints an Xcode-style
# "warning:" line for each way the copy is behind it. It always exits 0: a stale
# copy is something to know about, not a broken build.

script_name="${0:t}"
repository="${0:A:h:h}"
javascript="$repository/JavaScript"
# Everything the bundle is built from.
bundle_inputs=(JavaScript/src JavaScript/package.json JavaScript/scripts)

usage() {
  print -u2 "usage: $script_name build esm|iife OUTFILE [--require-committed]"
  print -u2 "       $script_name stamp FILE"
  print -u2 "       $script_name check FILE"
  exit 2
}

# Sets version, commit and modified from FILE's banner; returns 1 without one.
read_banner() {
  local line
  line="$(sed -n 1p "$1" 2>/dev/null)" || return 1
  if [[ "$line" =~ '^// CRTDisplayKit ([0-9]+\.[0-9]+\.[0-9]+) \(([0-9a-f]+)(, modified)?\)$' ]]; then
    version="${match[1]}"
    commit="${match[2]}"
    modified="${match[3]:+yes}"
    return 0
  fi
  return 1
}

uncommitted_inputs() {
  [[ -n "$(git -C "$repository" status --porcelain -- "${bundle_inputs[@]}")" ]]
}

command="${1:-}"
case "$command" in
  build)
    [[ $# -ge 3 && $# -le 4 && ( "$2" == esm || "$2" == iife ) ]] || usage
    format="$2"
    outfile="${3:A}"
    if [[ $# -eq 4 ]]; then
      [[ "$4" == --require-committed ]] || usage
      if uncommitted_inputs; then
        print -u2 "The component has uncommitted JavaScript changes; commit them first so this copy matches a commit:"
        git -C "$repository" status --short -- "${bundle_inputs[@]}" >&2
        exit 1
      fi
    fi
    if [[ ! -d "$javascript/node_modules/esbuild" ]]; then
      print -u2 "esbuild is missing; install the JavaScript dependencies first:"
      print -u2 "  npm ci --prefix \"$javascript\""
      exit 1
    fi
    mkdir -p "${outfile:h}"
    node "$javascript/scripts/build.mjs" --format="$format" --outfile="$outfile"
    read_banner "$outfile" || { print -u2 "The build has no CRTDisplayKit banner: $outfile"; exit 1; }
    print "Wrote $outfile from CRTDisplayKit $version ($commit${modified:+, modified})"
    ;;

  stamp)
    [[ $# -eq 2 ]] || usage
    read_banner "$2" || { print -u2 "No CRTDisplayKit banner in $2"; exit 1; }
    print "$version-$commit${modified:+-modified}"
    ;;

  check)
    [[ $# -eq 2 ]] || usage
    file="$2"
    name="${file:t}"
    if ! read_banner "$file"; then
      print "warning: $name has no CRTDisplayKit version banner; rebuild it with $script_name build."
      exit 0
    fi
    if ! git -C "$repository" rev-parse --git-dir >/dev/null 2>&1; then
      print "warning: Cannot check $name (CRTDisplayKit $version, $commit): $repository is not a git checkout."
      exit 0
    fi
    if [[ -n "$modified" ]]; then
      print "warning: $name was built from uncommitted JavaScript changes on top of $commit. Rebuild it once they are committed."
    fi
    if ! git -C "$repository" cat-file -e "$commit^{commit}" 2>/dev/null; then
      print "warning: $name was built from CRTDisplayKit $commit, which the checkout does not have."
    elif ! git -C "$repository" diff --quiet "$commit" HEAD -- "${bundle_inputs[@]}"; then
      current_version="$(node -p 'require(process.argv[1]).version' "$javascript/package.json" 2>/dev/null || print unknown)"
      current_commit="$(git -C "$repository" rev-parse --short HEAD)"
      print "warning: $name is CRTDisplayKit $version ($commit); its JavaScript has changed since, now $current_version ($current_commit). Rebuild the copy."
    fi
    if [[ -z "$modified" ]] && uncommitted_inputs; then
      print "warning: The checkout has uncommitted JavaScript changes that $name does not include."
    fi
    ;;

  *)
    usage
    ;;
esac
