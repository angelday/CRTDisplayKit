import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {configurationFromSettings, settingsFromConfiguration, DEFAULT_SETTINGS} from "../../JavaScript/src/internal/contract.js";

const path = process.argv[2];
if (!path) throw new Error("usage: node Verification/Browser/verify-native-configuration.mjs native-config.json");
const configuration = JSON.parse(readFileSync(path, "utf8"));
assert.deepEqual(configurationFromSettings(), configuration);
assert.deepEqual(settingsFromConfiguration(configuration), DEFAULT_SETTINGS);
console.log("Native CLI configuration matches the browser contract in both directions.");
