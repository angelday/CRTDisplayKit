// Shadow styles for the artwork trigger and its inspector.
export const INSPECTOR_STYLES = `
.artwork, .inspector, .inspector *, .inspector *::before {
    box-sizing: border-box;
}

.artwork {
    display: block;
    width: 100%;
    padding: 0;
    border: 0;
    background: none;
}

.artwork:enabled {
    cursor: pointer;
}

.artwork:focus-visible {
    outline: 2px solid #d3d379;
    outline-offset: 3px;
}

.artwork[data-original] > canvas {
    display: none;
}

::slotted(img[slot="original"]) {
    display: block;
    width: 100%;
    height: auto;
    image-rendering: pixelated;
}

.palette {
    min-width: 0;
    padding-block: 0.75rem;
    border-block: 1px solid rgb(255 255 255 / 0.12);
}

.inspector[data-view="original"] .palette {
    padding-bottom: 0;
    border-bottom: 0;
}

.palette h2 {
    margin: 0;
    font-size: inherit;
    display: flex;
    justify-content: space-between;
    gap: 0.5rem;
    margin-bottom: 0.5rem;
    font-weight: inherit;
}

.palette h2 > :last-child {
    color: #d4d4d4;
}

.palette ul {
    display: grid;
    grid-template-columns: repeat(8, minmax(0, 1fr));
    gap: 0.25rem;
    list-style: none;
    margin: 0;
    padding: 0;
}

.palette li {
    display: flex;
}

.palette-swatch {
    width: 100%;
    aspect-ratio: 1;
    border-radius: 0.25rem;
}

.palette-unused {
    background-image: linear-gradient(to bottom right,
        transparent calc(50% - 1px), #a50f15 calc(50% - 1px),
        #a50f15 calc(50% + 1px), transparent calc(50% + 1px));
}

.inspector {
    display: grid;
    contain: inline-size;
    margin: 1rem auto 0;
    gap: 0.75rem;
    width: min(100%, 22rem);
    padding: 0.75rem;
    border-radius: 0.875rem;
    background: #262626;
    box-shadow: 0 0.75rem 2rem rgb(0 0 0 / 0.28);
    font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    font-size: 0.9375rem;
    line-height: 1.5;
    color: #f5f5f5;
}

.facts {
    display: grid;
    gap: 0.25rem;
    margin: 0;
}

.facts div {
    display: flex;
    justify-content: space-between;
    gap: 0.5rem;
}

.facts dd {
    margin: 0;
    color: #d4d4d4;
    font-variant-numeric: tabular-nums;
}

.inspector-controls {
    display: grid;
    gap: 0.375rem;
}

.inspector-control {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    column-gap: 0.5rem;
}

.inspector-control label {
    display: flex;
    align-items: center;
    gap: 0.375rem;
}

.inspector-control svg {
    width: 1rem;
    height: 1rem;
    flex: none;
    fill: #fff;
}

.inspector-control output {
    font-variant-numeric: tabular-nums;
    color: #a3a3a3;
}

.inspector-control input {
    grid-column: 1 / -1;
    width: 100%;
    min-height: 1.5rem;
    margin: 0;
    accent-color: #d3d379;
    cursor: pointer;
}

.inspector-buttons {
    display: flex;
    gap: 0.5rem;
}

.inspector-buttons button {
    display: flex;
    flex: 1;
    appearance: none;
    align-items: center;
    justify-content: center;
    min-height: 2rem;
    padding: 0.25rem 0.5rem;
    border: 0;
    border-radius: 0.5rem;
    background: #3a3a3a;
    color: inherit;
    font: inherit;
    white-space: nowrap;
}

.inspector-buttons button:hover {
    background: #474747;
}

.inspector :is(button, input, .inspector-filename):focus-visible {
    outline: 2px solid #d3d379;
    outline-offset: 2px;
}

.inspector-buttons button:disabled {
    display: none;
}

.inspector[data-view="original"] :is(.inspector-controls, .inspector-buttons) {
    display: none;
}

.inspector[hidden],
.inspector [hidden] {
    display: none;
}

.inspector-bar {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    align-items: center;
    position: relative;
}

.inspector-filename {
    margin: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font: inherit;
    font-family: "SF Mono", SFMono-Regular, ui-monospace, Menlo, Monaco, Consolas, monospace;
    font-weight: 600;
}

.inspector-close {
    position: absolute;
    top: 50%;
    right: 0;
    display: none;
    place-items: center;
    width: 1.5rem;
    height: 1.5rem;
    padding: 0;
    border: 0;
    border-radius: 9999px;
    background: rgb(255 255 255 / 0.1);
    color: #a3a3a3;
    cursor: pointer;
    translate: 50% -50%;
}

.inspector-close:hover {
    background: rgb(255 255 255 / 0.05);
    color: #fff;
}

.inspector-close svg {
    width: 1rem;
    height: 1rem;
}

@media (min-width: 48rem) and (min-height: 32rem) {
    .inspector {
        position: fixed;
        inset: auto;
        margin: 0;
        border: 0;
        z-index: 20;
        width: 15.5rem;
        max-height: calc(100vh - 1rem);
        overflow-y: auto;
        padding: 0 1.5rem 1.5rem;
        gap: 1rem;
        background: rgb(38 38 38 / 0.72);
        -webkit-backdrop-filter: blur(20px) saturate(1.5);
        backdrop-filter: blur(20px) saturate(1.5);
        box-shadow: 0 0.75rem 2rem rgb(0 0 0 / 0.35);
        cursor: grab;
        touch-action: none;
    }

    .inspector[data-dragging] {
        cursor: grabbing;
    }

    .inspector :is(.inspector-buttons button, label) {
        cursor: pointer;
    }

    .inspector-bar {
        height: 3rem;
        padding-inline-end: 1.25rem;
    }

    .inspector-close {
        display: grid;
    }

    .palette {
        padding-block: 1rem;
    }
}

`;
