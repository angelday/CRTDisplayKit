// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer
import {renderColodore} from "@c64displaykit/canvas/convenience";
import {encodeRenderedPNG} from "@c64displaykit/canvas/png";
import {download,showError,clearError,setStatus} from "../example-ui.js";
let input=null,canvas=null,request=null,revision=0;
async function render(source){
  request?.abort();request=new AbortController();const id=++revision;
  try {
    const result=await renderColodore(source,{signal:request.signal,settings:{brightness:Number(document.getElementById("brightness").value)}});
    if(id!==revision)return;
    input=source;canvas=result;document.getElementById("result").replaceChildren(canvas);clearError();
    setStatus(`Rendered ${canvas.width} × ${canvas.height} with one library call.`);
  }catch(error){if(id===revision&&error.code!=="aborted")showError(error);}
}
document.getElementById("file").addEventListener("change",event=>{const file=event.target.files[0];if(file)render(file);});
document.getElementById("render").addEventListener("click",()=>{if(input)render(input);});
document.getElementById("save").addEventListener("click",async()=>{
  if(!canvas)return;
  const pixels=canvas.getContext("2d").getImageData(0,0,canvas.width,canvas.height);
  try{download(await encodeRenderedPNG({width:pixels.width,height:pixels.height,rgba:pixels.data}),"c64-one-call-rendered.png");}catch(error){showError(error);}
});
window.addEventListener("pagehide",event=>{if(!event.persisted)request?.abort();});
const startupRevision=revision;
try{
  const sample=await (await fetch("../sample.png")).blob();
  if(revision===startupRevision)await render(sample);
}catch(error){if(revision===startupRevision)showError(error);}
