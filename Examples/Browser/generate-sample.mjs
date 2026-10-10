// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer
import {writeFile} from "node:fs/promises";
import {createSample,sourceRGBA} from "./patterns.js";
import {encodeRenderedPNG} from "../../Browser/src/png.js";
const image=createSample("night-drive"),rgba=sourceRGBA(image);
// Shift each visible source RGB slightly so the mapping-review example has a
// noncanonical proposal. Each source identity stays distinct; no new art is used.
for(let offset=0;offset<rgba.length;offset++)if(offset%4!==3)rgba[offset]=Math.min(255,rgba[offset]+1);
const blob=await encodeRenderedPNG({width:image.width,height:image.height,rgba});
await writeFile(new URL("./sample.png",import.meta.url),new Uint8Array(await blob.arrayBuffer()));
