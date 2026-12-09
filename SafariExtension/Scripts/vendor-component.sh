#!/bin/zsh
set -euo pipefail

# Rebuilds the extension's copy of the <crt-display> component from this
# checkout's JavaScript.
#
# A content script is a classic script, where `export` is a syntax error, so the
# extension carries the IIFE build, which registers <crt-display> when it runs.
# The copy is committed so an Xcode build does not need Node. The extension
# target's Check Component phase warns when the JavaScript has moved past it.

extension="${0:A:h:h}"
exec "${extension:h}/Scripts/crt-display-component.sh" build iife "$extension/WebExtension/crt-display.js"
