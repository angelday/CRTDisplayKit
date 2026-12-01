import {pixelPreview} from "./comparison-support.js";
import {createOriginalOracle} from "./original-oracle.js";
import {settingProfiles} from "./comparison-cases.js";
import {createRGBPalette} from "/JavaScript/src/internal/colodore-canvas-core.js";

export async function runControllerChecks(api, fixtures) {
  const paletteOracle=await createOriginalOracle({willReadFrequently:false});
  const checks=[],frames=[],displays=[];
  const require=(value,label)=>{if(!value)throw Error(label);checks.push(label);};
  const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  const pixels=c=>({width:c.width,height:c.height,rgba:Array.from(c.getContext("2d").getImageData(0,0,c.width,c.height).data)});
  const held=d=>{const f=d.readback();return {...f,rgba:Array.from(f.rgba)};};
  const display=options=>{const d=api.createDisplayController(options);displays.push(d);return d;};
  const expected=(accepted,options={})=>{const r=api.createColodoreRenderer();try{r.render(accepted.indexedImage,options);const f=r.readback();return {...f,rgba:Array.from(f.rgba)};}finally{r.dispose();}};
  const pixelExpected=(preview,scale=3,settings={},aspectCorrection=true)=>{const f=pixelPreview(preview,scale,paletteOracle.rgbPalette(api.normalizeSettings(settings)),aspectCorrection);return {...f,rgba:Array.from(f.rgba)};};
  const frame=(d,e,label)=>{const actual=held(d);require(equal(actual,e),label+" dimensions="+[actual.width,actual.height]+" expected="+[e.width,e.height]+" firstMismatch="+actual.rgba.findIndex((v,i)=>v!==e.rgba[i])+" maxDiff="+actual.rgba.reduce((max,v,i)=>Math.max(max,Math.abs(v-e.rgba[i])),0));require(equal(pixels(d.canvas),e),label+" canvas");frames.push({label,...actual});};
  const reject=async(operation,domain,code,label)=>{let e;try{await operation();}catch(error){e=error;}require(e instanceof api.C64ImportError&&e.domain===domain&&e.code===code,`${label}: ${e?.domain}/${e?.code}`);};
  const prep=raw=>api.prepareImageImport(raw);
  const raster=(width,height,offset=0)=>({width,height,rgba:Uint8Array.from(Array.from({length:width*height},(_,i)=>{const c=api.CANONICAL_PALETTE[(i*7+offset)%16];return [c.r,c.g,c.b,255];}).flat())});
  const raw=raster(7,5),accepted=prep(raw).accept();
  const reused=api.createColodoreRenderer(),fresh=api.createColodoreRenderer();let historyDiagnostic;
  try {
    for (const {name, settings} of settingProfiles()) {
      const actual = createRGBPalette(settings).map(rgb => Array.from(rgb));
      const expected = paletteOracle.rgbPalette(api.normalizeSettings(settings));
      require(equal(actual, expected), `16 palette colors match original generator: ${name}`);
    }
    const first={brightness:55,saturation:72},second={...first,brightness:63};
    reused.render(accepted.indexedImage,{settings:first,output:"2x"});
    reused.render(accepted.indexedImage,{settings:second,output:"2x"});
    for(const output of ["signal-rgb","3x","2x"])reused.render(accepted.indexedImage,{settings:second,output});
    const final={...second,chipRevision:"vicii-first",hanoverBars:true,delayType:"u-only-1084"};
    reused.render(accepted.indexedImage,{settings:final,output:"2x"});fresh.render(accepted.indexedImage,{settings:final,output:"2x"});
    const a=reused.readback(),b=fresh.readback();historyDiagnostic={reusedVersusFreshMaxDifference:Math.max(...a.rgba.map((v,i)=>Math.abs(v-b.rgba[i])))};
  } finally {reused.dispose();fresh.dispose();}
  const raf=window.requestAnimationFrame,caf=window.cancelAnimationFrame,now=performance.now.bind(performance);
  const ownNow=Object.getOwnPropertyDescriptor(performance,"now"),scheduled=new Map();let time=0,id=0;
  window.requestAnimationFrame=callback=>{scheduled.set(++id,callback);return id;};window.cancelAnimationFrame=key=>scheduled.delete(key);
  Object.defineProperty(performance,"now",{configurable:true,value:()=>time});
  const advance=ms=>{time+=ms;const batch=[...scheduled.values()];scheduled.clear();for(const callback of batch)callback(time);};
  const eventCounts={render:0,phase:0,error:0,statechange:0};
  try {
    const target=document.createElement("canvas");target.width=4;target.height=3;target.id="controller-owned";target.style.width="12px";document.body.append(target);
    const ctx=target.getContext("2d");ctx.fillStyle="rgb(30,60,90)";ctx.fillRect(0,0,4,3);ctx.translate(1,2);ctx.globalAlpha=.4;
    const initial=pixels(target),transform=ctx.getTransform().toString();
    const d=display({canvas:target,settings:{brightness:55},output:"2x"});
    for(const type of Object.keys(eventCounts))d.addEventListener(type,event=>{eventCounts[type]++;if(type==="render"&&event.detail.reason==="phase")eventCounts.phase++;require(Object.isFrozen(event.detail.state),"event state snapshot frozen");});
    require(equal(pixels(target),initial)&&ctx.getTransform().toString()===transform&&ctx.globalAlpha===.4,"construction preserves supplied canvas");
    require(!d.state.hasImage&&!d.state.loading&&!d.state.animating,"initial controller state");
    await reject(()=>d.readback(),"controller","noImage","readback before source");
    d.updateSettings({saturation:72});require(d.state.settings.brightness===55&&d.state.settings.saturation===72,"pre-source settings patch retained");
    await d.setImage(raw);frame(d,expected(accepted,{settings:d.state.settings,output:d.state.output}),"first source uses current settings/output");
    require(d.canvas===target&&target.id==="controller-owned"&&target.style.width==="12px"&&target.isConnected,"canvas identity/CSS/placement preserved");
    let renders=eventCounts.render;advance(100);require(eventCounts.render===renders&&scheduled.size===0,"still image has no playback loop");
    d.updateSettings({brightness:63});require(d.state.settings.saturation===72&&d.state.settings.brightness===63,"settings patch retains other fields");
    frame(d,expected(accepted,{settings:d.state.settings,output:d.state.output}),"patched settings parity");
    d.updateSettings({});require(eventCounts.render===renders+1,"empty settings patch does not rerender");
    for(const output of ["signal-rgb","3x","2x"]){d.setOutput(output);frame(d,expected(accepted,{settings:d.state.settings,output}),`output ${output}`);}
    for(const chipRevision of ["vicii-first","vicii-normal"]){d.updateSettings({chipRevision,hanoverBars:true,delayType:"u-only-1084"});frame(d,expected(accepted,{settings:d.state.settings,output:d.state.output}),`revision ${chipRevision}`);}
    d.resetSettings();frame(d,expected(accepted,{output:d.state.output}),"explicit reset restores defaults");
    const snapshot=d.readback(),snapshotBytes=Array.from(snapshot.rgba);snapshot.rgba.fill(0);require(!equal(Array.from(d.readback().rgba),Array.from(snapshot.rgba)),"readback owns bytes");
    ctx.fillStyle="red";ctx.fillRect(0,0,target.width,target.height);require(equal(Array.from(d.readback().rgba),snapshotBytes),"output edits do not alter readback");
    d.updateSettings({contrast:88});const exported=d.exportRenderedPNG(),indexed=d.exportIndexedPNG(),exportFrame=held(d),exportPreview=accepted.canonicalPreview();
    const nextRaw=raster(8,3,2);await d.setImage(nextRaw);
    const decoded=(await api.decodePNG(await exported)).image;require(equal(Array.from(decoded.rgba),exportFrame.rgba),"rendered export snapshot survives replacement");
    const back=(await api.decodePNG(await indexed)).image;require(equal(Array.from(back.rgba),Array.from(exportPreview.rgba)),"indexed export snapshot survives replacement");
    require(d.state.settings.contrast===88&&d.state.output==="2x","image replacement retains display parameters");
    frame(d,expected(prep(nextRaw).accept(),{settings:d.state.settings,output:d.state.output}),"replacement parity");
    const before=held(d),stateBefore=d.state;
    for(const [operation,code] of [[()=>d.updateSettings({brightness:101}),"invalidSettings"],[()=>d.setOutput("bad"),"invalidOutput"],[()=>d.setMode("bad"),"invalidMode"],[()=>d.setAspectCorrection("false"),"invalidAspectCorrection"],[()=>d.setPhaseDuration(0),"invalidPhaseDuration"]]){
      await reject(operation,"controller",code,`invalid update ${code}`);require(equal(held(d),before)&&equal(d.state,stateBefore),`invalid update preserves state/frame ${code}`);
    }
    await reject(()=>d.setImage({width:1,height:1,rgba:Uint8Array.of(1,1,1,128)}),"preparation","partiallyTransparentPixel","partial alpha source");require(equal(held(d),before)&&!d.state.loading,"failed source preserves frame and clears loading");
    await reject(()=>d.setImage(Uint8Array.of(1,2,3)),"pngMetadata","invalidSignature","malformed PNG source");require(equal(held(d),before),"PNG failure preserves frame");
    const huge=prep({width:6000,height:1,rgba:new Uint8Array(6000*4).fill(255)}).accept();
    d.setOutput("3x");const priorHuge=held(d);await reject(()=>d.setImage(huge),"controller","renderFailed","oversized source output");require(equal(held(d),priorHuge),"oversized replacement preserves frame");d.setOutput("2x");
    const wide=display({mode:"pixels",output:"signal-rgb"});await wide.setImage(huge);const wideState=wide.state,widePixels=held(wide);
    await reject(()=>wide.setMode("display"),"controller","renderFailed","failed Pixels-to-Display geometry");require(equal(wide.state,wideState)&&equal(held(wide),widePixels),"failed mode update preserves Pixels state/frame");
    await reject(()=>wide.setOutput("3x"),"controller","renderFailed","oversized Pixels scale");require(equal(wide.state,wideState)&&equal(held(wide),widePixels),"failed Pixels scale preserves output/state/frame");wide.dispose();
    const immediately=new AbortController(),abortPromise=d.setImage(raw,{signal:immediately.signal});immediately.abort();
    await reject(()=>abortPromise,"controller","aborted","immediate RGBA abort");require(equal(held(d),before),"aborted raw source preserves frame");
    const rawCopy=raster(3,2),rawExpected=expected(prep(rawCopy).accept()),ownedInput=display();const owning=ownedInput.setImage(rawCopy);rawCopy.rgba.fill(255);await owning;frame(ownedInput,rawExpected,"source pixels snapshotted before asynchronous commit");ownedInput.dispose();
    const separate=display();await separate.setImage(raw);d.updateSettings({brightness:70});frame(separate,expected(accepted),"independent settings/output");
    const pixelStill=display({mode:"pixels"});await pixelStill.setImage(accepted);
    require(pixelStill.state.output==="3x","Pixels uses the shared 3x default");
    const stillPreview=accepted.canonicalPreview();
    for(const [output,scale] of [["3x",3],["2x",2],["signal-rgb",1]]){
      pixelStill.setOutput(output);frame(pixelStill,pixelExpected(stillPreview,scale),`still Pixels ${output} exact corrected scaling`);
    }
    pixelStill.setOutput("2x");pixelStill.updateSettings({brightness:64,contrast:87,saturation:32,scanLines:true,hanoverBars:true,chipRevision:"vicii-first"});
    frame(pixelStill,pixelExpected(stillPreview,2,pixelStill.state.settings),"Pixels uses adjusted palette colors at the selected scale");
    const paletteFrame=held(pixelStill);pixelStill.updateSettings({scanLines:false,hanoverBars:false,chromaSubsampling:false,delayLine:false,delayType:"u-only-1084"});
    require(equal(held(pixelStill),paletteFrame),"Pixels ignores spatial CRT effects while preserving adjusted palette colors");
    const scaledExport=pixelStill.exportRenderedPNG(),canonicalExport=pixelStill.exportIndexedPNG(),heldExport=held(pixelStill);
    pixelStill.setOutput("3x");
    const scaledPNG=(await api.decodePNG(await scaledExport)).image,canonicalPNG=(await api.decodePNG(await canonicalExport)).image;
    require(scaledPNG.width===13&&scaledPNG.height===9&&equal(Array.from(scaledPNG.rgba),heldExport.rgba),"Pixels rendered export owns the selected 2x frame");
    require(canonicalPNG.width===7&&canonicalPNG.height===5&&equal(Array.from(canonicalPNG.rgba),Array.from(stillPreview.rgba)),"Pixels indexed export keeps unscaled canonical data");
    pixelStill.setMode("display");frame(pixelStill,expected(accepted,{output:"3x",settings:pixelStill.state.settings}),"Pixels-to-Display retains scale and applies CRT controls");
    pixelStill.setMode("pixels");frame(pixelStill,pixelExpected(stillPreview,3,pixelStill.state.settings),"Display-to-Pixels restores adjusted corrected 3x frame");
    pixelStill.resetSettings();frame(pixelStill,pixelExpected(stillPreview),"Pixels reset restores canonical palette and retains scale");
    pixelStill.updateSettings({brightness:64,contrast:87,saturation:32});
    for(const aspectCorrection of [false,true]) for(const [output,scale] of [["2x",2],["3x",3],["signal-rgb",1]]) {
      pixelStill.setOutput(output);pixelStill.setAspectCorrection(aspectCorrection);
      const paletteSettings=pixelStill.state.settings;
      frame(pixelStill,pixelExpected(stillPreview,scale,paletteSettings,aspectCorrection),`Pixels aspect=${aspectCorrection} ${output}`);
      const pixelSize=[pixelStill.canvas.width,pixelStill.canvas.height];
      const exported=(await api.decodePNG(await pixelStill.exportRenderedPNG())).image;
      require(equal(Array.from(exported.rgba),held(pixelStill).rgba)&&equal([exported.width,exported.height],pixelSize),"Pixels export retains selected aspect correction");
      pixelStill.setMode("display");
      frame(pixelStill,expected(accepted,{output,settings:paletteSettings,aspectCorrection}),`Display aspect=${aspectCorrection} ${output}`);
      require(equal([pixelStill.canvas.width,pixelStill.canvas.height],pixelSize)&&equal(pixelStill.state.settings,paletteSettings),"mode switch retains dimensions and palette controls");
      pixelStill.setMode("pixels");
    }
    pixelStill.dispose();
    for(const mode of ["pixels","display"]) {
      const bounded=display({mode,output:"3x"});
      await bounded.setImage({width:5700,height:1,rgba:new Uint8Array(5700*4).fill(255)});
      const prior=held(bounded),priorState=bounded.state;
      await reject(()=>bounded.setAspectCorrection(false),"controller","renderFailed",`oversized square geometry in ${mode}`);
      require(equal(bounded.state,priorState)&&equal(held(bounded),prior),"failed aspect change preserves state and frame");bounded.dispose();
    }
    // Count decoding across live updates using each pinned valid fixture.
    const originalDecode=Image.prototype.decode;let decodeCount=0;
    Image.prototype.decode=function(){decodeCount++;return originalDecode.call(this);};
    try{for(const fixture of fixtures){const one=display();const count=decodeCount;await one.setImage(new File([Uint8Array.from(fixture.bytes)],fixture.id+".png"));require(decodeCount===count+1,`one decode ${fixture.id}`);one.updateSettings({brightness:64,scanLines:false});one.setOutput("signal-rgb");one.updateSettings({chipRevision:"vicii-first"});require(decodeCount===count+1,`parameter updates reuse indices ${fixture.id}`);const prepared=await api.preparePNG(Uint8Array.from(fixture.bytes));frame(one,expected(prepared.accept(),{settings:one.state.settings,output:one.state.output}),`PNG update parity ${fixture.id}`);one.dispose();}}
    finally{Image.prototype.decode=originalDecode;}
    // Laced phases share one mapping and have a controller-owned clock.
    const a=raster(7,5),b=raster(7,5);
    for(let i=0;i<35;i++){const ca=api.CANONICAL_PALETTE[i%7%2===0?6:2],cb=api.CANONICAL_PALETTE[i%7%2===0?7:1];a.rgba.set([ca.r,ca.g,ca.b,255],i*4);b.rgba.set([cb.r,cb.g,cb.b,255],i*4);}
    const pair=api.prepareRelatedPhases({phaseA:prep(a),phaseB:prep(b)}),mapping=pair.intent.makeMappingState();mapping.assign(pair.intent.sourceColors[0],1);const acceptedPair=pair.accept(mapping);
    const lace=display({output:"signal-rgb",phaseDurationMilliseconds:20}),laceEvents=[];lace.addEventListener("render",e=>laceEvents.push(e.detail));
    await lace.setImage(pair,{mapping});require(lace.state.sourceKind==="related"&&lace.state.phase==="phaseA"&&lace.state.animating,"laced source starts phase A playback");
    frame(lace,expected(acceptedPair.phaseA,{output:"signal-rgb"}),"laced phase A shared mapping");
    advance(19);require(lace.state.phase==="phaseA","phase duration boundary before switch");advance(1);require(lace.state.phase==="phaseB"&&laceEvents.at(-1).reason==="phase"&&laceEvents.at(-1).state.phase==="phaseB","phase duration boundary switches with render notification");
    frame(lace,expected(acceptedPair.phaseB,{output:"signal-rgb"}),"laced phase B shared mapping");
    advance(40);require(lace.state.phase==="phaseB","missed even slots retain phase");advance(60);require(lace.state.phase==="phaseA","missed odd slots choose elapsed phase without bursts");
    lace.pause();const paused=held(lace),phase=lace.state.phase;require(!lace.state.animating&&!lace.state.playing,"pause cancels clock");advance(100);require(equal(held(lace),paused)&&lace.state.phase===phase,"paused frame held");
    lace.updateSettings({brightness:66,hanoverBars:true});frame(lace,expected(acceptedPair[phase],{output:"signal-rgb",settings:lace.state.settings}),"paused phase setting update");
    lace.play();require(lace.state.animating&&lace.state.phase===phase,"resume holds phase and schedules");advance(20);require(lace.state.phase!==phase,"resume advances after a full interval");
    lace.setMode("pixels");const preview=acceptedPair.intent.canonicalPreview();frame(lace,pixelExpected(preview,1,lace.state.settings),"Pixels mode reconstructs intent with retained palette settings");require(!lace.state.animating&&lace.state.playing&&lace.state.phase===null,"Pixels stops loop but retains play preference");
    advance(200);frame(lace,pixelExpected(preview,1,lace.state.settings),"Pixels intent stays still");
    const intentExport=(await api.decodePNG(await lace.exportIndexedPNG())).image;require(equal(Array.from(intentExport.rgba),Array.from(preview.rgba)),"Pixels indexed export uses intent");
    for(const [output,scale] of [["2x",2],["3x",3]]){
      lace.setOutput(output);frame(lace,pixelExpected(preview,scale,lace.state.settings),`laced intent ${output} exact corrected scaling`);
      require(!lace.state.animating&&lace.state.phase===null,"scaled reconstructed intent stays static");
    }
    lace.setOutput("signal-rgb");
    lace.setMode("display");require(lace.state.animating,"Display resumes retained playing state");frame(lace,expected(acceptedPair[lace.state.phase],{output:"signal-rgb",settings:lace.state.settings}),"Display returns to held phase");
    const currentPhase=lace.state.phase,phaseExport=(await api.decodePNG(await lace.exportIndexedPNG())).image;require(equal(Array.from(phaseExport.rgba),Array.from(acceptedPair[currentPhase].canonicalPreview().rgba)),"Display indexed export uses current phase");
    lace.setPhaseDuration(10);advance(9);require(lace.state.phase===currentPhase,"changed phase duration starts fresh interval");advance(1);require(lace.state.phase!==currentPhase,"changed phase duration advances correctly");
    await lace.setImage(acceptedPair);frame(lace,expected(acceptedPair.phaseA,{output:"signal-rgb",settings:lace.state.settings}),"accepted pair reused without rematching");
    await reject(()=>lace.setImage(acceptedPair,{mapping}),"controller","invalidMapping","accepted pair rejects remapping");require(lace.state.animating,"failed pair replacement keeps playback");
    let replacingStarted;const replacingGate=new Promise(resolve=>replacingStarted=resolve);
    Image.prototype.decode=function(){replacingStarted();return new Promise(()=>{});};
    const replacing=lace.setImage(Uint8Array.from(fixtures[0].bytes)).then(()=>null,error=>error);await replacingGate;
    const loadingPhase=lace.state.phase;advance(10);require(lace.state.phase!==loadingPhase&&lace.state.loading,"previous laced source keeps playing during decode");
    await reject(()=>lace.setImage({width:1,height:1,rgba:Uint8Array.of(1,1,1,128)}),"preparation","partiallyTransparentPixel","failed replacement supersedes pending PNG");
    require((await replacing)?.code==="superseded"&&lace.state.animating&&!lace.state.loading,"failed latest replacement preserves prior laced playback");
    Image.prototype.decode=originalDecode;
    await lace.setImage(raw);require(lace.state.sourceKind==="still"&&!lace.state.animating,"still replacement stops laced loop");
    // A superseded decode cannot publish; latest settings/mode apply when loading ends.

    const requests=display();await requests.setImage(raw);let started;
    const gate=new Promise(r=>started=r);Image.prototype.decode=function(){started();return new Promise(()=>{});};
    const old=requests.setImage(Uint8Array.from(fixtures[0].bytes)).then(value=>({value}),error=>({error}));await gate;
    require(requests.state.loading,"PNG request publishes loading state");requests.updateSettings({brightness:68});requests.setMode("pixels");
    await requests.setImage(nextRaw);const oldResult=await old;require(oldResult.error?.code==="superseded","latest source aborts/rejects older decode");
    const latestPreview=prep(nextRaw).accept().canonicalPreview();frame(requests,pixelExpected(latestPreview,3,requests.state.settings),"superseded completion cannot replace latest source");require(requests.state.settings.brightness===68&&requests.state.mode==="pixels"&&!requests.state.loading,"loading settings/mode retained by latest source");
    Image.prototype.decode=originalDecode;
    // Hold a real decode's publication while updating parameters.
    let release,entered;const enteredPromise=new Promise(r=>entered=r);Image.prototype.decode=async function(){await originalDecode.call(this);entered();await new Promise(r=>release=r);};
    const delayed=requests.setImage(Uint8Array.from(fixtures[0].bytes));await enteredPromise;requests.setMode("display");requests.updateSettings({contrast:81});requests.setOutput("signal-rgb");release();await delayed;Image.prototype.decode=originalDecode;
    const finalPrepared=await api.preparePNG(Uint8Array.from(fixtures[0].bytes));frame(requests,expected(finalPrepared.accept(),{output:"signal-rgb",settings:requests.state.settings}),"latest parameters apply at decode completion");
    // Cancel and dispose while decoding, and observe URL/scratch release.
    const create=document.createElement.bind(document),created=[],activeURLs=new Set(),url=URL.createObjectURL.bind(URL),revoke=URL.revokeObjectURL.bind(URL);
    document.createElement=function(...args){const element=create(...args);if(args[0]==="canvas")created.push(element);return element;};URL.createObjectURL=blob=>{const value=url(blob);activeURLs.add(value);return value;};URL.revokeObjectURL=value=>{activeURLs.delete(value);revoke(value);};
    try {
      const owned=display();await owned.setImage(pair);owned.pause();const ownedCanvas=owned.canvas,heldPixels=pixels(ownedCanvas);
      require(created.filter(c=>c!==ownedCanvas).every(c=>c.width===0&&c.height===0),"each draw releases renderer/staging backing storage");
      let start;const ready=new Promise(r=>start=r);Image.prototype.decode=function(){start();return new Promise(()=>{});};
      const external=new AbortController(),canceled=owned.setImage(Uint8Array.from(fixtures[0].bytes),{signal:external.signal}).then(()=>null,error=>error);await ready;external.abort();require((await canceled)?.code==="aborted","in-flight signal abort");require(activeURLs.size===0&&!owned.state.loading&&equal(pixels(ownedCanvas),heldPixels),"abort releases URL and preserves frame");
      let disposeStart;const disposeReady=new Promise(r=>disposeStart=r);Image.prototype.decode=function(){disposeStart();return new Promise(()=>{});};
      const inFlight=owned.setImage(Uint8Array.from(fixtures[0].bytes)).then(()=>null,error=>error);await disposeReady;owned.dispose();owned.dispose();require((await inFlight)?.code==="disposed","dispose aborts pending decode");
      require(activeURLs.size===0&&created.filter(c=>c!==ownedCanvas).every(c=>c.width===0&&c.height===0),"dispose releases renderer/stage/decode resources");require(equal(pixels(ownedCanvas),heldPixels)&&owned.state.disposed&&!owned.state.animating,"dispose leaves output pixels and stops loop");
      await reject(()=>owned.updateSettings({brightness:50}),"controller","disposed","updates after dispose reject");await reject(()=>owned.setImage(raw),"controller","disposed","sources after dispose reject");await reject(()=>owned.readback(),"controller","disposed","readback after dispose rejects");
    } finally {document.createElement=create;URL.createObjectURL=url;URL.revokeObjectURL=revoke;Image.prototype.decode=originalDecode;}
    // A tick failure pauses playback, retains the last frame and reports a structured error.
    const errors=[],broken=display({output:"signal-rgb"});await broken.setImage(acceptedPair);broken.addEventListener("error",e=>errors.push(e.detail.error));const saved=held(broken),get=CanvasRenderingContext2D.prototype.getImageData;
    CanvasRenderingContext2D.prototype.getImageData=function(){throw Error("injected scratch failure");};
    try{advance(20);}finally{CanvasRenderingContext2D.prototype.getImageData=get;}
    require(errors.length===1&&errors[0].domain==="controller"&&errors[0].code==="renderFailed"&&!broken.state.playing&&!broken.state.animating,"tick failure pauses and reports error");require(equal(held(broken),saved),"tick failure retains last valid frame");broken.play();advance(20);frame(broken,expected(acceptedPair.phaseB,{output:"signal-rgb"}),"playback recovers after scratch failure");broken.dispose();
    const cached=display({output:"signal-rgb"});let generated=0;
    const canvasRead=CanvasRenderingContext2D.prototype.getImageData;
    CanvasRenderingContext2D.prototype.getImageData=function(...args){generated++;return canvasRead.apply(this,args);};
    try {
      await cached.setImage(acceptedPair);advance(20);const firstPairReads=generated;
      advance(20);advance(20);advance(20);advance(20);
      require(generated===firstPairReads,"stable laced playback reuses both rendered frames");
      cached.updateSettings({brightness:64});const changedReads=generated;advance(20);const secondPairReads=generated;
      require(secondPairReads>changedReads,"parameter changes regenerate the other phase once");
      advance(20);advance(20);require(generated===secondPairReads,"updated phases are cached for later playback");
      cached.setOutput("2x");const outputReads=generated;advance(20);
      require(generated>outputReads,"output change invalidates both phase frames");
      const priorPhase=cached.state.phase, priorTime=time;
      cached.setAspectCorrection(false);const aspectReads=generated;
      require(cached.state.animating&&cached.state.phase===priorPhase&&time===priorTime,"aspect changes retain phase and playback clock");
      advance(20);require(generated>aspectReads,"aspect change invalidates the other cached phase");
      frame(cached,expected(acceptedPair[cached.state.phase],{output:"2x",settings:cached.state.settings,aspectCorrection:false}),"cached laced phase uses square geometry after aspect change");
      const aspectPairReads=generated;advance(20);advance(20);require(generated===aspectPairReads,"square phases remain cached after regeneration");
    } finally {CanvasRenderingContext2D.prototype.getImageData=canvasRead;cached.dispose();}
    const fullPair=api.prepareRelatedPhases({phaseA:prep(raster(320,200)),phaseB:prep(raster(320,200,1))}),fullAccepted=fullPair.accept(),full=display({playing:false});
    await full.setImage(fullPair);frame(full,expected(fullAccepted.phaseA),"320x200 laced phase A at 900x598");
    full.play();advance(20);frame(full,expected(fullAccepted.phaseB),"320x200 laced phase B at 900x598");
    full.setMode("pixels");const fullIntent=fullAccepted.intent.canonicalPreview();frame(full,pixelExpected(fullIntent),"320x200 reconstructed Pixels intent at default 3x");full.dispose();
    const clear={width:3,height:1,rgba:Uint8Array.of(255,255,255,255,0,0,0,0,0,0,0,255)},transparent=display({mode:"pixels"});await transparent.setImage(clear);const canonical=prep(clear).accept().canonicalPreview();frame(transparent,pixelExpected(canonical),"Pixels mode retains binary transparency at default 3x");
    await reject(()=>transparent.exportRenderedPNG(),"pngExport","nonOpaqueRenderedPixel","transparent Pixels rendered export retains encoder policy");
    const indexedClear=(await api.decodePNG(await transparent.exportIndexedPNG())).image;require(equal(Array.from(indexedClear.rgba),Array.from(canonical.rgba)),"transparent Pixels indexed export preserves mask");
    const iframe=document.createElement("iframe");document.body.append(iframe);try{const other=display({canvas:iframe.contentDocument.createElement("canvas"),playing:false});await other.setImage(acceptedPair);frame(other,expected(acceptedPair.phaseA),"iframe output exact pixels");other.dispose();}finally{iframe.remove();}
    d.dispose();target.remove();
  } finally {for(const d of displays)d.dispose();paletteOracle.dispose();window.requestAnimationFrame=raf;window.cancelAnimationFrame=caf;if(ownNow)Object.defineProperty(performance,"now",ownNow);else delete performance.now;}
  require(scheduled.size===0,"all controller-owned animation requests canceled");
  // Exercise the real browser clock too; deterministic clock tests establish boundary behavior above.
  const live=api.createDisplayController({output:"signal-rgb",phaseDurationMilliseconds:1});
  try {const pair=api.prepareRelatedPhases({phaseA:prep(raster(3,2)),phaseB:prep(raster(3,2,1))});let stop;const switched=new Promise(resolve=>{stop=event=>{if(event.detail.reason==="phase")resolve();};live.addEventListener("render",stop);});await live.setImage(pair);
    let timeout;try{await Promise.race([switched,new Promise((_,reject)=>timeout=setTimeout(()=>reject(Error("real playback did not advance")),2000))]);}finally{clearTimeout(timeout);live.removeEventListener("render",stop);}require(live.state.animating,"real requestAnimationFrame advances laced presentation");live.pause();require(!live.state.animating,"real playback pause cancels scheduling");
  } finally {live.dispose();}
  return {checks,eventCounts,historyDiagnostic,comparisons:await Promise.all(frames.map(async({rgba,...facts})=>({...facts,sha256:Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",Uint8Array.from(rgba)))).map(v=>v.toString(16).padStart(2,"0")).join("")})))};
}
