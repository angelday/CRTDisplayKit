// Shared by the toolbar popup and isolated-world content scripts.
const CRT_FILTERING_SETTING = "crtFilteringEnabled";

async function readCRTFilteringSetting() {
    const legacyKeys = ["enabledOnC64GFX", "enabledOnCSDb", "enabledOnMobyGames", "enabledOnLemon64"];
    const values = await extensionAPI.storage.local.get([CRT_FILTERING_SETTING, ...legacyKeys]);
    const enabled = values[CRT_FILTERING_SETTING];
    if (typeof enabled === "boolean") {
        return enabled;
    }
    // Keep filtering off until the user opts in if any site was disabled.
    return legacyKeys.every(key => values[key] !== false);
}
