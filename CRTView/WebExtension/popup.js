// The toolbar popup shows the current page status, a shared switch for CRT
// filtering, and example pages. Open pages follow the setting via bridge.js.

(() => {
    "use strict";

    const toggle = document.getElementById("crt-filtering");
    const pageStatus = document.getElementById("page-status");
    let settingChanged = false;
    const statusLabels = {
        on: "The CRT effect is on for this page.",
        off: "Showing the original image. Click CRT effect: Off to turn the effect back on.",
        rendering: "Rendering the screenshot…",
        "waiting-renderer": "The page renderer has not started. Reload the page.",
        "waiting-image": "Waiting for a supported screenshot gallery to initialize.",
        unmatched: "No supported screenshot found in the current page.",
        loading: "Loading the screenshot…",
        disabled: "CRT filtering is switched off."
    };

    async function readPageStatus() {
        try {
            const [tab] = await extensionAPI.tabs.query({active: true, currentWindow: true});
            if (!Number.isInteger(tab?.id) || tab.id < 0) {
                throw new Error("no active tab");
            }
            const status = await extensionAPI.tabs.sendMessage(tab.id, {type: "crtViewStatus"});
            if (!status?.stage) {
                throw new Error("no page status");
            }
            return status.stage === "error"
                ? `CRT rendering could not start: ${status.detail}`
                : (statusLabels[status.stage] || status.detail || "Waiting for the page renderer.");
        } catch {
            return "No page script responded. Allow CRT View access to this website and reload the page.";
        }
    }

    readCRTFilteringSetting().then(async enabled => {
        toggle.checked = enabled;
        toggle.disabled = false;
        const label = enabled ? await readPageStatus() : statusLabels.disabled;
        if (!settingChanged) {
            pageStatus.textContent = label;
        }
    }, error => {
        pageStatus.textContent = "Could not read the CRT filtering setting.";
        console.warn("CRT View could not read its setting:", error);
    });

    toggle.addEventListener("change", async () => {
        settingChanged = true;
        toggle.disabled = true;
        const enabled = toggle.checked;
        try {
            await extensionAPI.storage.local.set({[CRT_FILTERING_SETTING]: enabled});
            pageStatus.textContent = enabled
                ? "Reopen this menu to check the updated page status."
                : statusLabels.disabled;
        } catch (error) {
            toggle.checked = !enabled;
            pageStatus.textContent = "Could not save the CRT filtering setting.";
            console.warn("CRT View could not save its setting:", error);
        } finally {
            toggle.disabled = false;
        }
    });

    // Links open in a new tab and close the popup, as a popup's own navigation
    // would only replace the popup.
    for (const link of document.querySelectorAll("a[href]")) {
        link.addEventListener("click", event => {
            event.preventDefault();
            extensionAPI.tabs.create({url: link.href}).then(() => window.close(), error => {
                console.warn("CRT View could not open a tab:", error);
            });
        });
    }
})();
