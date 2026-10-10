// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer
import {CANONICAL_COLOR_NAMES} from "@c64displaykit/canvas/import";
import {preparePNG,encodeIndexedPNG} from "@c64displaykit/canvas/png";
import {createColodoreRenderer} from "@c64displaykit/canvas";
import {download,showError,clearError,setStatus} from "../example-ui.js";

const rendered=document.getElementById("rendered");
function renderAccepted(image){
  const renderer=createColodoreRenderer({canvas:rendered});
  try{renderer.render(image.indexedImage);}finally{renderer.dispose();}
}
let prepared=null,mapping=null,accepted=null,request=null,revision=0;
function draw(canvas,image){canvas.width=image.width;canvas.height=image.height;canvas.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(image.rgba),image.width,image.height),0,0);}
function updateRows(){for(const select of document.querySelectorAll("#mapping select"))select.value=mapping.targetIndexFor(mapping.sourceColors[Number(select.dataset.row)]);}
function accept(){
  const next=prepared.accept(mapping);
  renderAccepted(next);accepted=next;
  draw(document.getElementById("canonical"),next.canonicalPreview());updateRows();clearError();
  setStatus(`${prepared.sourceColorCount} source colors → accepted C64 indices → ${rendered.width} × ${rendered.height}`);
}
function rows(){
  const body=document.getElementById("mapping");body.replaceChildren();
  mapping.sourceColors.forEach((color,row)=>{
    const tr=document.createElement("tr"),label=document.createElement("td"),choice=document.createElement("td"),swatch=document.createElement("span"),select=document.createElement("select");
    swatch.className="swatch";swatch.style.background=`rgb(${color.r},${color.g},${color.b})`;label.append(swatch,document.createTextNode(`${color.r}, ${color.g}, ${color.b}`));
    select.dataset.row=row;select.setAttribute("aria-label",`C64 index for source color ${row+1}`);
    CANONICAL_COLOR_NAMES.forEach((name,index)=>{const option=document.createElement("option");option.value=index;option.textContent=`${index} · ${name}`;select.append(option);});
    select.addEventListener("change",()=>{mapping.assign(color,Number(select.value));accept();});
    choice.append(select);tr.append(label,choice);body.append(tr);
  });updateRows();
}
async function load(input){
  request?.abort();request=new AbortController();const signal=request.signal,id=++revision;
  try {
    const candidate=await preparePNG(input,{signal}),state=candidate.makeMappingState(),next=candidate.accept(state);
    if(id!==revision)return;
    renderAccepted(next);
    prepared=candidate;mapping=state;accepted=next;draw(document.getElementById("original"),prepared.sourceImage);rows();draw(document.getElementById("canonical"),next.canonicalPreview());clearError();
    setStatus(`${prepared.sourceColorCount} source colors → accepted C64 indices → ${rendered.width} × ${rendered.height}`);
  }catch(error){if(id===revision&&error.code!=="aborted")showError(error);}
}
document.getElementById("file").addEventListener("change",event=>{const file=event.target.files[0];if(file)load(file);});
document.getElementById("reset").addEventListener("click",()=>{if(mapping){mapping.resetToInitialMappings();accept();}});
document.getElementById("indexed").addEventListener("click",async()=>{try{if(accepted)download(await encodeIndexedPNG(accepted),"c64-mapping-indexed.png");}catch(error){showError(error);}});
window.addEventListener("pagehide",event=>{if(!event.persisted){request?.abort();}});
const startupRevision=revision;
try{
  const sample=await (await fetch("../sample.png")).blob();
  if(revision===startupRevision)await load(sample);
}catch(error){if(revision===startupRevision)showError(error);}
