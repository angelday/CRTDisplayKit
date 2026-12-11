// The WebExtension API under one name in every browser. Safari and Firefox
// provide it as `browser`, Chromium only as `chrome`. Each script that reaches
// the extension's APIs - the background script, the isolated-world content
// scripts, and the popup - loads this first and calls `extensionAPI`, so the
// same files run in each browser.
//
// It is a property of the global object rather than a declaration, so it
// works both as a classic script, listed before the others in the manifest or
// the popup, and as a module the background script imports.
globalThis.extensionAPI ??= globalThis.browser ?? globalThis.chrome;
