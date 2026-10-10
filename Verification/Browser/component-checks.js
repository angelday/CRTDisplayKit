// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer
export async function runComponentChecks(api,component,fixtures,origin,corsOrigin,preUpgrade) {
  const checks=[],frames=[],elements=[];
  const check=(condition,label)=>{if(!condition)throw Error(label);checks.push(label);};
  const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  const bytes=id=>Uint8Array.from(fixtures.find(f=>f.id===id).bytes);
  const raw=(offset=0)=>({width:7,height:5,rgba:Uint8Array.from(Array.from({length:35},(_,i)=>{
    const c=api.CANONICAL_PALETTE[(i*7+offset)%16];return [c.r,c.g,c.b,255];
  }).flat())});
  const accepted=input=>api.prepareImageImport(input).accept();
  const frameBytes=c=>Array.from(c.getContext("2d").getImageData(0,0,c.width,c.height).data);
  const expected=(image,settings={},output="presentation-3x")=>{
    const renderer=api.createColodoreRenderer();
    try { renderer.render(image.indexedImage,{settings,output});return renderer.readback(); }
    finally {renderer.dispose();}
  };
  function expectFrame(element,wanted,label) {
    const actual=element.readback();
    check(actual.width===wanted.width&&actual.height===wanted.height&&equal(Array.from(actual.rgba),Array.from(wanted.rgba)),label);
    check(equal(frameBytes(element.canvas),Array.from(wanted.rgba)),label+" visible canvas");
    frames.push({label,width:actual.width,height:actual.height,rgba:actual.rgba});
  }
  async function reject(promise,domain,code,label) {
    let error;try{await promise;}catch(value){error=value;}
    check(error instanceof api.C64ImportError&&error.domain===domain&&error.code===code,`${label}: ${error?.domain}/${error?.code}`);
    return error;
  }
  function create(attributes={}) {
    const element=document.createElement("c64-display");elements.push(element);
    for(const [name,value] of Object.entries(attributes))element.setAttribute(name,value);
    document.body.append(element);return element;
  }
  const originalDecode=Image.prototype.decode;
  let decodes=0;Image.prototype.decode=function(){decodes++;return originalDecode.call(this);};
  const activeURLs=new Set(),makeURL=URL.createObjectURL.bind(URL),revokeURL=URL.revokeObjectURL.bind(URL);
  URL.createObjectURL=blob=>{const url=makeURL(blob);activeURLs.add(url);return url;};
  URL.revokeObjectURL=url=>{activeURLs.delete(url);revokeURL(url);};
  try {
    check(customElements.get("c64-display")===component.C64DisplayElement,"explicit component registration");
    check(component.registerC64Display()===component.C64DisplayElement,"repeat registration returns same constructor");
    const second=await import("/Browser/src/component.js?second-copy");
    check(second.C64DisplayElement===component.C64DisplayElement,"duplicate module copy reuses registered implementation");
    await preUpgrade.ready;elements.push(preUpgrade);
    expectFrame(preUpgrade,expected(accepted(raw()),{brightness:61}),"pre-registration image/settings properties upgrade");
    const e=create({alt:"Spectrum through Colodore",id:"display-one",class:"artwork"});
    const events=[];for(const type of ["loading","ready","error","render"])e.addEventListener(type,event=>events.push({type,...event.detail}));
    const early=e.ready;e.image=raw();await early;
    check(e.state.status==="ready"&&e.getAttribute("aria-busy")==="false","first readiness and busy state");
    check(events.some(x=>x.type==="loading")&&events.some(x=>x.type==="ready")&&events.some(x=>x.type==="render"&&x.reason==="source"),"source lifecycle events");
    check(e.canvas.getAttribute("aria-label")==="Spectrum through Colodore"&&e.canvas.getAttribute("role")==="img","accessible canvas alt label");
    check(e.id==="display-one"&&e.className==="artwork"&&e.shadowRoot.querySelector('[part="status"]').hidden,"ordinary host attributes and status parts");
    expectFrame(e,expected(accepted(raw())),"default component/core parity");
    const config={brightness:64,contrast:86,saturation:73,scanLines:false,hanoverBars:true,chromaSubsampling:false,delayLine:false,delayType:"u-only-1084",chipRevision:"vicii-first"};
    e.settings=config;e.output="presentation-2x";
    expectFrame(e,expected(accepted(raw()),config,"presentation-2x"),"full settings property and output parity");
    check(e.getAttribute("scanlines")==="false"&&e.getAttribute("chip-revision")==="vicii-first","settings reflect documented attributes");
    e.setAttribute("scanlines","");check(e.scanLines===true,"bare boolean attribute enables setting");
    e.setAttribute("scanlines","false");check(e.scanLines===false,"false boolean attribute disables setting");
    e.removeAttribute("brightness");check(e.brightness===50,"removed numeric attribute restores default");
    e.removeAttribute("scanlines");check(e.scanLines===true,"removed boolean attribute restores default");
    const before=e.readback(),validSettings=e.settings,errorCount=events.filter(x=>x.type==="error").length;
    e.setAttribute("brightness","invalid");
    check(events.filter(x=>x.type==="error").length===errorCount+1&&e.state.error.code==="invalidAttribute","invalid attribute reports structured event");
    expectFrame(e,before,"invalid attribute preserves canvas");check(equal(e.settings,validSettings),"invalid attribute preserves valid configuration");
    check(!e.shadowRoot.querySelector('[part="status"]').hidden,"error fallback is visible");
    e.brightness=57;check(e.state.status==="ready","valid correction clears parameter error");
    await reject((async()=>{e.settings={brightness:101};})(),"component","invalidSettings","invalid settings property rejects");
    e.settings={brightness:58};check(e.contrast===100&&e.scanLines===true,"settings property replaces omitted settings with defaults");
    e.alt="";check(e.canvas.getAttribute("aria-hidden")==="true"&&!e.canvas.hasAttribute("aria-label"),"empty alt marks output decorative");
    e.alt="Restored label";
    const nativePNG=await api.preparePNG(bytes("canonical-indexed"));
    const srcOnly=create({src:"/fixtures/canonical-indexed.png"});await srcOnly.ready;
    check(equal(srcOnly.settings,api.DEFAULT_SETTINGS)&&srcOnly.output==="presentation-3x"&&srcOnly.mode==="display"&&srcOnly.playing===true,
      "src-only markup uses all public display defaults");
    expectFrame(srcOnly,expected(nativePNG.accept()),"src-only markup renders with default parameters");
    const sourceDecodeStart=decodes;e.image=new File([bytes("canonical-indexed")],"c64.png");await e.ready;
    check(decodes===sourceDecodeStart+1,"File source decodes once");
    e.brightness=62;e.output="signal-rgb";e.chipRevision="vicii-first";
    check(decodes===sourceDecodeStart+1,"attribute updates do not decode source again");
    expectFrame(e,expected(nativePNG.accept(),e.settings,e.output),"PNG component/convenience/core parity");
    const convenience=await api.renderColodore(bytes("canonical-indexed"),{settings:e.settings,output:e.output});
    check(equal(frameBytes(convenience),frameBytes(e.canvas)),"actual one-shot and component pixels agree");
    const exported=await api.decodePNG(await e.exportRenderedPNG());
    check(equal(Array.from(exported.image.rgba),Array.from(e.readback().rgba)),"component rendered export pixels");
    const indexed=await api.decodePNG(await e.exportIndexedPNG());
    check(equal(Array.from(indexed.image.rgba),Array.from(nativePNG.accept().canonicalPreview().rgba)),"component indexed export pixels");
    const bounded=e.readback();e.image={width:17000,height:1,rgba:new Uint8Array(17000*4)};
    await reject(e.ready,"preparation","imageTooLarge","raw source bounds before snapshot allocation");
    check(equal(Array.from(e.readback().rgba),Array.from(bounded.rgba)),"oversized decoded source preserves prior output");
    const resize=create({style:"width:900px",alt:"Responsive image"});resize.image=raw();await resize.ready;
    const parent=document.createElement("div");parent.style.width="120px";document.body.append(parent);parent.append(resize);
    await resize.ready;check(resize.canvas.getBoundingClientRect().width<=120.1&&resize.canvas.width===20,"responsive CSS keeps intrinsic pixels");
    expectFrame(resize,expected(accepted(raw())),"CSS sizing does not change intrinsic frame");parent.remove();
    const fallback=create();const content=document.createElement("span");content.slot="fallback";content.textContent="Page-owned fallback";fallback.append(content);
    check(fallback.shadowRoot.querySelector("slot").assignedElements()[0]===content,"custom fallback slot stays page-owned");
    // Source replacement and URL loading use normal browser fetch.
    const url=create({src:"/fixtures/canonical-indexed.png",brightness:"60",output:"signal-rgb"});await url.ready;
    expectFrame(url,expected(nativePNG.accept(),{brightness:60},"signal-rgb"),"relative src URL pipeline");
    const urlFrame=url.readback();url.src="/fixtures/missing.png";
    const http=await reject(url.ready,"component","httpError","HTTP failure readiness");
    check(http.details.status===404&&url.state.status==="error","HTTP error status and fallback");expectFrame(url,urlFrame,"HTTP failure keeps previous picture");
    url.src="/fixtures/not-a-png.png";await reject(url.ready,"pngMetadata","invalidSignature","PNG header failure readiness");expectFrame(url,urlFrame,"decode failure keeps previous picture");
    url.src="/fixtures/seventeen-colors.png";await reject(url.ready,"preparation","tooManyColors","excess palette failure readiness");expectFrame(url,urlFrame,"mapping failure keeps previous picture");
    url.src=corsOrigin+"/fixtures/canonical-indexed.png";await reject(url.ready,"component","sourceLoadFailed","normal cross-origin CORS failure");
    url.src="/fixtures/slow.png?latest-parameters";const slowReady=url.ready;check(url.getAttribute("aria-busy")==="true","URL loading exposes busy state");
    url.settings={brightness:67,scanLines:false};url.output="presentation-2x";await slowReady;
    expectFrame(url,expected(nativePNG.accept(),url.settings,url.output),"latest parameters apply during URL fetch");
    url.src="/fixtures/slow.png?supersede";const older=url.ready;url.image=raw(3);
    await reject(older,"component","superseded","new image supersedes pending fetch");await url.ready;
    expectFrame(url,expected(accepted(raw(3)),url.settings,url.output),"superseded fetch cannot publish");check(!url.hasAttribute("src"),"image property replaces src selection");
    // Held decode, cancellation on removal, and stable prepared data on reconnect.
    const detachable=create();detachable.image=raw();await detachable.ready;
    let started;const entered=new Promise(resolve=>started=resolve);
    Image.prototype.decode=function(){started();return new Promise(()=>{});};
    detachable.image=bytes("canonical-indexed");const loading=detachable.ready;await entered;
    const saved=frameBytes(detachable.canvas);detachable.remove();
    await reject(loading,"component","disconnected","disconnect rejects in-flight readiness");
    await new Promise(resolve=>setTimeout(resolve,0));
    check(activeURLs.size===0&&equal(frameBytes(detachable.canvas),saved),"disconnect cancels decode URL and retains pixels: urls="+activeURLs.size);
    Image.prototype.decode=function(){decodes++;return originalDecode.call(this);};
    document.body.append(detachable);await detachable.ready;
    const decodedOnce=decodes,stableCanvas=detachable.canvas;detachable.remove();document.body.append(detachable);await detachable.ready;
    check(decodes===decodedOnce&&detachable.canvas===stableCanvas,"reconnect reuses prepared PNG with same output element");
    expectFrame(detachable,expected(nativePNG.accept()),"reconnected output parity");
    // Source ownership works even if bytes are assigned while disconnected.
    const owned=document.createElement("c64-display");elements.push(owned);const ownedBytes=bytes("canonical-indexed");owned.image=ownedBytes;ownedBytes.fill(0);
    const getterBytes=owned.image;getterBytes.fill(0);document.body.append(owned);await owned.ready;
    expectFrame(owned,expected(nativePNG.accept()),"disconnected assignment snapshots source and getter bytes");
    const a=raw(),b=raw(1),pair=api.prepareRelatedPhases({phaseA:api.prepareImageImport(a),phaseB:api.prepareImageImport(b)});
    const mapping=pair.intent.makeMappingState();mapping.assign(pair.intent.sourceColors[0],7);const reviewed=pair.accept(mapping);
    const lace=create({playing:"false",output:"signal-rgb","phase-duration":"20"});lace.image=reviewed;await lace.ready;
    expectFrame(lace,expected(reviewed.phaseA,{},"signal-rgb"),"accepted laced phase A mapping");
    lace.mode="pixels";const intent=reviewed.intent.canonicalPreview();
    expectFrame(lace,{width:intent.width,height:intent.height,rgba:intent.rgba},"laced Pixels intent");
    lace.mode="display";lace.settings={brightness:64};
    expectFrame(lace,expected(reviewed.phaseA,lace.settings,"signal-rgb"),"paused laced settings update");
    let phaseEvent;const nextPhase=new Promise(resolve=>{phaseEvent=event=>{if(event.detail.reason==="phase")resolve(event.detail);};lace.addEventListener("render",phaseEvent);});
    lace.play();let timeout;
    try {await Promise.race([nextPhase,new Promise((_,reject)=>timeout=setTimeout(()=>reject(Error("component laced clock did not advance")),2000))]);}
    finally {clearTimeout(timeout);lace.removeEventListener("render",phaseEvent);}
    lace.pause();const current=lace.state.display.phase;
    expectFrame(lace,expected(reviewed[current],lace.settings,"signal-rgb"),"component delegates actual phase playback");
    check(!lace.state.display.animating&&lace.getAttribute("playing")==="false","pause reflects and stops scheduling");
    lace.play();lace.remove();check(lace.state.status==="disconnected"&&lace.state.display===null,"disconnect releases laced controller");
    document.body.append(lace);await lace.ready;lace.pause();
    expectFrame(lace,expected(reviewed.phaseA,lace.settings,"signal-rgb"),"laced reconnection starts from prepared phase A");
    const preparedLace=create({playing:"false",output:"signal-rgb"});preparedLace.image=pair;await preparedLace.ready;
    const autoPair=pair.accept();expectFrame(preparedLace,expected(autoPair.phaseA,{},"signal-rgb"),"prepared laced pair autoacceptance");
    let duringLoading;const loadingPhase=new Promise(resolve=>{duringLoading=event=>{if(event.detail.reason==="phase")resolve();};preparedLace.addEventListener("render",duringLoading);});
    preparedLace.play();preparedLace.src="/fixtures/slow.png?while-playing";const replacedPlaying=preparedLace.ready;
    let loadingTimeout;
    try{await Promise.race([loadingPhase,new Promise((_,reject)=>loadingTimeout=setTimeout(()=>reject(Error("previous laced source stopped during fetch")),2000))]);}
    finally{clearTimeout(loadingTimeout);preparedLace.removeEventListener("render",duringLoading);}
    check(preparedLace.state.display.animating&&preparedLace.state.status==="loading","previous laced source continues during replacement fetch");
    preparedLace.image={width:1,height:1,rgba:Uint8Array.of(1,1,1,128)};
    await reject(preparedLace.ready,"preparation","partiallyTransparentPixel","failed latest source while playing");
    await reject(replacedPlaying,"component","superseded","failed latest request supersedes fetch");
    check(preparedLace.state.display.sourceKind==="related"&&preparedLace.state.display.animating,"failed replacement preserves previous laced playback");preparedLace.pause();
    const iframe=document.createElement("iframe");document.body.append(iframe);
    try {
      const adopted=iframe.contentDocument.adoptNode(detachable);iframe.contentDocument.body.append(adopted);await adopted.ready;
      check(adopted.canvas instanceof iframe.contentWindow.HTMLCanvasElement,"adoption recreates output in new document realm");
      expectFrame(adopted,expected(nativePNG.accept()),"adopted component output parity");
      const relative=create({src:"../../fixtures/canonical-indexed.png",output:"signal-rgb"});await relative.ready;
      const base=iframe.contentDocument.createElement("base");base.href=origin+"/alt/first/deep/";iframe.contentDocument.head.append(base);
      iframe.contentDocument.body.append(iframe.contentDocument.adoptNode(relative));await relative.ready;
      const alternate=(await api.preparePNG(bytes("canonical-truecolor"))).accept();
      expectFrame(relative,expected(alternate,{},"signal-rgb"),"adopted relative URL resolves against new document base");relative.remove();
      document.body.append(document.adoptNode(adopted));await adopted.ready;
      check(adopted.canvas instanceof HTMLCanvasElement,"readoption restores parent realm");
    } finally {iframe.remove();}
    const independent=create();independent.image=raw();await independent.ready;e.settings={brightness:10};
    expectFrame(independent,expected(accepted(raw())),"independent elements retain separate settings");
    independent.src=null;await reject(independent.ready,"component","noSource","clearing image selection readiness");
    check(independent.canvas.width===0&&!independent.state.display.hasImage,"clearing source releases prior image and output");
    check(activeURLs.size===0,"all completed sources release temporary decoder URLs");
  } finally {
    for(const element of elements)element.remove();
    Image.prototype.decode=originalDecode;URL.createObjectURL=makeURL;URL.revokeObjectURL=revokeURL;
  }
  return {checks,comparisons:await Promise.all(frames.map(async({rgba,...facts})=>({...facts,
    sha256:Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",rgba))).map(value=>value.toString(16).padStart(2,"0")).join("")})))};
}
