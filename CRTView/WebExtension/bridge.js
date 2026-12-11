// The isolated-world half of CRT View.
//
// Finds artwork on C64GFX, CSDb, MobyGames, or Lemon64 screenshot pages, fetches its
// PNG bytes, and posts them to display.js. display.js runs in the page's own
// world, where the <crt-display> element is defined, and swaps the picture in;
// this script stays in the content-script world because only it can reach the
// extension's background script and storage.
//
// On C64GFX the first image block in the page's detail column holds either one
// <img> or an interlaced flip of two phase images. Those PNGs live on a CDN
// that only background.js can read. On CSDb it is the release's screenshot,
// the image that links to CSDb's own zoom page. It is served from the page's
// own origin, so this script fetches it directly.
//
// With the bytes goes a crtview-inspect:// link that hands the same artwork to
// an installed app, for the Inspect link beside the picture, and the name of
// the app that will open it. The link carries only the site and the artwork's
// id there. A link no app handles fails, and Safari reports an error for it,
// so the link is sent only when the extension's native handler finds an app
// for the scheme.
//
// Open pages follow the toolbar's shared CRT filtering setting. Switching it
// off tells display.js to put the original back and stops new fetches.

(() => {
    "use strict";

    const CHANNEL = "crt-view";
    const MARK = "data-crt-view";
    const MAXIMUM_BYTES = 16 * 1024 * 1024;
    const TIMEOUT_MILLISECONDS = 15000;
    const STATUS_MARK = "data-crt-view-status";
    const ERROR_MARK = "data-crt-view-error";
    const status = {stage: "unmatched", detail: "No supported screenshot found in this page."};
    // The app that opens crtview-inspect:// links, asked once per page: {name},
    // or null when there is none or the native handler cannot say.
    let inspector;

    // The toolbar reads the actual page state independently of the setting.
    // The answer is known at once, so it goes through sendResponse, which
    // every browser takes; Chromium ignores a returned promise.
    extensionAPI.runtime.onMessage.addListener((message, sender, sendResponse) => {
        if (message?.type !== "crtViewStatus") {
            return false;
        }
        const renderedStage = document.documentElement.getAttribute(STATUS_MARK);
        sendResponse({
            stage: status.stage === "sent" ? (renderedStage || "waiting-renderer") : status.stage,
            detail: status.stage === "sent"
                ? (document.documentElement.getAttribute(ERROR_MARK) || "") : status.detail
        });
        return false;
    });

    const C64GFX = {
        // C64GFX shows its artwork enlarged, so the component's default 3x
        // takes its place.
        output: null,
        find: findC64GFXArtwork,
        fetch: fetchThroughBackground,
        inspectLink: () => idLink("c64gfx", location.pathname.match(/^\/image\/(\d+)\/?$/)?.[1])
    };
    const CSDB = {
        // CSDb shows a screenshot at its own size beside the release details,
        // and at twice that on its zoom page. At 3x the picture does not fit
        // beside the details in most windows, and the page shrinks it, which
        // softens the scanlines.
        output: "2x",
        find: findCSDbScreenshot,
        fetch: fetchSameOrigin,
        inspectLink: () => idLink("csdb", new URLSearchParams(location.search).get("id"))
    };
    const MOBYGAMES = {
        output: "2x",
        find: findMobyGamesScreenshot,
        fetch: fetchThroughBackground,
        inspectLink: () => null
    };
    const LEMON64 = {
        output: "2x",
        find: findLemon64Screenshot,
        // Keep the browser's site session for screenshots behind Lemon64's bot check.
        fetch: urls => fetchSameOrigin(urls, "same-origin"),
        inspectLink: () => null,
        watch: watchLemon64Gallery
    };
    const SITES = new Map([
        ["c64gfx.com", C64GFX],
        ["www.c64gfx.com", C64GFX],
        ["csdb.dk", CSDB],
        ["mobygames.com", MOBYGAMES],
        ["www.mobygames.com", MOBYGAMES],
        ["lemon64.com", LEMON64],
        ["www.lemon64.com", LEMON64]
    ]);

    const site = SITES.get(location.hostname);
    const mobyGallery = site === MOBYGAMES ? findMobyGamesGallery() : null;
    let artwork = site?.find();
    if (!site || (!artwork && !mobyGallery && !site.watch)) {
        return;
    }
    status.stage = "waiting-image";
    status.detail = "Waiting for the screenshot gallery to initialize.";
    // display.js finds the element to replace by this mark, so the page is read
    // in one place only.
    artwork?.element.setAttribute(MARK, "source");
    mobyGallery?.forEach(item => {
        item.element.setAttribute(`${MARK}-source-id`, item.id);
    });

    const displayReady = new Promise(resolve => {
        const listener = event => {
            if (event.source === window && event.data?.channel === CHANNEL
                && event.data.type === "display-ready") {
                window.removeEventListener("message", listener);
                resolve();
            }
        };
        window.addEventListener("message", listener);
        // display.js may already have announced itself before this script ran.
        if (document.documentElement.getAttribute(MARK) === "display-ready") {
            window.removeEventListener("message", listener);
            resolve();
        }
    });

    // The bytes are fetched once, the first time the picture is shown, and
    // kept for showing it again.
    let fetched = null;
    let enabled;
    // Counts every change of mind, so a picture whose bytes arrive after the
    // switch has gone off, or after a newer request, is never posted.
    let generation = 0;

    site.watch?.(refreshArtwork);

    extensionAPI.storage.onChanged.addListener((changes, area) => {
        if (area === "local" && CRT_FILTERING_SETTING in changes) {
            apply(changes[CRT_FILTERING_SETTING].newValue !== false);
        }
    });

    // A storage event can arrive before the first read finishes.
    readCRTFilteringSetting().catch(error => {
        console.warn("CRT View could not read its setting:", error);
        return true;
    }).then(value => {
        if (enabled === undefined) {
            apply(value);
        }
    });

    function apply(value) {
        if (!value) {
            status.stage = "disabled";
            status.detail = "CRT filtering is switched off.";
        }
        if (value === enabled) {
            return;
        }
        enabled = value;
        generation += 1;
        if (enabled) {
            publishSiteState(generation);
            show(generation);
        } else {
            restore(generation);
            publishSiteState(generation);
        }
    }

    function publishSiteState(request) {
        if (site !== LEMON64) {
            return;
        }
        displayReady.then(() => {
            if (request === generation) {
                window.postMessage({channel: CHANNEL, type: "site-state", enabled: enabled === true}, location.origin);
            }
        });
    }

    function restore(request) {
        displayReady.then(() => {
            if (request === generation) {
                window.postMessage({channel: CHANNEL, type: "restore"}, location.origin);
            }
        });
    }

    // Lemon64 changes its page or popup slideshow's active slide without
    // navigating. A new selection invalidates any pending fetch/render.
    function refreshArtwork() {
        const next = site.find();
        if (next?.element === artwork?.element
            && JSON.stringify(next?.urls) === JSON.stringify(artwork?.urls)) {
            return;
        }
        artwork?.element.removeAttribute(MARK);
        artwork = next;
        artwork?.element.setAttribute(MARK, "source");
        fetched = null;
        generation += 1;
        restore(generation);
        publishSiteState(generation);
        if (enabled) {
            show(generation);
        }
    }

    async function show(request) {
        if (mobyGallery) {
            await showMobyGallery(request);
            return;
        }
        if (!artwork) {
            status.stage = "waiting-image";
            status.detail = "No supported PNG is selected in the screenshot gallery.";
            return;
        }
        status.stage = "loading";
        status.detail = "Loading the screenshot.";
        document.documentElement.removeAttribute(STATUS_MARK);
        document.documentElement.removeAttribute(ERROR_MARK);
        fetched ??= site.fetch(artwork.urls);
        const inspectRequest = inspectLink();
        let images, inspect;
        try {
            images = await fetched;
            if (request === generation) {
                status.stage = "waiting-renderer";
                status.detail = "The page renderer has not started.";
            }
            await displayReady;
            inspect = await inspectRequest;
        } catch (error) {
            if (request === generation) {
                fetched = null;
                status.stage = "error";
                status.detail = String(error?.message ?? error);
            }
            console.warn("CRT View could not fetch the artwork:", error?.message ?? error);
            return;
        }
        if (request !== generation) {
            return;
        }
        // Posting transfers the buffers, which would leave this script without
        // them, so every post gets its own copy.
        const phases = images.map(bytes => bytes.slice().buffer);
        status.stage = "sent";
        status.detail = "";
        window.postMessage({channel: CHANNEL, type: "artwork", phases, output: site.output,
            inspect}, location.origin, phases);
    }

    async function showMobyGallery(request) {
        status.stage = "waiting-renderer";
        status.detail = "The page renderer has not started.";
        await displayReady;
        if (request !== generation) {
            return;
        }
        status.stage = "loading";
        status.detail = "Loading the original screenshots.";
        window.postMessage({channel: CHANNEL, type: "gallery-start",
            targets: mobyGallery.map(item => item.id)}, location.origin);

        // Two workers bound page and CDN requests. One bad screenshot leaves
        // its own thumbnail in place without preventing the others rendering.
        let next = 0;
        const worker = async () => {
            while (request === generation && next < mobyGallery.length) {
                const item = mobyGallery[next++];
                try {
                    item.fetched ??= fetchMobyGalleryScreenshot(item.page);
                    const images = await item.fetched;
                    if (request !== generation) {
                        return;
                    }
                    const phases = images.map(bytes => bytes.slice().buffer);
                    window.postMessage({channel: CHANNEL, type: "artwork", phases,
                        target: item.id, output: "2x", inspect: null},
                        location.origin, phases);
                } catch (error) {
                    item.fetched = null;
                    if (request === generation) {
                        window.postMessage({channel: CHANNEL, type: "gallery-error", target: item.id,
                            error: String(error?.message ?? error)}, location.origin);
                    }
                }
            }
        };
        await Promise.all([worker(), worker()]);
        if (request === generation) {
            status.stage = "sent";
            status.detail = "";
        }
    }

    // The site's crtview-inspect:// link with the name of the app that opens
    // it, or null when the page has no link or no app handles it. The app is
    // looked up once per page, alongside the first fetch.
    async function inspectLink() {
        const href = site.inspectLink();
        if (href === null) {
            return null;
        }
        inspector ??= extensionAPI.runtime.sendMessage({type: "inspectorApp"})
            .then(response => typeof response?.name === "string" ? {name: response.name} : null, () => null);
        const app = await inspector;
        return app ? {href, name: app.name} : null;
    }

    // A crtview-inspect:// link for the artwork with this id on this site, or
    // null when the page's address does not carry a usable id, in which case
    // the link is left out.
    function idLink(source, id) {
        return /^[1-9]\d{0,9}$/.test(id ?? "") ? `crtview-inspect://open?site=${source}&id=${id}` : null;
    }

    // C64GFX

    function findC64GFXArtwork() {
        const holder = document.querySelector(".c64detail-img .c64imgblk[data-image-id] .c64imghld2");
        if (!holder || isCensored(holder)) {
            return null;
        }
        const flip = holder.querySelector(":scope > .c64flip");
        if (flip) {
            // Other flips alternate between different pictures; only an
            // interlaced one is a single picture made of two phases.
            if (!flip.classList.contains("interlace")) {
                return null;
            }
            const phases = [...flip.querySelectorAll(":scope > img")];
            return phases.length === 2 ? artworkFrom(flip, phases) : null;
        }
        const image = holder.querySelector(":scope > img");
        return image ? artworkFrom(image, [image]) : null;
    }

    function artworkFrom(element, images) {
        const urls = images.map(image => image.src);
        // <crt-display> reads PNG only; a GIF artwork stays as the page has it.
        return urls.every(isPNG) ? {element, urls} : null;
    }

    function isPNG(value) {
        try {
            const url = new URL(value);
            return url.protocol === "https:" && url.pathname.toLowerCase().endsWith(".png");
        } catch {
            return false;
        }
    }

    // The page's own test for a censor cover that has not been dismissed.
    function isCensored(holder) {
        const cover = holder.querySelector(".c64censor");
        return !!cover && cover.offsetParent !== null && !cover.classList.contains("c64censorhide");
    }

    async function fetchThroughBackground(urls) {
        const reply = await extensionAPI.runtime.sendMessage({type: "fetchArtwork", urls});
        if (!reply?.ok) {
            throw new Error(reply?.error ?? "no reply from the background script");
        }
        return reply.images.map(decodeBase64);
    }

    // Runtime messages carry JSON-compatible values, so background.js sends the
    // bytes as base64.
    function decodeBase64(text) {
        const binary = atob(text);
        const bytes = new Uint8Array(binary.length);
        for (let index = 0; index < binary.length; index += 1) {
            bytes[index] = binary.charCodeAt(index);
        }
        return bytes;
    }

    // CSDb

    // A release page shows its screenshot linked to CSDb's zoom page for it.
    // Other pages under /release/, the zoom page among them, have no such link.
    // Older screenshots are GIFs, which stay as the page has them.
    function findCSDbScreenshot() {
        for (const image of document.querySelectorAll("a[href] > img[src]")) {
            if (pathname(image.parentElement.href) !== "/release/viewpic.php") {
                continue;
            }
            const url = new URL(image.src, location.href);
            const isScreenshot = url.origin === location.origin
                && /^\/gfx\/releases\/\d+\/[^/]+\.png$/i.test(url.pathname);
            return isScreenshot ? {element: image, urls: [url.href]} : null;
        }
        return null;
    }

    // Read the loaded page after MobyGames' bot check. Gallery thumbnails are
    // WebP, so resolve each screenshot page for its original CDN PNG instead.
    function findMobyGamesScreenshot() {
        if (!/^\/game\/\d+\/[^/]+\/screenshots\/c64\/\d+\/?$/.test(location.pathname)) {
            return null;
        }
        return mobyPNG(document, location.href);
    }

    function mobyPNG(doc, page) {
        for (const image of doc.querySelectorAll("main figure img[src]")) {
            const url = new URL(image.getAttribute("src"), page);
            if (url.protocol === "https:" && url.hostname === "cdn.mobygames.com" && url.port === ""
                && url.username === "" && url.password === ""
                && /^\/screenshots\/[A-Za-z0-9_-]+\.png$/i.test(url.pathname)) {
                return {element: image, urls: [url.href]};
            }
        }
        return null;
    }

    function findMobyGamesGallery() {
        if (!/^\/game\/\d+\/[^/]+\/screenshots\/c64\/?$/.test(location.pathname)) {
            return null;
        }
        const prefix = location.pathname.replace(/\/$/, "") + "/";
        const items = [];
        for (const image of document.querySelectorAll("#screenshots-platform-27 > .img-holder > figure > a > img")) {
            const page = new URL(image.parentElement.href);
            const id = page.pathname.startsWith(prefix)
                ? page.pathname.slice(prefix.length).match(/^([1-9]\d{0,11})\/?$/)?.[1] : null;
            if (page.origin === location.origin && !page.username && !page.password && id) {
                page.search = "";
                page.hash = "";
                items.push({id: `moby-${id}`, element: image, page: page.href, fetched: null});
            }
        }
        return items.length ? items : null;
    }

    async function fetchMobyGalleryScreenshot(page) {
        const response = await fetch(page, {
            credentials: "same-origin", signal: AbortSignal.timeout(TIMEOUT_MILLISECONDS)
        });
        if (!response.ok) {
            throw new Error(`HTTP ${response.status} for ${pathname(page)}`);
        }
        const html = await response.text();
        if (html.length > MAXIMUM_BYTES) {
            throw new Error("The screenshot page is too large.");
        }
        const doc = new DOMParser().parseFromString(html, "text/html");
        const screenshot = mobyPNG(doc, page);
        if (!screenshot) {
            throw new Error("No original PNG found. Open the screenshot link to complete any MobyGames site check.");
        }
        return fetchThroughBackground(screenshot.urls);
    }

    // The main page wraps each slide in a link; the popup uses direct images.
    // The original slide nodes stay in place inside the gallery so LightSlider
    // keeps its navigation, autoplay, thumbnail carousel, and swipe handling.
    function findLemon64Screenshot() {
        if (!isLemon64GalleryPage()) {
            return null;
        }
        const gallery = document.querySelector(".screenshot-gallery.lightSlider");
        const image = gallery?.querySelector(":scope > img.active[src], :scope > a.active > img[src]");
        if (!image || !gallery.parentElement.matches(".lSSlideWrapper")) {
            return null;
        }
        const url = new URL(image.src, location.href);
        return url.origin === location.origin && isPNG(url.href)
            && url.pathname.startsWith("/uploads/c64/images/games/screens/")
            ? {element: gallery, urls: [url.href]} : null;
    }

    function isLemon64GalleryPage() {
        return window.top === window ? /^\/game\/[^/]+\/?$/.test(location.pathname)
            : location.pathname === "/games/screen_gallery.php";
    }

    function watchLemon64Gallery(refresh) {
        if (!isLemon64GalleryPage()) {
            return;
        }
        const observer = new MutationObserver(refresh);
        observer.observe(document.body, {
            subtree: true, childList: true, attributes: true, attributeFilter: ["class", "src"]
        });
        window.addEventListener("pagehide", () => observer.disconnect(), {once: true});
    }

    async function fetchSameOrigin(urls, credentials = "omit") {
        return Promise.all(urls.map(async url => {
            const response = await fetch(url, {
                credentials,
                signal: AbortSignal.timeout(TIMEOUT_MILLISECONDS)
            });
            if (!response.ok) {
                throw new Error(`HTTP ${response.status} for ${pathname(url)}`);
            }
            const bytes = new Uint8Array(await response.arrayBuffer());
            if (bytes.length > MAXIMUM_BYTES) {
                throw new Error(`${pathname(url)} is too large`);
            }
            return bytes;
        }));
    }

    function pathname(value) {
        try {
            return new URL(value, location.href).pathname;
        } catch {
            return "";
        }
    }
})();
