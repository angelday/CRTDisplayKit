// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer
export function download(blob,filename) {
  const url=URL.createObjectURL(blob),link=document.createElement("a");
  link.href=url;link.download=filename;document.body.append(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
export function showError(error) {
  const target=document.getElementById("error");
  target.textContent=error.code === "tooManyColors" ? "Choose a PNG with at most 16 visible colors."
    : error.code === "partiallyTransparentPixel" ? "Use fully opaque or fully transparent pixels."
    : error.code === "nonOpaqueRenderedPixel" ? "Transparent Pixels can be saved with indexed PNG export."
    : "The image could not be displayed. Check the PNG and try again.";
  target.hidden=false;
}
export function clearError(){document.getElementById("error").hidden=true;}
export function setStatus(text){document.getElementById("status").textContent=text;}
