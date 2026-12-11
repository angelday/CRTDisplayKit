// Fetches C64GFX artwork and MobyGames screenshot PNGs for bridge.js.
//
// A C64GFX page shows its artwork from a CloudFront CDN with plain <img> tags.
// Reading those pixels from the page needs a CORS response, and the CDN caches
// the copy it served the <img> - without the CORS header - and hands that copy
// to every later request, so the page itself can never read its own artwork.
// The background script fetches instead: with host permission for the CDN,
// the browser does not apply CORS to it. If that permission has not been granted,
// the second attempt spells the dot in ".png" as %2E, which reaches the same
// file under a CDN cache entry that only CORS requests fill (the website's
// /open/ page uses the same trick), so it carries the header.
//
// MobyGames screenshots also live on a separate CDN. Only artwork PNGs on
// these two CDNs are fetched. The URLs come from the page's DOM,
// and this script is not a general fetch service for whatever a page puts there.
//
// It also asks the extension's native handler which installed app, if any,
// opens crtview-inspect:// links, for bridge.js's Inspect link. A link no app
// handles fails, and Safari reports an error for it, so without an app the
// link is left out. A browser whose build has no native handler always leaves
// it out.

import "./extension-api.js";

const ARTWORK_HOST = "d2certfx9n6wgt.cloudfront.net";
const ARTWORK_PATH = /^\/artwork\/[A-Za-z0-9_-]+\.png$/;
const SCREENSHOT_HOST = "cdn.mobygames.com";
const SCREENSHOT_PATH = /^\/screenshots\/[A-Za-z0-9_-]+\.png$/i;
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const MAXIMUM_BYTES = 16 * 1024 * 1024;
const TIMEOUT_MILLISECONDS = 15000;

// The reply goes through sendResponse, with true to keep the channel open
// until it does. Chromium does not take a promise returned from the listener as
// the reply; every browser takes sendResponse.
extensionAPI.runtime.onMessage.addListener((message, sender, sendResponse) => {
    const reply = sender.id === extensionAPI.runtime.id ? answer(message) : null;
    if (reply === null) {
        return false;
    }
    reply.then(sendResponse);
    return true;
});

// A promise of the reply to one of bridge.js's requests, or null for any
// other message.
function answer(message) {
    switch (message?.type) {
    case "inspectorApp":
        return inspectorApp();
    case "fetchArtwork":
        return fetchArtwork(message.urls).then(
            images => ({ok: true, images}),
            error => ({ok: false, error: String(error?.message ?? error)})
        );
    default:
        return null;
    }
}

// {name} of the app SafariWebExtensionHandler found for crtview-inspect://
// links, or null when there is none or the handler cannot answer. Safari routes
// native messages to the extension's own handler, whatever the application id
// says. A build without native messaging has no sendNativeMessage, and no app.
async function inspectorApp() {
    if (typeof extensionAPI.runtime.sendNativeMessage !== "function") {
        return null;
    }
    try {
        const response = await extensionAPI.runtime.sendNativeMessage("application.id", {type: "inspectorApp"});
        const name = typeof response?.name === "string" ? response.name.trim().slice(0, 40) : "";
        return response?.available === true && name !== "" ? {name} : null;
    } catch {
        return null;
    }
}

async function fetchArtwork(values) {
    if (!Array.isArray(values) || values.length < 1 || values.length > 2) {
        throw new Error("expected one artwork URL or a laced pair");
    }
    const urls = values.map(artworkURL);
    if (urls.some(url => url === null)) {
        throw new Error("not a supported artwork PNG URL");
    }
    const images = await Promise.all(urls.map(fetchPNG));
    return images.map(base64);
}

function artworkURL(value) {
    let url;
    try {
        url = new URL(String(value));
    } catch {
        return null;
    }
    const supported = (url.hostname === ARTWORK_HOST && ARTWORK_PATH.test(url.pathname))
        || (url.hostname === SCREENSHOT_HOST && SCREENSHOT_PATH.test(url.pathname));
    if (url.protocol !== "https:" || !supported || url.port !== ""
        || url.username !== "" || url.password !== "") {
        return null;
    }
    url.hash = "";
    return url;
}

async function fetchPNG(url) {
    if (url.hostname === SCREENSHOT_HOST) {
        return fetchBytes(url);
    }
    const corsCacheEntry = new URL(url);
    corsCacheEntry.pathname = url.pathname.replace(/\.png$/, "%2Epng");

    let failure;
    for (const candidate of [url, corsCacheEntry]) {
        try {
            return await fetchBytes(candidate);
        } catch (error) {
            failure = error;
        }
    }
    throw failure;
}

async function fetchBytes(url) {
    const response = await fetch(url, {
        credentials: "omit",
        signal: AbortSignal.timeout(TIMEOUT_MILLISECONDS)
    });
    if (!response.ok) {
        throw new Error(`HTTP ${response.status} for ${url.pathname}`);
    }
    const declaredLength = Number(response.headers.get("content-length"));
    if (declaredLength > MAXIMUM_BYTES) {
        throw new Error(`${url.pathname} is too large`);
    }
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.length > MAXIMUM_BYTES) {
        throw new Error(`${url.pathname} is too large`);
    }
    if (!PNG_SIGNATURE.every((value, index) => bytes[index] === value)) {
        throw new Error(`${url.pathname} is not a PNG`);
    }
    return bytes;
}

// Runtime messages carry JSON-compatible values, so the bytes travel as base64.
function base64(bytes) {
    let binary = "";
    for (let start = 0; start < bytes.length; start += 0x8000) {
        binary += String.fromCharCode(...bytes.subarray(start, start + 0x8000));
    }
    return btoa(binary);
}
