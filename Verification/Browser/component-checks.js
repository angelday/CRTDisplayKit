import {pixelPreview} from "./comparison-support.js";
import {createOriginalOracle} from "./original-oracle.js";

export async function runComponentChecks(api,component,fixtures,origin,corsOrigin,preUpgrade) {
  const paletteOracle=await createOriginalOracle({willReadFrequently:false});
  // Oracles take Colodore's own setting names; component settings carry a colodore/vice prefix.
  const toColodore=settings=>Object.fromEntries(Object.entries(settings).filter(([key])=>!key.startsWith("vice"))
    .map(([key,value])=>[key.startsWith("colodore")?key[8].toLowerCase()+key.slice(9):key,value]));
  const pixelExpected=(preview,scale,settings={},aspectCorrection=true)=>pixelPreview(preview,scale,paletteOracle.rgbPalette(api.normalizeSettings(toColodore(settings))),aspectCorrection);
  const checks=[],frames=[],elements=[],phaseSourceURLs=[];
  const check=(condition,label)=>{if(!condition)throw Error(label);checks.push(label);};
  const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  const paletteRows=palette=>Array.from(palette,rgb=>Array.from(rgb));
  const bytes=id=>Uint8Array.from(fixtures.find(f=>f.id===id).bytes);
  const raw=(offset=0)=>({width:7,height:5,rgba:Uint8Array.from(Array.from({length:35},(_,i)=>{
    const c=api.CANONICAL_PALETTE[(i*7+offset)%16];return [c.r,c.g,c.b,255];
  }).flat())});
  const accepted=input=>api.prepareImageImport(input).accept();
  const frameBytes=c=>Array.from(c.getContext("2d").getImageData(0,0,c.width,c.height).data);
  const expected=(image,settings={},output="3x",aspectCorrection=true)=>{
    const renderer=api.createColodoreRenderer();
    try { renderer.render(image.indexedImage,{settings:toColodore(settings),output,aspectCorrection});return renderer.readback(); }
    finally {renderer.dispose();}
  };
  // A VICE Display frame's canvas holds device pixels at a device pixel ratio above one; others hold the readback.
  function expectFrame(element,wanted,label,device=wanted) {
    const actual=element.readback();
    check(actual.width===wanted.width&&actual.height===wanted.height&&equal(Array.from(actual.rgba),Array.from(wanted.rgba)),label);
    check(element.canvas.width===device.width&&element.canvas.height===device.height&&equal(frameBytes(element.canvas),Array.from(device.rgba)),label+" visible canvas");
    frames.push({label,width:actual.width,height:actual.height,rgba:actual.rgba});
  }
  async function reject(promise,domain,code,label) {
    let error;try{await promise;}catch(value){error=value;}
    check(error instanceof Error&&error.domain===domain&&error.code===code,`${label}: ${error?.domain}/${error?.code}`);
    return error;
  }
  // Most checks compare against the Colodore renderer, so they select it; renderer:null keeps the default (VICE).
  function create(attributes={}) {
    const element=document.createElement("c64-display");elements.push(element);
    for(const [name,value] of Object.entries({renderer:"colodore",...attributes}))if(value!==null)element.setAttribute(name,value);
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
    const second=await import("/JavaScript/src/component.js?second-copy");
    check(second.C64DisplayElement===component.C64DisplayElement,"duplicate module copy reuses registered implementation");
    await preUpgrade.ready;elements.push(preUpgrade);
    expectFrame(preUpgrade,expected(accepted(raw()),{brightness:61}),"pre-registration image/settings properties upgrade");
    const e=create({alt:"Spectrum through Colodore",id:"display-one",class:"artwork"});
    const events=[];for(const type of ["loading","ready","error","render"])e.addEventListener(type,event=>events.push({type,...event.detail}));
    const early=e.ready;e.image=raw();await early;
    check(e.state.status==="ready"&&e.getAttribute("aria-busy")==="false","first readiness and busy state");
    check(events.some(x=>x.type==="loading")&&events.some(x=>x.type==="ready")&&events.some(x=>x.type==="render"&&x.reason==="source"),"source lifecycle events");
    check(events.filter(x=>x.type==="ready"||x.type==="render").every(x=>x.state.output==="3x"),"ready and render events expose the short default output name");
    check(e.canvas.getAttribute("aria-label")==="Spectrum through Colodore"&&e.canvas.getAttribute("role")==="img","accessible canvas alt label");
    check(e.id==="display-one"&&e.className==="artwork"&&e.shadowRoot.querySelector('[part="status"]').hidden,"ordinary host attributes and status parts");
    expectFrame(e,expected(accepted(raw())),"default component/core parity");
    const config={colodoreBrightness:64,colodoreContrast:86,colodoreSaturation:73,colodoreScanLines:false,colodoreHanoverBars:true,colodoreChromaSubsampling:false,colodoreDelayLine:false,colodoreDelayType:"full-chroma",chipRevision:"vicii-first"};
    e.settings=config;e.output="2x";
    expectFrame(e,expected(accepted(raw()),config,"2x"),"full settings property and output parity");
    check(e.getAttribute("colodore-scanlines")==="false"&&e.getAttribute("chip-revision")==="vicii-first"&&e.getAttribute("vice-contrast")==="125","settings reflect documented attributes");
    e.setAttribute("colodore-scanlines","");check(e.colodoreScanLines===true,"bare boolean attribute enables setting");
    e.setAttribute("colodore-scanlines","false");check(e.colodoreScanLines===false,"false boolean attribute disables setting");
    e.removeAttribute("colodore-brightness");check(e.colodoreBrightness===50,"removed numeric attribute restores default");
    e.removeAttribute("colodore-scanlines");check(e.colodoreScanLines===true,"removed boolean attribute restores default");
    e.removeAttribute("colodore-hanover-bars");check(e.colodoreHanoverBars===false,"removing Hanover bars override restores the Colodore default");
    e.removeAttribute("colodore-delay-type");check(e.colodoreDelayType==="u-only-1084","removing delay type override restores the Colodore default");
    const before=e.readback(),validSettings=e.settings,errorCount=events.filter(x=>x.type==="error").length;
    e.setAttribute("colodore-brightness","invalid");
    check(events.filter(x=>x.type==="error").length===errorCount+1&&e.state.error.code==="invalidAttribute","invalid attribute reports structured event");
    expectFrame(e,before,"invalid attribute preserves canvas");check(equal(e.settings,validSettings),"invalid attribute preserves valid configuration");
    check(!e.shadowRoot.querySelector('[part="status"]').hidden,"error fallback is visible");
    e.colodoreBrightness=57;check(e.state.status==="ready","valid correction clears parameter error");
    await reject((async()=>{e.settings={colodoreBrightness:101};})(),"component","invalidSettings","invalid settings property rejects");
    await reject((async()=>{e.settings={brightness:58};})(),"component","invalidSettings","former unprefixed settings names are rejected");
    e.settings=config;
    e.settings={colodoreBrightness:58};
    check(e.colodoreContrast===100&&e.colodoreScanLines===true&&e.colodoreHanoverBars===false&&e.colodoreDelayType==="u-only-1084",
      "settings property replaces omitted settings with defaults");
    e.alt="";check(e.canvas.getAttribute("aria-hidden")==="true"&&!e.canvas.hasAttribute("aria-label"),"empty alt marks output decorative");
    e.alt="Restored label";
    const nativePNG=await api.preparePNG(bytes("canonical-indexed"));
    const srcOnly=create({src:"/fixtures/canonical-indexed.png"});await srcOnly.ready;
    check(equal(srcOnly.settings,api.DEFAULT_COMPONENT_SETTINGS)&&srcOnly.renderer==="colodore"&&srcOnly.output==="3x"&&srcOnly.mode==="display"&&srcOnly.aspectCorrection===true&&srcOnly.playing===true,
      "src-only markup uses all public display defaults");
    expectFrame(srcOnly,expected(nativePNG.accept()),"src-only markup renders with default parameters");
    const outputEvents=[];srcOnly.addEventListener("render",event=>outputEvents.push(event.detail));
    srcOnly.output="2x";
    check(srcOnly.output==="2x"&&srcOnly.getAttribute("output")==="2x"&&srcOnly.state.display.output==="2x"&&outputEvents.at(-1).state.output==="2x","2x property reflects into markup, state, and render events");
    expectFrame(srcOnly,expected(nativePNG.accept(),{},"2x"),"2x property retains corrected rendering");
    srcOnly.setAttribute("output","3x");
    check(srcOnly.output==="3x"&&srcOnly.state.display.output==="3x"&&outputEvents.at(-1).state.output==="3x","3x markup updates property, state, and render events");
    expectFrame(srcOnly,expected(nativePNG.accept()),"3x attribute retains corrected rendering");
    srcOnly.output="2x";srcOnly.removeAttribute("output");
    check(srcOnly.output==="3x"&&srcOnly.state.display.output==="3x","removing output restores the 3x default");
    expectFrame(srcOnly,expected(nativePNG.accept()),"removed output restores default rendering");
    const pixelView=create({mode:"pixels"});pixelView.image=raw();await pixelView.ready;
    const canonicalPixels=accepted(raw()).canonicalPreview();
    check(pixelView.output==="3x"&&pixelView.state.display.output==="3x","Pixels markup uses the shared 3x default");
    expectFrame(pixelView,pixelPreview(canonicalPixels,3),"Pixels default readback and canvas are exact corrected 3x");
    pixelView.output="2x";
    expectFrame(pixelView,pixelPreview(canonicalPixels,2),"Pixels output property selects exact corrected 2x");
    pixelView.setAttribute("output","3x");
    expectFrame(pixelView,pixelPreview(canonicalPixels,3),"Pixels output attribute selects exact corrected 3x");
    pixelView.output="2x";pixelView.removeAttribute("output");
    expectFrame(pixelView,pixelPreview(canonicalPixels,3),"Pixels removed output restores 3x");
    pixelView.output="2x";
    for(const settings of [{colodoreBrightness:67},{colodoreContrast:73},{colodoreSaturation:25},{chipRevision:"vicii-first"}]){
      pixelView.settings=settings;
      expectFrame(pixelView,pixelExpected(canonicalPixels,2,pixelView.settings),`Pixels palette control ${Object.keys(settings)[0]} matches original generator`);
      check(!equal(Array.from(pixelView.readback().rgba),Array.from(pixelPreview(canonicalPixels,2).rgba)),"palette control changes visible Pixels colors");
    }
    pixelView.settings={colodoreBrightness:64,colodoreContrast:87,colodoreSaturation:32,colodoreHanoverBars:true,chipRevision:"vicii-first"};
    expectFrame(pixelView,pixelExpected(canonicalPixels,2,pixelView.settings),"Pixels uses adjusted palette colors at corrected 2x");
    check(equal(paletteRows(pixelView.displayPalette),paletteOracle.rgbPalette(api.normalizeSettings(toColodore(pixelView.settings)))),
      "Colodore displayPalette exposes all calibrated colors in index order");
    const adjustedPixels=pixelView.readback();
    pixelView.colodoreScanLines=false;pixelView.colodoreChromaSubsampling=false;pixelView.colodoreDelayLine=false;pixelView.colodoreHanoverBars=false;pixelView.colodoreDelayType="u-only-1084";
    expectFrame(pixelView,adjustedPixels,"Pixels ignores spatial CRT controls while keeping palette adjustments");
    const pixelPNG=(await api.decodePNG(await pixelView.exportRenderedPNG())).image;
    check(pixelPNG.width===13&&pixelPNG.height===9&&equal(Array.from(pixelPNG.rgba),Array.from(pixelView.readback().rgba)),"Pixels rendered PNG has the selected scale and exact pixels");
    const indexedPixels=(await api.decodePNG(await pixelView.exportIndexedPNG())).image;
    check(indexedPixels.width===7&&indexedPixels.height===5&&equal(Array.from(indexedPixels.rgba),Array.from(canonicalPixels.rgba)),"Pixels indexed PNG retains source dimensions and canonical colors");
    pixelView.remove();document.body.append(pixelView);await pixelView.ready;
    expectFrame(pixelView,pixelExpected(canonicalPixels,2,pixelView.settings),"Pixels reconnect retains scale and palette adjustments");
    pixelView.mode="display";
    expectFrame(pixelView,expected(accepted(raw()),pixelView.settings,"2x"),"Display restores corrected 2x geometry and picture controls");
    pixelView.mode="pixels";
    expectFrame(pixelView,pixelExpected(canonicalPixels,2,pixelView.settings),"Pixels restores corrected 2x geometry with retained palette adjustments");
    pixelView.settings={};expectFrame(pixelView,pixelPreview(canonicalPixels,2),"Pixels reset restores canonical palette without changing scale");
    const aspectEvents=[],aspectDecodeStart=decodes;
    pixelView.addEventListener("render",event=>aspectEvents.push(event.detail));
    pixelView.settings={colodoreBrightness:64,colodoreContrast:87,colodoreSaturation:32};
    for(const aspectCorrection of [false,true]) for(const [output,scale] of [["2x",2],["3x",3],["signal-rgb",1]]) {
      pixelView.output=output;pixelView.aspectCorrection=aspectCorrection;
      check(pixelView.getAttribute("aspect-correction")===String(aspectCorrection)&&pixelView.state.display.aspectCorrection===aspectCorrection,"aspect property reflects into markup and state");
      expectFrame(pixelView,pixelExpected(canonicalPixels,scale,pixelView.settings,aspectCorrection),`Pixels property aspect=${aspectCorrection} ${output}`);
      const size=[pixelView.canvas.width,pixelView.canvas.height],paletteSettings=pixelView.settings;
      pixelView.mode="display";
      expectFrame(pixelView,expected(accepted(raw()),paletteSettings,output,aspectCorrection),`Display property aspect=${aspectCorrection} ${output}`);
      check(equal(size,[pixelView.canvas.width,pixelView.canvas.height])&&equal(pixelView.settings,paletteSettings),"switching modes preserves dimensions and palette controls");
      pixelView.mode="pixels";
    }
    check(aspectEvents.some(event=>event.reason==="aspectCorrection"&&event.state.aspectCorrection===false),"aspect changes emit render events with the current setting");
    pixelView.output="2x";pixelView.setAttribute("aspect-correction","false");
    expectFrame(pixelView,pixelExpected(canonicalPixels,2,pixelView.settings,false),"false aspect attribute selects square geometry");
    pixelView.remove();document.body.append(pixelView);await pixelView.ready;
    expectFrame(pixelView,pixelExpected(canonicalPixels,2,pixelView.settings,false),"reconnection retains square geometry and palette settings");
    pixelView.setAttribute("aspect-correction","");check(pixelView.aspectCorrection===true,"bare aspect attribute enables correction");
    pixelView.aspectCorrection=false;pixelView.removeAttribute("aspect-correction");
    expectFrame(pixelView,pixelExpected(canonicalPixels,2,pixelView.settings),"removed aspect attribute restores corrected geometry");
    const validAspect=pixelView.readback();
    await reject((async()=>{pixelView.aspectCorrection="false";})(),"component","invalidAttribute","aspect property requires a typed Boolean");
    expectFrame(pixelView,validAspect,"invalid aspect property preserves output");
    pixelView.setAttribute("aspect-correction","invalid");
    check(pixelView.aspectCorrection===true&&pixelView.state.error.code==="invalidAttribute","invalid aspect markup retains valid configuration");
    expectFrame(pixelView,validAspect,"invalid aspect attribute preserves output");
    pixelView.aspectCorrection=false;pixelView.aspectCorrection=null;
    check(pixelView.aspectCorrection===true&&!pixelView.hasAttribute("aspect-correction"),"null aspect property restores the default");
    check(decodes===aspectDecodeStart,"aspect and mode changes reuse prepared image data");
    const sourceDecodeStart=decodes;e.image=new File([bytes("canonical-indexed")],"c64.png");await e.ready;
    check(decodes===sourceDecodeStart+1,"File source decodes once");
    e.colodoreBrightness=62;e.output="signal-rgb";e.chipRevision="vicii-first";
    check(decodes===sourceDecodeStart+1,"attribute updates do not decode source again");
    expectFrame(e,expected(nativePNG.accept(),e.settings,e.output),"PNG component/convenience/core parity");
    const convenience=await api.renderColodore(bytes("canonical-indexed"),{settings:toColodore(e.settings),output:e.output});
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
    const url=create({src:"/fixtures/canonical-indexed.png","colodore-brightness":"60",output:"signal-rgb"});await url.ready;
    expectFrame(url,expected(nativePNG.accept(),{brightness:60},"signal-rgb"),"relative src URL pipeline");
    const urlFrame=url.readback();url.src="/fixtures/missing.png";
    const http=await reject(url.ready,"component","httpError","HTTP failure readiness");
    check(http.details.status===404&&url.state.status==="error","HTTP error status and fallback");expectFrame(url,urlFrame,"HTTP failure keeps previous picture");
    url.src="/fixtures/not-a-png.png";await reject(url.ready,"pngMetadata","invalidSignature","PNG header failure readiness");expectFrame(url,urlFrame,"decode failure keeps previous picture");
    url.src="/fixtures/seventeen-colors.png";await reject(url.ready,"preparation","tooManyColors","excess palette failure readiness");expectFrame(url,urlFrame,"mapping failure keeps previous picture");
    url.src=corsOrigin+"/fixtures/canonical-indexed.png";await reject(url.ready,"component","sourceLoadFailed","normal cross-origin CORS failure");
    url.src="/fixtures/slow.png?latest-parameters";const slowReady=url.ready;check(url.getAttribute("aria-busy")==="true","URL loading exposes busy state");
    url.settings={colodoreBrightness:67,colodoreScanLines:false};url.output="2x";await slowReady;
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
    const owned=document.createElement("c64-display");owned.setAttribute("renderer","colodore");elements.push(owned);const ownedBytes=bytes("canonical-indexed");owned.image=ownedBytes;ownedBytes.fill(0);
    const getterBytes=owned.image;getterBytes.fill(0);document.body.append(owned);await owned.ready;
    expectFrame(owned,expected(nativePNG.accept()),"disconnected assignment snapshots source and getter bytes");
    const phaseRaw=shift=>({width:8,height:4,rgba:Uint8Array.from(Array.from({length:32},(_,i)=>{
      const c=api.CANONICAL_PALETTE[Math.floor(((i%8)+shift)/2)+Math.floor(i/8)*3];return[c.r,c.g,c.b,255];
    }).flat())});
    for (const shift of [0,1]) phaseSourceURLs.push(makeURL(await api.encodeIndexedPNG(accepted(phaseRaw(shift)))));
    const [pngA,pngB]=await Promise.all(phaseSourceURLs.map(async url=>api.preparePNG(await (await fetch(url)).blob())));
    const declarativePair=api.prepareRelatedPhases({phaseA:pngA,phaseB:pngB,evenColumnPhase:"phaseA"}).accept();
    const declarative=create({"src-a":phaseSourceURLs[0],"src-b":phaseSourceURLs[1],playing:"false",output:"signal-rgb"});
    await declarative.ready;
    check(declarative.srcA===phaseSourceURLs[0]&&declarative.srcB===phaseSourceURLs[1]&&declarative.evenColumnPhase==="auto","phase URL properties reflect declarative attributes");
    expectFrame(declarative,expected(declarativePair.phaseA,{},"signal-rgb"),"declarative pair automatic alignment and phase A");
    declarative.mode="pixels";const declarativeIntent=declarativePair.intent.canonicalPreview();
    expectFrame(declarative,pixelExpected(declarativeIntent,1),"declarative pair reconstructs detected intent");
    for(const [output,scale] of [["2x",2],["3x",3]]){
      declarative.output=output;expectFrame(declarative,pixelPreview(declarativeIntent,scale),`declarative reconstructed intent ${output}`);
      check(!declarative.state.display.animating&&declarative.state.display.output===output,"scaled reconstructed component stays static with selected output");
      for(const aspectCorrection of [false,true]) {
        declarative.aspectCorrection=aspectCorrection;
        expectFrame(declarative,pixelExpected(declarativeIntent,scale,{},aspectCorrection),`laced intent aspect=${aspectCorrection} ${output}`);
        const size=[declarative.canvas.width,declarative.canvas.height];
        declarative.mode="display";
        expectFrame(declarative,expected(declarativePair.phaseA,{},output,aspectCorrection),`laced phase aspect=${aspectCorrection} ${output}`);
        check(equal(size,[declarative.canvas.width,declarative.canvas.height]),"laced mode switch preserves the selected aspect geometry");
        declarative.mode="pixels";
      }
    }
    declarative.output="signal-rgb";
    const pairDecodeCount=decodes;declarative.colodoreBrightness=63;declarative.mode="display";
    check(decodes===pairDecodeCount,"pair settings do not decode either phase again");
    declarative.remove();document.body.append(declarative);await declarative.ready;
    check(decodes===pairDecodeCount,"pair reconnect reuses both prepared phases");
    expectFrame(declarative,expected(declarativePair.phaseA,{brightness:63},"signal-rgb"),"declarative pair reconnect parity");
    declarative.evenColumnPhase="phaseB";await declarative.ready;declarative.mode="pixels";
    const reversedPair=api.prepareRelatedPhases({phaseA:pngA,phaseB:pngB,evenColumnPhase:"phaseB"}).accept();
    expectFrame(declarative,pixelExpected(reversedPair.intent.canonicalPreview(),1,declarative.settings),"explicit phase role replaces automatic alignment and retains palette controls");
    await reject((async()=>{declarative.evenColumnPhase="invalid";})(),"component","invalidAttribute","invalid role property rejects");
    check(declarative.evenColumnPhase==="phaseB","invalid role preserves last valid role");
    declarative.evenColumnPhase=null;await declarative.ready;declarative.mode="display";
    const heldPair=declarative.readback();declarative.srcB=null;
    await reject(declarative.ready,"component","incompletePhasePair","missing phase URL rejects");
    expectFrame(declarative,heldPair,"incomplete pair preserves previous output");
    declarative.srcB=phaseSourceURLs[0];
    await reject(declarative.ready,"component","inconclusivePhaseAlignment","identical phases require explicit alignment");
    declarative.evenColumnPhase="phaseA";await declarative.ready;
    check(declarative.state.display.sourceKind==="related","explicit alignment permits inconclusive source pair");
    declarative.srcB="/fixtures/missing.png";
    await reject(declarative.ready,"component","httpError","phase HTTP failure rejects whole pair");
    declarative.src="/fixtures/canonical-indexed.png";await declarative.ready;
    check(!declarative.hasAttribute("src-a")&&!declarative.hasAttribute("src-b")&&declarative.state.display.sourceKind==="still","src replaces pair URL attributes");
    declarative.srcA="/fixtures/slow.png?pair-supersede";declarative.srcB="/fixtures/slow.png?pair-supersede-b";
    const pendingPair=declarative.ready;declarative.image=raw();
    await reject(pendingPair,"component","superseded","image supersedes both pending phase loads");await declarative.ready;
    check(!["src","src-a","src-b"].some(name=>declarative.hasAttribute(name)),"image clears all URL attributes");
    expectFrame(declarative,expected(accepted(raw()),{brightness:63},"signal-rgb"),"superseded pair cannot publish over image");
    const heldDecode=create({playing:"false","even-column-phase":"phaseA"});heldDecode.image=raw();await heldDecode.ready;
    let pairStarted,heldDecodes=0;const bothDecoding=new Promise(resolve=>pairStarted=resolve);
    Image.prototype.decode=function(){if(++heldDecodes===2)pairStarted();return new Promise(()=>{});};
    heldDecode.srcA=phaseSourceURLs[0];heldDecode.srcB=phaseSourceURLs[1];const pairLoading=heldDecode.ready;
    await bothDecoding;heldDecode.remove();
    await reject(pairLoading,"component","disconnected","disconnect rejects pending declarative pair");
    await new Promise(resolve=>setTimeout(resolve,0));
    check(activeURLs.size===0,"disconnect releases both phase decoder URLs");
    Image.prototype.decode=function(){decodes++;return originalDecode.call(this);};
    document.body.append(heldDecode);await heldDecode.ready;
    check(heldDecode.state.display.sourceKind==="related","disconnected phase pair can reconnect and load");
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
      const relativePair=create({"src-a":"../../fixtures/canonical-indexed.png","src-b":"../../fixtures/canonical-indexed.png",
        "even-column-phase":"phaseA",playing:"false",output:"signal-rgb"});await relativePair.ready;
      iframe.contentDocument.body.append(iframe.contentDocument.adoptNode(relativePair));await relativePair.ready;
      expectFrame(relativePair,expected(alternate,{},"signal-rgb"),"adopted phase URLs resolve against new document base");relativePair.remove();
      document.body.append(document.adoptNode(adopted));await adopted.ready;
      check(adopted.canvas instanceof HTMLCanvasElement,"readoption restores parent realm");
    } finally {iframe.remove();}
    // VICE: the component's frames must equal the Swift renderer's pinned outputs, through URL loading and import.
    const resources="/Tests/C64DisplayKitTests/Resources/";
    const vectors=await (await fetch(resources+"VICE/renderer-vectors.json")).json();
    const vector=(image,output,model="8565",scale)=>vectors.outputs.find(v=>v.image===image&&v.output===output&&v.settings.model===model&&v.deviceScale===scale);
    const sha=async rgba=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",rgba))).map(value=>value.toString(16).padStart(2,"0")).join("");
    // VICE draws Display frames at the window's device pixel ratio, rounded, and reports them at one pixel per CSS pixel.
    const deviceScale=devicePixelRatio>1?Math.round(devicePixelRatio):1;
    const viceDevice=(element,image,scale=deviceScale)=>{
      const {settings,viceSettings}=api.controllerSettings(element.settings);
      return api.renderVICE(image,{settings:viceSettings,chipRevision:settings.chipRevision,output:element.output,aspectCorrection:element.aspectCorrection,deviceScale:scale});
    };
    async function expectVector(element,wanted,label,image){
      const actual=element.readback();
      check(actual.width===wanted.width&&actual.height===wanted.height&&await sha(actual.rgba)===wanted.sha256,label);
      const device=deviceScale===1?actual:viceDevice(element,image);
      check(element.canvas.width===wanted.width*deviceScale&&element.canvas.height===wanted.height*deviceScale&&equal(frameBytes(element.canvas),Array.from(device.rgba)),label+" visible canvas");
      const box=element.canvas.getBoundingClientRect();
      check(Math.abs(box.width-wanted.width)<0.01&&Math.abs(box.height-wanted.height)<0.01,label+" keeps its CSS size");
      const pinned=vector(wanted.image,wanted.output,wanted.settings.model,deviceScale);
      if(pinned&&JSON.stringify(pinned.settings)===JSON.stringify(wanted.settings)){
        check(await sha(device.rgba)===pinned.sha256,label+` at device scale ${deviceScale} equals the Swift renderer`);
      }
      frames.push({label,width:actual.width,height:actual.height,rgba:actual.rgba});
    }
    const strikeforceURL=resources+"VICE/TestImages/strikeforce.png";
    const strikeforce=(await api.preparePNG(await (await fetch(strikeforceURL)).blob())).accept();
    const vice=create({src:strikeforceURL,renderer:null});await vice.ready;
    check(vice.renderer==="vice"&&vice.state.display.renderer==="vice"&&vice.viceContrast===125&&vice.viceOddLineOffset===-12.5,"markup without a renderer uses VICE with its factory defaults");
    const markupOptions={settings:api.DEFAULT_VICE_SETTINGS,chipRevision:"vicii-normal",output:"3x",aspectCorrection:true};
    expectFrame(vice,api.renderVICE(strikeforce.indexedImage,markupOptions),"VICE markup renders the 125% factory defaults",
      api.renderVICE(strikeforce.indexedImage,{...markupOptions,deviceScale}));
    vice.viceContrast=125;vice.viceSaturation=125;
    await expectVector(vice,vector("strikeforce","presentation3x"),"VICE 3x equals the Swift renderer's window at 3x",strikeforce.indexedImage);
    vice.output="2x";await expectVector(vice,vector("strikeforce","presentation2x"),"VICE 2x equals VICE's window at double size",strikeforce.indexedImage);
    vice.aspectCorrection=false;await expectVector(vice,vector("strikeforce","square2x"),"VICE 2x without aspect correction is the double-size frame",strikeforce.indexedImage);
    vice.output="3x";await expectVector(vice,vector("strikeforce","square3x"),"VICE 3x without aspect correction",strikeforce.indexedImage);
    vice.aspectCorrection=true;
    const pocAttributes={"chip-revision":"vicii-first","vice-brightness":"100.6","vice-contrast":"103.2","vice-saturation":"101.1",
      "vice-tint":"-2.3","vice-gamma":"1","vice-blur":"50","vice-scanline-shade":"75","vice-odd-line-offset":"-12.5","vice-u-only-delay-line":""};
    for(const [name,value] of Object.entries(pocAttributes))vice.setAttribute(name,value);
    await expectVector(vice,vector("strikeforce","presentation3x","6569R1"),"VICE settings attributes in dialog units reach the 6569R1 renderer exactly",strikeforce.indexedImage);
    check(equal(vice.state.display.settings,vice.settings)&&!Object.hasOwn(vice.state.display,"viceSettings")&&vice.state.display.settings.viceTint===-2.3,
      "display state reports settings with the public names");
    const viceExport = await vice.exportIndexedPNG();
    const viceExportMetadata = api.readPNGMetadata(new Uint8Array(await viceExport.arrayBuffer()));
    check(equal(viceExportMetadata.palette, api.CANONICAL_PALETTE),
      "VICE indexed export uses the frozen factory palette despite custom picture settings");
    const viceFrame=vice.readback(),renders=[];vice.addEventListener("render",event=>renders.push(event.detail.reason));
    vice.colodoreBrightness=70;vice.colodoreHanoverBars=true;
    check(renders.length===0&&equal(Array.from(vice.readback().rgba),Array.from(viceFrame.rgba)),"Colodore settings do not redraw while VICE is selected");
    vice.renderer="colodore";check(renders.at(-1)==="renderer","switching renderer reports a renderer render");
    expectFrame(vice,expected(strikeforce,vice.settings,"3x"),"switching to Colodore applies its retained settings");
    vice.renderer="vice";await expectVector(vice,vector("strikeforce","presentation3x","6569R1"),"switching back to VICE restores its retained settings",strikeforce.indexedImage);
    const errors=[];vice.addEventListener("error",event=>errors.push(event.detail.error));
    const thrown=assign=>{try{assign();}catch(error){return error;}return null;};
    check(thrown(()=>{vice.output="signal-rgb";})?.code==="unsupportedOutput"&&errors.at(-1)?.code==="unsupportedOutput"&&vice.output==="3x"&&vice.state.display.output==="3x","VICE rejects signal-rgb and keeps its output");
    vice.renderer="colodore";vice.output="signal-rgb";
    check(thrown(()=>{vice.renderer="vice";})?.code==="unsupportedOutput"&&errors.at(-1)?.code==="unsupportedOutput"&&vice.renderer==="colodore"&&vice.state.display.renderer==="colodore","selecting VICE with signal-rgb output is rejected");
    vice.output="3x";vice.renderer="vice";vice.mode="pixels";
    const viceSettings=api.controllerSettings(vice.settings);
    const size=api.viceOutputDimensions("3x",strikeforce.indexedImage,true);
    const palette=api.createVICEPalette(api.viceResourceSettings(viceSettings.viceSettings,viceSettings.settings.chipRevision));
    check(palette.map(rgb=>Array.from(rgb,v=>v.toString(16).padStart(2,"0")).join("")).join()===vectors.palettes.find(p=>p.settings.model==="6569R1"&&p.settings.tint===908).colors.join(),
      "VICE Pixels palette equals the Swift palette");
    expectFrame(vice,api.renderPixels(strikeforce.indexedImage,{palette,...size}),"VICE Pixels uses VICE's palette at VICE's window size");
    vice.mode="display";await expectVector(vice,vector("strikeforce","presentation3x","6569R1"),"Pixels to Display keeps VICE's geometry and settings",strikeforce.indexedImage);
    check(equal(paletteRows(vice.displayPalette),paletteRows(palette)),"VICE displayPalette is the calibrated Pixels palette in CRT mode");
    const snapshot=vice.displayPalette;
    snapshot[0][0]^=255;
    check(equal(paletteRows(vice.displayPalette),paletteRows(palette)),"displayPalette snapshots do not change subsequent results");
    const smallURL=resources+"Goldens/strikeforce-canonical-display-input-320x200.png";
    const smallImage=(await api.preparePNG(await (await fetch(smallURL)).blob())).accept().indexedImage;
    const small=create({src:smallURL,renderer:"vice","vice-contrast":"125","vice-saturation":"125","vice-gamma":"2.2"});await small.ready;
    small.removeAttribute("vice-gamma");await expectVector(small,vector("strikeforce-320x200","presentation3x"),"320x200 starts on the display window's raster line, 900x600 at 3x",smallImage);
    small.output="2x";await expectVector(small,vector("strikeforce-320x200","presentation2x"),"320x200 at 2x is VICE's 600x400 window",smallImage);
    // A change of device pixel ratio redraws the canvas at the new device scale and keeps the readback.
    {
      const other=deviceScale===1?2:1,before=small.readback(),reasons=[],queries=[],matchMedia=window.matchMedia;
      const ratio=Object.getOwnPropertyDescriptor(window,"devicePixelRatio");
      window.matchMedia=function(query){const list=matchMedia.call(window,query);queries.push(list);return list;};
      small.remove();document.body.append(small);await small.ready;
      window.matchMedia=matchMedia;
      small.addEventListener("render",event=>reasons.push(event.detail.reason));
      Object.defineProperty(window,"devicePixelRatio",{configurable:true,get:()=>other});
      try {queries.at(-1).dispatchEvent(new Event("change"));}
      finally {if(ratio)Object.defineProperty(window,"devicePixelRatio",ratio);else delete window.devicePixelRatio;}
      check(queries.length>0&&reasons.at(-1)==="devicePixelRatio","a device pixel ratio change reports a devicePixelRatio render");
      check(equal(frameBytes(small.canvas),Array.from(viceDevice(small,smallImage,other).rgba))&&small.canvas.width===600*other,
        `a device pixel ratio change redraws VICE at device scale ${other}`);
      check(equal(Array.from(small.readback().rgba),Array.from(before.rgba)),"a device pixel ratio change keeps the readback");
      const box=small.canvas.getBoundingClientRect();
      check(Math.abs(box.width-600)<0.01&&Math.abs(box.height-400)<0.01,"a device pixel ratio change keeps the CSS size");
    }
    const vicePair=create({"src-a":phaseSourceURLs[0],"src-b":phaseSourceURLs[1],"even-column-phase":"phaseA",playing:"false",renderer:"vice",output:"2x"});
    await vicePair.ready;
    const viceDefaults=api.normalizeVICESettings();
    const viceOptions={settings:viceDefaults,chipRevision:"vicii-normal",output:"2x",aspectCorrection:true};
    expectFrame(vicePair,api.renderVICE(declarativePair.phaseA.indexedImage,viceOptions),"VICE laced pair shows phase A",
      api.renderVICE(declarativePair.phaseA.indexedImage,{...viceOptions,deviceScale}));
    const phaseB=new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(Error("VICE laced playback did not advance")),2000);
      vicePair.addEventListener("render",event=>{if(event.detail.reason==="phase"){clearTimeout(timer);resolve(event.detail.state.phase);}},{once:false});
    });
    vicePair.playing=true;
    if(await phaseB==="phaseB"){vicePair.playing=false;}
    if(vicePair.state.display.phase!=="phaseB")throw Error("VICE playback did not stop on phase B");
    expectFrame(vicePair,api.renderVICE(declarativePair.phaseB.indexedImage,viceOptions),"VICE laced playback shows phase B",
      api.renderVICE(declarativePair.phaseB.indexedImage,{...viceOptions,deviceScale}));
    vicePair.mode="pixels";
    expectFrame(vicePair,api.renderPixels(declarativePair.intent.indexedImage,{
      palette:api.createVICEPalette(api.viceResourceSettings(viceDefaults,"vicii-normal")),
      ...api.viceOutputDimensions("2x",declarativePair.intent.indexedImage,true),
      transparentPixels:declarativePair.intent.transparentPixelMask}),"VICE reconstructs laced intent with VICE's palette at VICE's window size");
    const independent=create();independent.image=raw();await independent.ready;e.settings={colodoreBrightness:10};
    expectFrame(independent,expected(accepted(raw())),"independent elements retain separate settings");
    independent.src=null;await reject(independent.ready,"component","noSource","clearing image selection readiness");
    check(independent.canvas.width===0&&!independent.state.display.hasImage,"clearing source releases prior image and output");
    check(activeURLs.size===0,"all completed sources release temporary decoder URLs");
  } finally {
    for(const element of elements)element.remove();
    paletteOracle.dispose();
    for(const url of phaseSourceURLs)revokeURL(url);
    Image.prototype.decode=originalDecode;URL.createObjectURL=makeURL;URL.revokeObjectURL=revokeURL;
  }
  return {checks,comparisons:await Promise.all(frames.map(async({rgba,...facts})=>({...facts,
    sha256:Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",rgba))).map(value=>value.toString(16).padStart(2,"0")).join("")})))};
}
