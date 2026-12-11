// The page-world half of CRT View.
//
// Runs in the page's own JavaScript world, after crt-display.js has
// registered <crt-display> there. A custom element has to be defined in the
// world whose registry upgrades it, and content scripts get an isolated world
// of their own, so the component cannot live beside bridge.js. This world
// cannot reach the extension's APIs, so bridge.js marks the artwork, has the
// background script fetch its bytes, and posts them here.
//
// The rendered picture replaces the artwork only once it is ready. Until then,
// and for good if rendering fails, the page shows its own image. The original
// stays in the DOM, hidden, because the page's own scripts read it. The
// picture goes in beside it, so clicking the picture still opens the site's
// own view of the original: C64GFX's zoom viewer, or the zoom page CSDb's
// screenshot links to.
//
// The "CRT effect: On" switch identifies the rendered picture. Clicking it
// shows the site's own image and changes the label to "CRT effect: Off".
// MobyGames galleries show the source PNG at 2x for comparison. Clicking
// again brings the CRT picture back. Each page starts with the effect on.
// Beside it, an "Inspect in <app>" link hands the same artwork to the installed
// app bridge.js names, through the crtview-inspect:// link it sends. Without
// such an app, bridge.js sends no link and there is none.
//
// bridge.js posts "restore" when the toolbar popup's switch goes off, which
// takes the picture and the switch out and shows the original again, and a new
// "artwork" when it comes back on.

(() => {
    "use strict";

    const CHANNEL = "crt-view";
    const MARK = "data-crt-view";
    const STATUS_MARK = "data-crt-view-status";
    const ERROR_MARK = "data-crt-view-error";
    const TAG = "crt-display";
    const isMobyGames = ["mobygames.com", "www.mobygames.com"].includes(location.hostname);
    // Yellow and gray, colors 7 and 12 of the canonical C64 palette, for the
    // switch when it is on and off.
    const C64_YELLOW = "#edf171";
    const C64_GRAY = "#7b7b7b";
    const LABEL = "CRT effect:";
    const TOOLTIP_ON = "Rendered by CRT View. Click to show the page's own image.";
    const TOOLTIP_OFF = "Showing the page's own image. Click for the CRT rendering.";
    // Light gray, color 15, for the Inspect link.
    const C64_LIGHT_GRAY = "#b2b2b2";
    // The crtview-inspect:// links bridge.js builds for an artwork on these
    // sites: a C64GFX artwork or a CSDb release, by id only.
    const INSPECT_LINK = /^crtview-inspect:\/\/open\?site=(c64gfx|csdb)&id=[1-9]\d{0,9}$/;
    const MAXIMUM_APP_NAME_LENGTH = 40;
    const GAP = 6;
    // The scales bridge.js may ask for; without one, the component's default.
    const OUTPUTS = ["2x", "3x"];

    if (!globalThis.customElements?.get(TAG)) {
        return;
    }

    // Each picture, whether still rendering or shown, with what is needed to
    // take it out again. Existing single-image pages use the "single" key.
    const current = new Map();
    let mobyGallery = null;
    let lemonPageEnabled = false;
    let lemonPageLayout = null;

    window.addEventListener("message", event => {
        if (event.source !== window || event.origin !== location.origin) {
            return;
        }
        const message = event.data;
        if (message?.channel !== CHANNEL) {
            return;
        }
        if (message.type === "site-state" && isLemonGamePage()
            && typeof message.enabled === "boolean") {
            lemonPageEnabled = message.enabled;
            if (lemonPageEnabled) {
                moveLemonGallery();
            } else {
                restore();
                restoreLemonGallery();
            }
            return;
        }
        if (message.type === "restore") {
            restore();
            return;
        }
        if (message.type === "gallery-start" && isMobyGalleryPage()) {
            const targets = message.targets;
            if (Array.isArray(targets) && targets.length > 0 && targets.every(isGalleryTarget)
                && new Set(targets).size === targets.length) {
                beginMobyGallery(targets);
            }
            return;
        }
        if (message.type === "gallery-error" && mobyGallery?.states.has(message.target)
            && typeof message.error === "string") {
            reportFailure(new Error(message.error), message.target);
            return;
        }
        if (message.type !== "artwork") {
            return;
        }
        const {phases, output, inspect, target} = message;
        if (!Array.isArray(phases) || phases.length < 1 || phases.length > 2
            || !phases.every(phase => phase instanceof ArrayBuffer)
            || (output != null && !OUTPUTS.includes(output))
            || (target != null && (!isGalleryTarget(target) || !mobyGallery?.states.has(target)))
            || (inspect != null && !isInspectLink(inspect))) {
            return;
        }
        const key = target ?? "single";
        show(phases, output, inspect, key).catch(error => {
            restore(key);
            reportFailure(error, key);
        });
    });

    // Announced twice over: the attribute for a bridge.js that runs later, the
    // message for one that is already listening.
    document.documentElement.setAttribute(MARK, "display-ready");
    window.postMessage({channel: CHANNEL, type: "display-ready"}, location.origin);

    async function show(phases, output, inspect, key) {
        restore(key);
        document.documentElement.setAttribute(STATUS_MARK, "rendering");
        document.documentElement.removeAttribute(ERROR_MARK);
        const original = document.querySelector(key === "single" ? `[${MARK}="source"]`
            : `[${MARK}-source-id="${key}"]`);
        if (!original) {
            reportFailure(new Error("The screenshot is no longer in the page."), key);
            return;
        }
        if (isLemonGamePage()) {
            if (!lemonPageEnabled) {
                return;
            }
            moveLemonGallery();
            if (!lemonPageLayout) {
                reportFailure(new Error("The screenshot section could not be placed in this page."));
                return;
            }
        }
        const lemonGallery = ["lemon64.com", "www.lemon64.com"].includes(location.hostname)
            && original.matches(".screenshot-gallery")
            && (isLemonGamePage() || (location.pathname === "/games/screen_gallery.php" && window.top !== window));

        // Picture settings keep the component's defaults; the bridge can name
        // the scale, including explicit 2x for MobyGames galleries.
        const picture = document.createElement(TAG);
        picture.setAttribute(MARK, "display");
        if (output) {
            picture.setAttribute("output", output);
        }
        picture.alt = key === "single" ? altText(original)
            : (original.closest("figure")?.querySelector("figcaption")?.textContent.trim() || altText(original));
        picture.hidden = true;
        picture.style.cursor = lemonGallery ? "default" : "zoom-in";
        if (lemonGallery) {
            // Overlay the slideshow without adding slides or changing their
            // dimensions. Pointer events pass through to LightSlider for swipes.
            Object.assign(picture.style, {
                position: "absolute", left: "50%", top: "50%",
                transform: "translate(-50%, -50%)", pointerEvents: "none"
            });
        }

        // Both sources are set before the element is connected, so it loads
        // once, when inserted, rather than once per phase attribute.
        const blobURLs = [];
        if (phases.length === 2) {
            // A laced pair is only accepted as two URLs. They stay alive while
            // the picture is in the page, in case the component reads them again.
            blobURLs.push(...phases.map(bytes =>
                URL.createObjectURL(new Blob([bytes], {type: "image/png"}))));
            [picture.srcA, picture.srcB] = blobURLs;
        } else {
            picture.image = new Uint8Array(phases[0]);
        }

        const hiddenProperty = lemonGallery ? "opacity" : "display";
        const entry = {
            key,
            picture,
            original,
            comparison: null,
            blobURLs,
            tag: null,
            rendered: false,
            inspect,
            lemonGallery,
            hiddenProperty,
            styleValue: original.style.getPropertyValue(hiddenProperty),
            priority: original.style.getPropertyPriority(hiddenProperty)
        };
        current.set(key, entry);
        if (lemonGallery) {
            original.after(picture);
        } else {
            original.before(picture);
        }

        try {
            await picture.ready;
        } catch (error) {
            if (current.get(key) === entry) {
                restore(key);
                reportFailure(error, key);
            }
            return;
        }
        if (current.get(key) === entry && mobyGallery?.states.has(key)) {
            try {
                await prepareMobyComparison(entry, phases[0]);
            } catch (error) {
                if (current.get(key) === entry) {
                    console.warn("CRT View could not load the original gallery image:", error);
                }
            }
        }
        // Switched off, or replaced, while either view was loading.
        if (current.get(key) !== entry) {
            return;
        }
        setRendered(entry, true);
        entry.tag = renderSwitch(entry);
    }

    async function prepareMobyComparison(entry, png) {
        // Show the fetched PNG directly so the unfiltered view retains its
        // original colors and doubles each source pixel in both dimensions.
        const picture = new Image();
        picture.setAttribute(MARK, "original-2x");
        picture.alt = entry.picture.alt;
        picture.hidden = true;
        const url = URL.createObjectURL(new Blob([png], {type: "image/png"}));
        entry.blobURLs.push(url);
        picture.src = url;
        await picture.decode();
        if (current.get(entry.key) !== entry) {
            return;
        }
        picture.width = picture.naturalWidth * 2;
        picture.height = picture.naturalHeight * 2;
        picture.style.width = `${picture.width}px`;
        entry.original.before(picture);
        entry.comparison = picture;
    }

    function reportFailure(error, key = "single") {
        const detail = String(error?.code ?? error?.message ?? error);
        if (mobyGallery?.states.has(key)) {
            mobyGallery.states.set(key, {stage: "error", detail});
            updateMobyGalleryStatus();
        } else {
            document.documentElement.setAttribute(STATUS_MARK, "error");
            document.documentElement.setAttribute(ERROR_MARK, detail);
        }
        console.warn("CRT View could not render the artwork:", detail);
    }

    function isMobyGalleryPage() {
        return isMobyGames && /^\/game\/\d+\/[^/]+\/screenshots\/c64\/?$/.test(location.pathname);
    }

    function isGalleryTarget(value) {
        return typeof value === "string" && /^moby-[1-9]\d{0,11}$/.test(value);
    }

    function beginMobyGallery(targets) {
        restore();
        const grid = document.querySelector("#screenshots-platform-27 > .img-holder");
        if (!grid) {
            reportFailure(new Error("The C64 screenshot gallery is no longer in the page."));
            return;
        }
        const mark = grid.getAttribute(MARK);
        grid.setAttribute(MARK, "moby-gallery");
        const style = document.createElement("style");
        style.textContent = `
            [${MARK}="moby-gallery"] {
                grid-template-columns: minmax(0, 1fr) !important;
                justify-items: center;
                row-gap: 24px;
            }
            [${MARK}="moby-gallery"] > figure {
                width: 100%;
                min-width: 0;
                max-width: none;
                text-align: center;
            }
            [${MARK}="moby-gallery"] > figure > a {
                display: block;
                max-width: 100%;
            }
            [${MARK}="moby-gallery"] img[${MARK}="original-2x"] {
                max-width: 100%;
                height: auto;
                image-rendering: pixelated;
            }
            [${MARK}="moby-gallery"] img[${MARK}="original-2x"][hidden] {
                display: none !important;
            }
        `;
        document.head.append(style);
        mobyGallery = {grid, mark, style,
            states: new Map(targets.map(target => [target, {stage: "loading", detail: ""}]))};
        updateMobyGalleryStatus();
    }

    function updateMobyGalleryStatus() {
        const states = [...mobyGallery.states.values()];
        const failed = states.filter(state => state.stage === "error");
        const pending = states.some(state => state.stage === "loading");
        const stage = pending ? "rendering" : failed.length ? "error"
            : states.some(state => state.stage === "on") ? "on" : "off";
        document.documentElement.setAttribute(STATUS_MARK, stage);
        if (failed.length && !pending) {
            document.documentElement.setAttribute(ERROR_MARK,
                `${failed.length} of ${states.length} screenshots could not render: ${failed[0].detail}`);
        } else {
            document.documentElement.removeAttribute(ERROR_MARK);
        }
    }

    function isLemonGamePage() {
        return ["lemon64.com", "www.lemon64.com"].includes(location.hostname)
            && window.top === window && /^\/game\/[^/]+\/?$/.test(location.pathname);
    }

    // Move the existing slider, its pager, notes, and bound controls as nodes.
    // Cloning or rebuilding them would lose Lemon64's private slider instance.
    // Layout belongs to the site switch, so changing slides never tears it down.
    function moveLemonGallery() {
        if (lemonPageLayout || !lemonPageEnabled) {
            return;
        }
        const area = document.querySelector(".first-column .screenshot-area");
        const box = area?.closest(".box");
        const columns = box?.closest(".row");
        const header = box?.querySelector(":scope > .box-header");
        const controls = header?.querySelector(":scope > .box-text-right");
        const title = header?.querySelector("h2");
        const gallery = area?.querySelector(".screenshot-gallery.lightSlider");
        if (!gallery || !controls || !title
            || !columns?.parentElement.matches(".container.details-page")) {
            return;
        }

        const row = document.createElement("div");
        row.className = "row";
        row.setAttribute(MARK, "lemon-section");
        const column = document.createElement("div");
        column.className = "col-12 themed-grid-col";
        const section = document.createElement("section");
        section.className = "box";
        section.setAttribute("aria-label", "Screenshots");
        const heading = document.createElement("div");
        heading.className = header.className;
        const sectionTitle = title.cloneNode(false);
        sectionTitle.textContent = "Screenshots";
        const content = document.createElement("div");
        content.className = "box-content";
        const style = document.createElement("style");
        style.textContent = `
            [${MARK}="lemon-section"] .box-content {
                padding: 12px 0;
                background: #000;
            }
            [${MARK}="lemon-section"] .screenshot-area {
                --screenshot-width: 640px;
                --screenshot-height: 400px;
                width: min(640px, 100%);
                min-height: 0;
                container-type: inline-size;
            }
            [${MARK}="lemon-section"] .lSSlideWrapper {
                height: min(var(--screenshot-height), calc(100cqw * 2 / 3));
            }
            /* LightSlider writes a measured height inline on its own clipped
               track. Give the track the same height as the enlarged viewport. */
            [${MARK}="lemon-section"] .lSSlideWrapper > .screenshot-gallery {
                height: 100% !important;
            }
            [${MARK}="lemon-section"] .screenshot-gallery > a {
                height: 100%;
                cursor: pointer;
            }
            [${MARK}="lemon-section"] .screenshot-gallery > a > img {
                display: block;
                width: 100%;
                height: 100%;
                object-fit: contain;
            }
        `;

        const areaMarker = document.createComment("CRT View gallery location");
        const controlsMarker = document.createComment("CRT View slideshow controls location");
        area.before(areaMarker);
        controls.before(controlsMarker);
        heading.append(controls, sectionTitle);
        content.append(area);
        section.append(heading, content);
        column.append(section);
        row.append(style, column);
        columns.before(row);
        const navigation = new AbortController();
        connectLemonGalleryClick(gallery, controls.querySelector("#goToNextSlide"), navigation.signal);
        lemonPageLayout = {row, area, areaMarker, controls, controlsMarker, navigation};
        // LightSlider listens for resize and recalculates both slides and pager.
        window.dispatchEvent(new Event("resize"));
    }

    function connectLemonGalleryClick(gallery, nextButton, signal) {
        if (!nextButton) {
            return;
        }
        let pointerStart = null;
        gallery.addEventListener("pointerdown", event => {
            pointerStart = {x: event.clientX, y: event.clientY};
        }, {capture: true, signal});

        gallery.addEventListener("click", event => {
            if (!event.target.closest?.(".screenshot-gallery > a")) {
                return;
            }
            event.preventDefault();
            // LightSlider handles drags before click and can suppress their
            // trailing click on window. Leave that event free to reach it.
            if (event.detail > 0 && pointerStart
                && Math.hypot(event.clientX - pointerStart.x, event.clientY - pointerStart.y) > 8) {
                return;
            }
            // Capture before the slide link can open its lightbox.
            event.stopPropagation();
            nextButton.click();
        }, {capture: true, signal});
    }

    function restoreLemonGallery() {
        if (!lemonPageLayout) {
            return;
        }
        const {row, area, areaMarker, controls, controlsMarker, navigation} = lemonPageLayout;
        lemonPageLayout = null;
        navigation.abort();
        areaMarker.replaceWith(area);
        controlsMarker.replaceWith(controls);
        row.remove();
        window.dispatchEvent(new Event("resize"));
    }

    function restore(key) {
        if (key === undefined) {
            for (const target of [...current.keys()]) {
                restore(target);
            }
            if (mobyGallery) {
                const {grid, mark, style} = mobyGallery;
                mobyGallery = null;
                style.remove();
                if (mark === null) {
                    grid.removeAttribute(MARK);
                } else {
                    grid.setAttribute(MARK, mark);
                }
            }
            return;
        }
        const entry = current.get(key);
        if (!entry) {
            return;
        }
        current.delete(key);
        entry.picture.remove();
        entry.comparison?.remove();
        entry.tag?.remove();
        entry.blobURLs.forEach(url => URL.revokeObjectURL(url));
        showOriginal(entry);
    }

    // Shows either the CRT picture or its comparison image. A laced picture
    // stops alternating while it is hidden.
    function setRendered(entry, rendered) {
        if (mobyGallery?.states.has(entry.key)) {
            mobyGallery.states.set(entry.key, {stage: rendered ? "on" : "off", detail: ""});
            updateMobyGalleryStatus();
        } else {
            document.documentElement.setAttribute(STATUS_MARK, rendered ? "on" : "off");
        }
        entry.rendered = rendered;
        entry.picture.hidden = !rendered;
        entry.picture.playing = rendered;
        if (entry.comparison) {
            entry.comparison.hidden = rendered;
        }
        if (rendered || entry.comparison) {
            entry.original.style.setProperty(entry.hiddenProperty,
                entry.lemonGallery ? "0" : "none", "important");
        } else {
            showOriginal(entry);
        }
    }

    function showOriginal({original, hiddenProperty, styleValue, priority}) {
        if (styleValue) {
            original.style.setProperty(hiddenProperty, styleValue, priority);
        } else {
            original.style.removeProperty(hiddenProperty);
        }
    }

    // The switch and the Inspect link sit side by side. On C64GFX
    // they go into the icon bar under the artwork, between the likes on the
    // left and the icons C64GFX pushes to the right, as one ordinary flex item
    // that fills that gap, so they can never overlap either side. When the bar
    // is narrow they shrink with an ellipsis, the link first, and the item pads
    // its roomier side so the pair sits centered under the artwork whenever
    // there is room to. Without that bar, as on CSDb, they go centered right
    // under the screenshot's link, or under the image if it has no link.
    // They stay put while the page's own image is shown. Their styles live in
    // a closed shadow root, so the page's CSS cannot reach them and their CSS
    // cannot reach the page.
    function renderSwitch(entry) {
        const holder = entry.picture.parentElement;
        const bar = holder?.parentElement?.querySelector(":scope > .c64iconbar");
        if (!holder) {
            return null;
        }

        const host = document.createElement("div");
        host.setAttribute(MARK, "tag");
        const shadow = host.attachShadow({mode: "closed"});
        const style = document.createElement("style");
        style.textContent = `
            :host {
                all: initial;
                display: flex;
                justify-content: center;
                gap: ${GAP}px;
                min-width: 0;
                ${bar ? "flex: 1 1 0;" : "margin-top: 8px;"}
            }
            button, a {
                all: unset;
                display: block;
                flex: 0 1 auto;
                min-width: 0;
                overflow: hidden;
                padding: 3px 9px;
                border-radius: 6px;
                background: ${C64_YELLOW};
                color: #000;
                font: 600 12px/1.4 Montserrat, system-ui, -apple-system, sans-serif;
                white-space: nowrap;
                text-overflow: ellipsis;
                cursor: pointer;
            }
            button[aria-pressed="false"] {
                background: ${C64_GRAY};
            }
            a {
                flex-shrink: 4;
                box-shadow: inset 0 0 0 1px ${C64_LIGHT_GRAY};
                background: transparent;
                color: ${C64_LIGHT_GRAY};
            }
            a:hover {
                background: rgba(178, 178, 178, 0.18);
            }
            a svg {
                display: inline-block;
                width: 8px;
                height: 8px;
                margin-left: 4px;
                vertical-align: 0;
            }
            button:focus-visible, a:focus-visible {
                outline: 2px solid ${C64_YELLOW};
                outline-offset: 2px;
            }
            /* On and Off share one cell, sized to the wider, so the switch
               keeps its width and does not shift when it is flipped. */
            .state {
                display: inline-grid;
            }
            .state > span {
                grid-area: 1 / 1;
            }
            .state > span.inactive {
                visibility: hidden;
            }
        `;
        if (entry.lemonGallery) {
            // Match Lemon64's GO button at the size of the slideshow controls.
            style.textContent += `
                button[aria-pressed] {
                    --face: #3d6b9b;
                    --bevel-light: #6795c2;
                    --bevel-dark: #29537d;
                    padding: 4px 8px;
                    border: 1px solid #000;
                    border-radius: 7px;
                    background: var(--face);
                    box-shadow: inset 2px 2px var(--bevel-light), inset -2px -2px var(--bevel-dark);
                    color: #fff;
                    font: 700 12px/1.3 "Roboto Condensed", "Arial Narrow", system-ui, sans-serif;
                    text-transform: uppercase;
                }
                button[aria-pressed="false"] {
                    --face: #59636d;
                    --bevel-light: #85909b;
                    --bevel-dark: #3c4650;
                }
                button:hover { filter: brightness(1.1); }
                button:active { filter: brightness(0.9); }
                button:focus-visible { outline-color: #3d6b9b; }
            `;
        } else if (isMobyGames) {
            // Use MobyGames' primary and standard button colors. Its theme
            // variables inherit into the shadow root and follow theme changes.
            style.textContent += `
                button[aria-pressed="true"] {
                    background: var(--blue, #0074d9);
                    color: var(--white, #fff);
                }
                button[aria-pressed="false"] {
                    background: var(--btn-bg-color, #f0f0f0);
                    color: var(--primary-color, #0d64cf);
                }
                button:focus-visible { outline-color: var(--primary-color, #0d64cf); }
            `;
        }
        const button = document.createElement("button");
        button.type = "button";
        const on = document.createElement("span");
        on.textContent = "On";
        const off = document.createElement("span");
        off.textContent = "Off";
        const state = document.createElement("span");
        state.className = "state";
        state.append(on, off);
        button.append(`${LABEL} `, state);
        const update = () => {
            button.setAttribute("aria-pressed", String(entry.rendered));
            const tooltipOn = entry.comparison
                ? "Rendered by CRT View. Click to show the original screenshot at 2×."
                : TOOLTIP_ON;
            button.title = entry.rendered ? tooltipOn : TOOLTIP_OFF;
            on.classList.toggle("inactive", !entry.rendered);
            off.classList.toggle("inactive", entry.rendered);
        };
        button.addEventListener("click", () => {
            setRendered(entry, !entry.rendered);
            update();
        });
        update();
        shadow.append(style, button);
        const link = entry.inspect ? inspectLink(entry.inspect) : null;
        if (link) {
            shadow.append(link);
        }

        if (entry.lemonGallery) {
            const controls = lemonPageLayout?.row.querySelector(".header-buttons")
                ?? document.querySelector(".screenshot-area > .header-buttons");
            const scanlines = controls?.querySelector(".scanline-toggle");
            const display = scanlines?.style.getPropertyValue("display");
            const priority = scanlines?.style.getPropertyPriority("display");
            scanlines?.style.setProperty("display", "none", "important");
            host.style.cssText = "display: inline-flex; float: right; margin-top: 0;";
            controls?.append(host);
            return {
                remove() {
                    host.remove();
                    if (display) {
                        scanlines.style.setProperty("display", display, priority);
                    } else {
                        scanlines?.style.removeProperty("display");
                    }
                }
            };
        }

        if (!bar) {
            const anchor = holder.tagName === "A" ? holder : entry.original;
            anchor.after(host);
            return {remove: () => host.remove()};
        }
        const firstRightIcon = bar.querySelector(":scope > .c64iconwrap");
        bar.insertBefore(host, firstRightIcon);

        // The gap is rarely centered under the artwork, since the likes are
        // wider than the icons, so the side with more room is padded until the
        // middle of what is left is the middle of the bar. When that would
        // leave too little room for the whole pair, it stays in the middle of
        // the gap instead. Watching the item's own box catches the likes count
        // arriving and changing the gap.
        const balance = () => {
            const barBox = bar.getBoundingClientRect();
            const box = host.getBoundingClientRect();
            const center = barBox.left + barBox.width / 2;
            const lean = (center - box.left) - (box.right - center);
            const needed = button.scrollWidth + (link ? GAP + link.scrollWidth : 0);
            const fits = box.width - Math.abs(lean) >= needed;
            host.style.setProperty("padding-left", fits && lean > 0 ? `${lean}px` : "0px", "important");
            host.style.setProperty("padding-right", fits && lean < 0 ? `${-lean}px` : "0px", "important");
        };
        const observer = new ResizeObserver(balance);
        observer.observe(bar, {box: "border-box"});
        observer.observe(host, {box: "border-box"});
        return {
            remove() {
                observer.disconnect();
                host.remove();
            }
        };
    }

    // {href, name} as bridge.js sends it: a crtview-inspect:// link for this
    // site's artwork and the name of the installed app that opens it.
    function isInspectLink(value) {
        return typeof value?.href === "string" && INSPECT_LINK.test(value.href)
            && typeof value.name === "string" && value.name.trim() !== ""
            && value.name.length <= MAXIMUM_APP_NAME_LENGTH;
    }

    // An outgoing link: the crtview-inspect:// link hands the artwork to the
    // app, and the browser asks before letting a page open an app.
    function inspectLink({href, name}) {
        const link = document.createElement("a");
        link.href = href;
        link.title = `Open this picture in ${name.trim()}`;
        link.textContent = `Inspect in ${name.trim()}`;
        const arrow = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        arrow.setAttribute("viewBox", "0 0 8 8");
        arrow.setAttribute("aria-hidden", "true");
        const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
        path.setAttribute("d", "M1.5 6.5 6.5 1.5M2.5 1.5h4v4");
        path.setAttribute("fill", "none");
        path.setAttribute("stroke", "currentColor");
        path.setAttribute("stroke-width", "1.4");
        path.setAttribute("stroke-linecap", "round");
        path.setAttribute("stroke-linejoin", "round");
        arrow.append(path);
        link.append(arrow);
        return link;
    }

    function altText(original) {
        const image = original instanceof HTMLImageElement ? original : original.querySelector("img");
        return image?.alt || "C64 artwork";
    }
})();
