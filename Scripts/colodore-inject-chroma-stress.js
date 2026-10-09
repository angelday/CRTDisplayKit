// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer

/*
Paste this into the browser console on https://www.colodore.com/.

It imports a canonical C64 PNG, registers it as a temporary VIC-II image in
Pepto's own `images.vic2` table, renders through the site's normal pipeline,
downloads the 320x200 RGB stage before presentation scaling and scanlines,
and installs buttons for re-downloading that stage or the final display canvas.
*/
(async function codexInjectColodoreFixture() {
    const fixtureId = "codex_chroma_stress";
    const outputFilename = "pepto-colodore-chroma-stress-900x598.png";
    const stageRGBFilename = "pepto-colodore-chroma-stress-display-rgb-320x200.png";
    const paletteIndexByHex = new Map([
        [ "000000", 0 ],
        [ "ffffff", 1 ],
        [ "813338", 2 ],
        [ "75cec8", 3 ],
        [ "8e3c97", 4 ],
        [ "56ac4d", 5 ],
        [ "2e2c9b", 6 ],
        [ "edf171", 7 ],
        [ "8e5029", 8 ],
        [ "553800", 9 ],
        [ "c46c71", 10 ],
        [ "4a4a4a", 11 ],
        [ "7b7b7b", 12 ],
        [ "a9ff9f", 13 ],
        [ "706deb", 14 ],
        [ "b2b2b2", 15 ],
    ]);

    function requireColodorePage() {
        const required = [
            "images",
            "decodeImage",
            "renderImage",
            "renderPalette",
            "populateImages",
            "populateSettings",
            "setCurrentSize",
        ];

        for (const name of required) {
            if (!(name in window)) {
                throw new Error(`This does not look like the Colodore page: missing ${name}.`);
            }
        }

        if (!window.images.vic2) {
            throw new Error("Colodore image table has no VIC-II entry.");
        }
    }

    function choosePNGFile() {
        return new Promise((resolve, reject) => {
            const panel = document.createElement("div");
            panel.style.position = "fixed";
            panel.style.top = "12px";
            panel.style.right = "12px";
            panel.style.zIndex = "999999";
            panel.style.padding = "12px";
            panel.style.background = "#111";
            panel.style.color = "#fff";
            panel.style.border = "1px solid #888";
            panel.style.borderRadius = "4px";
            panel.style.font = "13px -apple-system, BlinkMacSystemFont, sans-serif";
            panel.style.boxShadow = "0 6px 20px rgba(0, 0, 0, 0.45)";

            const button = document.createElement("button");
            button.textContent = "Choose chroma stress PNG";
            button.style.cursor = "pointer";
            button.style.color = "#111";
            button.style.padding = "8px 10px";

            const hint = document.createElement("div");
            hint.textContent = "Select Tests/C64DisplayKitTests/Resources/Goldens/colodore-chroma-stress-canonical.png";
            hint.style.marginTop = "8px";
            hint.style.maxWidth = "260px";
            hint.style.color = "#ccc";

            const input = document.createElement("input");
            input.type = "file";
            input.accept = "image/png";
            input.style.display = "none";

            function cleanup() {
                input.remove();
                panel.remove();
            }

            input.addEventListener("change", () => {
                const file = input.files && input.files[0];
                cleanup();
                if (file) {
                    resolve(file);
                } else {
                    reject(new Error("No PNG selected."));
                }
            }, { once: true });
            button.addEventListener("click", () => {
                input.click();
            });

            panel.appendChild(button);
            panel.appendChild(hint);
            document.body.appendChild(panel);
            document.body.appendChild(input);
        });
    }

    async function decodePNG(file) {
        const url = URL.createObjectURL(file);
        try {
            const image = new Image();
            image.src = url;
            await image.decode();

            if (image.naturalWidth !== 320 || image.naturalHeight !== 200) {
                throw new Error(`Expected a 320x200 PNG, got ${image.naturalWidth}x${image.naturalHeight}.`);
            }

            const canvas = document.createElement("canvas");
            canvas.width = image.naturalWidth;
            canvas.height = image.naturalHeight;
            const context = canvas.getContext("2d", { willReadFrequently: true });
            context.imageSmoothingEnabled = false;
            context.drawImage(image, 0, 0);
            return context.getImageData(0, 0, canvas.width, canvas.height);
        } finally {
            URL.revokeObjectURL(url);
        }
    }

    function c64IndexDataFromImageData(imageData) {
        const { width, height, data } = imageData;
        const packed = new Uint8Array(width * height / 2);
        let packedOffset = 0;

        for (let y = 0; y < height; y++) {
            for (let x = 0; x < width; x += 2) {
                const left = paletteIndexAt(data, width, x, y);
                const right = paletteIndexAt(data, width, x + 1, y);
                packed[packedOffset++] = (left << 4) | right;
            }
        }

        return packed;
    }

    function paletteIndexAt(data, width, x, y) {
        const offset = (y * width + x) * 4;
        const hex = byteHex(data[offset]) + byteHex(data[offset + 1]) + byteHex(data[offset + 2]);
        const index = paletteIndexByHex.get(hex);
        if (index === undefined) {
            throw new Error(`Pixel ${x},${y} is not a canonical Colodore C64 color: #${hex}.`);
        }
        return index;
    }

    function byteHex(value) {
        return value.toString(16).padStart(2, "0");
    }

    function base64FromBytes(bytes) {
        let binary = "";
        for (let offset = 0; offset < bytes.length; offset += 8192) {
            binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
        }
        return btoa(binary);
    }

    function renderFixture(base64Data) {
        window.images.vic2[fixtureId] = {
            title: "Codex Chroma Stress",
            author: "Codex Lab",
            year: "2026",
            width: 320,
            data: base64Data,
        };

        if (window.currentChip !== "vic2") {
            window.$(`#select_${window.currentChip}`).removeClass("active");
            window.currentChip = "vic2";
            window.$("#select_vic2").addClass("active");
            window.populateSettings();
        }

        window.currentSize = "triple";
        window.setCurrentSize();
        window.populateImages();
        window.currentImage = fixtureId;
        window.decodeImage();
        window.renderPalette();
        window.renderImage();
    }

    function downloadBlob(blob, filename) {
        if (!blob) {
            throw new Error(`Could not create PNG blob for ${filename}.`);
        }

        const link = document.createElement("a");
        const url = URL.createObjectURL(blob);
        link.href = url;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    function downloadCanvas(canvas, filename) {
        canvas.toBlob((blob) => {
            downloadBlob(blob, filename);
        }, "image/png");
    }

    function downloadCanvasAfterUserGesture(canvas, filename) {
        return new Promise((resolve, reject) => {
            canvas.toBlob((blob) => {
                try {
                    downloadBlob(blob, filename);
                    resolve();
                } catch (error) {
                    reject(error);
                }
            }, "image/png");
        });
    }

    function stageRGBCanvas() {
        const sourceCanvas = document.getElementById("display_rgb");
        const context = window.context_rgb || sourceCanvas?.getContext("2d");
        if (!context) {
            throw new Error("display_rgb context not found.");
        }

        const width = window.displayWidth || 320;
        const height = window.displayHeight || 200;
        const imageData = window.nativeGetImageData
            ? window.nativeGetImageData(context, 0, 0, width, height)
            : context.getImageData(0, 0, width, height);
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        canvas.getContext("2d").putImageData(imageData, 0, 0);
        return canvas;
    }

    function installDownloadPanel() {
        const existing = document.getElementById("codex-colodore-download-panel");
        if (existing) {
            existing.remove();
        }

        const panel = document.createElement("div");
        panel.id = "codex-colodore-download-panel";
        panel.style.position = "fixed";
        panel.style.top = "12px";
        panel.style.right = "12px";
        panel.style.zIndex = "999999";
        panel.style.padding = "12px";
        panel.style.background = "#111";
        panel.style.color = "#fff";
        panel.style.border = "1px solid #888";
        panel.style.borderRadius = "4px";
        panel.style.font = "13px -apple-system, BlinkMacSystemFont, sans-serif";
        panel.style.boxShadow = "0 6px 20px rgba(0, 0, 0, 0.45)";

        const title = document.createElement("div");
        title.textContent = "Chroma Stress rendered";
        title.style.fontWeight = "700";
        title.style.marginBottom = "8px";

        const stageButton = panelButton("Download 320x200 RGB stage", () => {
            downloadCanvasAfterUserGesture(stageRGBCanvas(), stageRGBFilename);
        });
        const finalButton = panelButton("Download 900x598 final", () => {
            const canvas = document.getElementById("display");
            if (!canvas) {
                throw new Error("Display canvas not found.");
            }
            downloadCanvasAfterUserGesture(canvas, outputFilename);
        });
        const bothButton = panelButton("Download both", async () => {
            await downloadCanvasAfterUserGesture(stageRGBCanvas(), stageRGBFilename);
            window.setTimeout(() => {
                const canvas = document.getElementById("display");
                if (!canvas) {
                    throw new Error("Display canvas not found.");
                }
                downloadCanvasAfterUserGesture(canvas, outputFilename);
            }, 350);
        });

        const hint = document.createElement("div");
        hint.textContent = "If the browser blocks multiple downloads, use the first button only.";
        hint.style.marginTop = "8px";
        hint.style.maxWidth = "260px";
        hint.style.color = "#ccc";

        panel.appendChild(title);
        panel.appendChild(stageButton);
        panel.appendChild(finalButton);
        panel.appendChild(bothButton);
        panel.appendChild(hint);
        document.body.appendChild(panel);
    }

    function panelButton(title, action) {
        const button = document.createElement("button");
        button.textContent = title;
        button.style.display = "block";
        button.style.cursor = "pointer";
        button.style.color = "#111";
        button.style.padding = "8px 10px";
        button.style.marginTop = "6px";
        button.style.width = "100%";
        button.addEventListener("click", () => {
            try {
                action();
            } catch (error) {
                console.error(error);
            }
        });
        return button;
    }

    function downloadDisplayCanvas(filename) {
        const canvas = document.getElementById("display");
        if (!canvas) {
            throw new Error("Display canvas not found.");
        }

        downloadCanvas(canvas, filename);
    }

    function downloadDisplayRGBStage(filename) {
        downloadCanvas(stageRGBCanvas(), filename);
    }

    requireColodorePage();

    console.log("Choose Tests/C64DisplayKitTests/Resources/Goldens/colodore-chroma-stress-canonical.png");
    const file = await choosePNGFile();
    const imageData = await decodePNG(file);
    const packed = c64IndexDataFromImageData(imageData);
    renderFixture(base64FromBytes(packed));

    window.codexDownloadColodoreDisplay = () => downloadDisplayCanvas(outputFilename);
    window.codexDownloadColodoreDisplayRGBStage = () => downloadDisplayRGBStage(stageRGBFilename);
    window.codexDownloadColodoreChromaStressStages = () => {
        downloadDisplayRGBStage(stageRGBFilename);
        window.setTimeout(() => downloadDisplayCanvas(outputFilename), 350);
    };
    installDownloadPanel();
    downloadDisplayRGBStage(stageRGBFilename);

    console.log(`Rendered ${fixtureId}. Downloading ${stageRGBFilename}.`);
    console.log(`Use the floating panel or codexDownloadColodoreDisplay() for ${outputFilename}.`);
    console.log("You can re-download with: codexDownloadColodoreDisplay()");
    console.log("You can re-download the 320x200 stage with: codexDownloadColodoreDisplayRGBStage()");
}()).catch((error) => {
    console.error(error);
});
