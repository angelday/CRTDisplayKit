export async function runControllerChecks(api, fixtures) {
  const checks=[],frames=[],displays=[];
  const require=(value,label)=>{if(!value)throw Error(label);checks.push(label);};
  const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  const pixels=c=>({width:c.width,height:c.height,rgba:Array.from(c.getContext("2d").getImageData(0,0,c.width,c.height).data)});
  const held=d=>{const f=d.readback();return {...f,rgba:Array.from(f.rgba)};};
  const display=options=>{const d=api.createDisplayController(options);displays.push(d);return d;};
  // The CPU renderer's frame for an accepted image. Controllers here draw one pixel per CSS pixel, so it is also the canvas.
  const expected=(accepted,{settings={},output="2x",aspectCorrection=true}={})=>{
    const values=api.normalizeDisplaySettings(settings);
    const f=api.renderVICE(accepted.indexedImage,{settings:values,chipRevision:values.chipRevision,output,aspectCorrection});
    return {...f,rgba:Array.from(f.rgba)};
  };
  // Pixels mode: the indices through VICE's CRT-off palette at VICE's window size.
  const pixelExpected=(accepted,{settings={},output="2x",aspectCorrection=true}={})=>{
    const f=api.renderPixels(accepted.indexedImage,{palette:api.displayPalette(api.normalizeDisplaySettings(settings)),
      ...api.viceOutputDimensions(output,accepted.indexedImage,aspectCorrection),transparentPixels:accepted.transparentPixelMask});
    return {...f,rgba:Array.from(f.rgba)};
  };
  const frame=(d,e,label)=>{const actual=held(d);require(equal(actual,e),label+" dimensions="+[actual.width,actual.height]+" expected="+[e.width,e.height]+" firstMismatch="+actual.rgba.findIndex((v,i)=>v!==e.rgba[i])+" maxDiff="+actual.rgba.reduce((max,v,i)=>Math.max(max,Math.abs(v-e.rgba[i])),0));require(equal(pixels(d.canvas),e),label+" canvas");frames.push({label,...actual});};
  const reject=async(operation,domain,code,label)=>{let e;try{await operation();}catch(error){e=error;}require(e instanceof api.C64ImportError&&e.domain===domain&&e.code===code,`${label}: ${e?.domain}/${e?.code}`);};
  const prep=raw=>api.prepareImageImport(raw);
  const raster=(width,height,offset=0)=>({width,height,rgba:Uint8Array.from(Array.from({length:width*height},(_,i)=>{const c=api.CANONICAL_PALETTE[(i*7+offset)%16];return [c.r,c.g,c.b,255];}).flat())});
  const raw=raster(7,5),accepted=prep(raw).accept();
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
    require(d.state.renderer==="auto"&&d.state.activeRenderer===null&&d.state.pictureKind===null&&d.state.hasC64Colors===null&&d.state.pixelAspect==="auto"&&d.state.activePixelAspect===null&&
      !Object.hasOwn(d.state,"viceSettings")&&d.state.settings.chipRevision==="vicii-normal"&&d.state.settings.crtGeomDeluxeHalation===0.1,
      "the state holds the renderer choice, the pixel aspect, both renderers' settings, and the chip revision");
    d.updateSettings({saturation:72});require(d.state.settings.brightness===55&&d.state.settings.saturation===72,"pre-source settings patch retained");
    await d.setImage(raw);frame(d,expected(accepted,{settings:d.state.settings,output:d.state.output}),"first source uses current settings/output");
    require(d.canvas===target&&target.id==="controller-owned"&&target.style.width==="12px"&&target.isConnected,"canvas identity/CSS/placement preserved");
    let renders=eventCounts.render;advance(100);require(eventCounts.render===renders&&scheduled.size===0,"still image has no playback loop");
    d.updateSettings({brightness:63});require(d.state.settings.saturation===72&&d.state.settings.brightness===63,"settings patch retains other fields");
    frame(d,expected(accepted,{settings:d.state.settings,output:d.state.output}),"patched settings parity");
    d.updateSettings({});require(eventCounts.render===renders+1,"empty settings patch does not rerender");
    for(const output of ["3x","2x"]){d.setOutput(output);frame(d,expected(accepted,{settings:d.state.settings,output}),`output ${output}`);}
    for(const chipRevision of ["vicii-first","vicii-normal"]){d.updateSettings({chipRevision,uOnlyDelayLine:true,tint:5});frame(d,expected(accepted,{settings:d.state.settings,output:d.state.output}),`revision ${chipRevision}`);}
    d.resetSettings();frame(d,expected(accepted,{output:d.state.output}),"explicit reset restores defaults");
    const snapshot=d.readback(),snapshotBytes=Array.from(snapshot.rgba);snapshot.rgba.fill(0);require(!equal(Array.from(d.readback().rgba),Array.from(snapshot.rgba)),"readback owns bytes");
    ctx.fillStyle="red";ctx.fillRect(0,0,target.width,target.height);require(equal(Array.from(d.readback().rgba),snapshotBytes),"output edits do not alter readback");
    d.updateSettings({contrast:88});
    const nextRaw=raster(8,3,2);await d.setImage(nextRaw);
    require(d.state.settings.contrast===88&&d.state.output==="2x","image replacement retains display parameters");
    frame(d,expected(prep(nextRaw).accept(),{settings:d.state.settings,output:d.state.output}),"replacement parity");
    const before=held(d),stateBefore=d.state;
    for(const [operation,code] of [[()=>d.updateSettings({brightness:201}),"invalidSettings"],[()=>d.updateSettings({crtGeomDeluxeSpotSize:0.6}),"invalidSettings"],
      [()=>d.setRenderer("colodore"),"invalidRenderer"],[()=>d.setPixelAspect("pal"),"invalidPixelAspect"],[()=>d.setPixelAspect(0.2),"invalidPixelAspect"],[()=>d.updateSettings({scanLines:false}),"invalidSettings"],
      [()=>d.updateSettings({chipRevision:"vicii-other"}),"invalidSettings"],[()=>d.replaceSettings({hanoverBars:true}),"invalidSettings"],[()=>d.setOutput("bad"),"invalidOutput"],[()=>d.setOutput("signal-rgb"),"invalidOutput"],[()=>d.setMode("bad"),"invalidMode"],[()=>d.setAspectCorrection("false"),"invalidAspectCorrection"],[()=>d.setPhaseDuration(0),"invalidPhaseDuration"]]){
      await reject(operation,"controller",code,`invalid update ${code}`);require(equal(held(d),before)&&equal(d.state,stateBefore),`invalid update preserves state/frame ${code}`);
    }
    await reject(()=>d.setImage({width:1,height:1,rgba:Uint8Array.of(0,0,0,0)}),"preparation","noVisiblePixels","source without a visible pixel");require(equal(held(d),before)&&!d.state.loading,"failed source preserves frame and clears loading");
    await reject(()=>d.setImage(Uint8Array.of(1,2,3)),"pngMetadata","invalidSignature","malformed PNG source");require(equal(held(d),before),"PNG failure preserves frame");
    const huge=prep({width:6000,height:1,rgba:new Uint8Array(6000*4).fill(255)}).accept();
    d.setOutput("3x");const priorHuge=held(d);await reject(()=>d.setImage(huge),"controller","renderFailed","oversized source output");require(equal(held(d),priorHuge),"oversized replacement preserves frame");d.setOutput("2x");
    const wide=display({mode:"pixels",output:"2x"});await wide.setImage(huge);const wideState=wide.state,widePixels=held(wide);
    await reject(()=>wide.setOutput("3x"),"controller","renderFailed","oversized Pixels scale");require(equal(wide.state,wideState)&&equal(held(wide),widePixels),"failed Pixels scale preserves output/state/frame");
    wide.setMode("display");frame(wide,expected(huge,{output:"2x"}),"Pixels and Display share VICE's window, so the switch fits");wide.dispose();
    const immediately=new AbortController(),abortPromise=d.setImage(raw,{signal:immediately.signal});immediately.abort();
    await reject(()=>abortPromise,"controller","aborted","immediate RGBA abort");require(equal(held(d),before),"aborted raw source preserves frame");
    const rawCopy=raster(3,2),rawExpected=expected(prep(rawCopy).accept()),ownedInput=display();const owning=ownedInput.setImage(rawCopy);rawCopy.rgba.fill(255);await owning;frame(ownedInput,rawExpected,"source pixels snapshotted before asynchronous commit");ownedInput.dispose();
    // A named kind decides how decoded and encoded pictures are read; a prepared one has its kind already.
    const kinds=display({mode:"pixels",output:"2x"}),reds={width:4,height:1,rgba:Uint8Array.of(255,0,0,255,224,0,0,255,192,0,0,255,160,0,0,255)};
    await kinds.setImage(reds);require(kinds.state.pictureKind==="rgb","four reds are not C64 colors");
    await kinds.setImage(reds,{kind:"c64"});require(kinds.state.pictureKind==="c64"&&kinds.state.hasC64Colors===false&&kinds.state.activeRenderer==="vice","a picture named C64 art is C64 art");
    await kinds.setImage(raw,{kind:"rgb"});require(kinds.state.pictureKind==="rgb"&&kinds.state.activeRenderer==="crt-geom-deluxe","C64 art named RGB keeps its colors");
    await kinds.setImage(Uint8Array.from(fixtures[0].bytes),{kind:"rgb"});require(kinds.state.pictureKind==="rgb","a PNG named RGB keeps its colors");
    await kinds.setImage(accepted,{kind:"c64"});require(kinds.state.pictureKind==="c64","an accepted import's own kind is allowed");
    const kindsState=kinds.state,kindsPixels=held(kinds);
    await reject(()=>kinds.setImage(accepted,{kind:"rgb"}),"controller","invalidOptions","an accepted import is not RGB");
    await reject(()=>kinds.setImage(raw,{kind:"nes"}),"controller","invalidOptions","unknown picture kind");
    await reject(()=>kinds.setImage({width:17,height:1,rgba:Uint8Array.from({length:68},(_,i)=>i%4===3?255:i%4===0?(i/4)*15:0)},{kind:"c64"}),"preparation","tooManyColors","seventeen colors named C64 art");
    require(equal(held(kinds),kindsPixels)&&kinds.state.pictureKind===kindsState.pictureKind,"a refused kind keeps the frame");kinds.dispose();
    const separate=display();await separate.setImage(raw);d.updateSettings({brightness:70});frame(separate,expected(accepted),"independent settings/output");
    const pixelStill=display({mode:"pixels"});await pixelStill.setImage(accepted);
    require(pixelStill.state.output==="2x","Pixels uses the shared 2x default");
    for(const output of ["3x","2x"]){
      pixelStill.setOutput(output);frame(pixelStill,pixelExpected(accepted,{output}),`still Pixels ${output} exact corrected scaling`);
    }
    pixelStill.setOutput("2x");pixelStill.updateSettings({brightness:64,contrast:87,saturation:32,tint:-6,gamma:1.4,chipRevision:"vicii-first"});
    frame(pixelStill,pixelExpected(accepted,{output:"2x",settings:pixelStill.state.settings}),"Pixels uses adjusted palette colors at the selected scale");
    const paletteFrame=held(pixelStill);pixelStill.updateSettings({blur:0,scanlineShade:10,oddLineOffset:30,uOnlyDelayLine:true});
    require(equal(held(pixelStill),paletteFrame),"Pixels ignores spatial CRT effects while preserving adjusted palette colors");
    pixelStill.setOutput("3x");
    pixelStill.setMode("display");frame(pixelStill,expected(accepted,{output:"3x",settings:pixelStill.state.settings}),"Pixels-to-Display retains scale and applies CRT controls");
    pixelStill.setMode("pixels");frame(pixelStill,pixelExpected(accepted,{output:"3x",settings:pixelStill.state.settings}),"Display-to-Pixels restores adjusted corrected 3x frame");
    pixelStill.resetSettings();frame(pixelStill,pixelExpected(accepted,{output:"3x"}),"Pixels reset restores canonical palette and retains scale");
    require(equal(api.displayPalette(pixelStill.state.settings).map(rgb=>Array.from(rgb)),api.CANONICAL_PALETTE.map(c=>[c.r,c.g,c.b])),"VICE's factory palette is the canonical palette");
    pixelStill.updateSettings({brightness:64,contrast:87,saturation:32});
    for(const aspectCorrection of [false,true]) for(const output of ["2x","3x"]) {
      pixelStill.setOutput(output);pixelStill.setAspectCorrection(aspectCorrection);
      const paletteSettings=pixelStill.state.settings;
      frame(pixelStill,pixelExpected(accepted,{output,settings:paletteSettings,aspectCorrection}),`Pixels aspect=${aspectCorrection} ${output}`);
      const pixelSize=[pixelStill.canvas.width,pixelStill.canvas.height];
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
    try{for(const fixture of fixtures){const one=display();const count=decodeCount;await one.setImage(new File([Uint8Array.from(fixture.bytes)],fixture.id+".png"));require(decodeCount===count+1,`one decode ${fixture.id}`);one.updateSettings({brightness:64,blur:20});one.setOutput("2x");one.updateSettings({chipRevision:"vicii-first"});require(decodeCount===count+1,`parameter updates reuse indices ${fixture.id}`);const prepared=await api.preparePNG(Uint8Array.from(fixture.bytes));frame(one,expected(prepared.accept(),{settings:one.state.settings,output:one.state.output}),`PNG update parity ${fixture.id}`);one.dispose();}}
    finally{Image.prototype.decode=originalDecode;}
    // Laced phases share one mapping and have a controller-owned clock.
    const a=raster(7,5),b=raster(7,5);
    for(let i=0;i<35;i++){const ca=api.CANONICAL_PALETTE[i%7%2===0?6:2],cb=api.CANONICAL_PALETTE[i%7%2===0?7:1];a.rgba.set([ca.r,ca.g,ca.b,255],i*4);b.rgba.set([cb.r,cb.g,cb.b,255],i*4);}
    const pair=api.prepareRelatedPhases({phaseA:prep(a),phaseB:prep(b)}),mapping=pair.intent.makeMappingState();mapping.assign(pair.intent.sourceColors[0],1);const acceptedPair=pair.accept(mapping);
    const lace=display({output:"2x",phaseDurationMilliseconds:20}),laceEvents=[];lace.addEventListener("render",e=>laceEvents.push(e.detail));
    await lace.setImage(pair,{mapping});require(lace.state.sourceKind==="related"&&lace.state.phase==="phaseA"&&lace.state.animating,"laced source starts phase A playback");
    frame(lace,expected(acceptedPair.phaseA,{output:"2x"}),"laced phase A shared mapping");
    advance(19);require(lace.state.phase==="phaseA","phase duration boundary before switch");advance(1);require(lace.state.phase==="phaseB"&&laceEvents.at(-1).reason==="phase"&&laceEvents.at(-1).state.phase==="phaseB","phase duration boundary switches with render notification");
    frame(lace,expected(acceptedPair.phaseB,{output:"2x"}),"laced phase B shared mapping");
    advance(40);require(lace.state.phase==="phaseB","missed even slots retain phase");advance(60);require(lace.state.phase==="phaseA","missed odd slots choose elapsed phase without bursts");
    lace.pause();const paused=held(lace),phase=lace.state.phase;require(!lace.state.animating&&!lace.state.playing,"pause cancels clock");advance(100);require(equal(held(lace),paused)&&lace.state.phase===phase,"paused frame held");
    lace.updateSettings({brightness:66,uOnlyDelayLine:true});frame(lace,expected(acceptedPair[phase],{output:"2x",settings:lace.state.settings}),"paused phase setting update");
    lace.play();require(lace.state.animating&&lace.state.phase===phase,"resume holds phase and schedules");advance(20);require(lace.state.phase!==phase,"resume advances after a full interval");
    lace.setMode("pixels");frame(lace,pixelExpected(acceptedPair.intent,{output:"2x",settings:lace.state.settings}),"Pixels mode reconstructs intent with retained palette settings");require(!lace.state.animating&&lace.state.playing&&lace.state.phase===null,"Pixels stops loop but retains play preference");
    advance(200);frame(lace,pixelExpected(acceptedPair.intent,{output:"2x",settings:lace.state.settings}),"Pixels intent stays still");
    for(const output of ["3x","2x"]){
      lace.setOutput(output);frame(lace,pixelExpected(acceptedPair.intent,{output,settings:lace.state.settings}),`laced intent ${output} exact corrected scaling`);
      require(!lace.state.animating&&lace.state.phase===null,"scaled reconstructed intent stays static");
    }
    lace.setMode("display");require(lace.state.animating,"Display resumes retained playing state");frame(lace,expected(acceptedPair[lace.state.phase],{output:"2x",settings:lace.state.settings}),"Display returns to held phase");
    const currentPhase=lace.state.phase;
    lace.setPhaseDuration(10);advance(9);require(lace.state.phase===currentPhase,"changed phase duration starts fresh interval");advance(1);require(lace.state.phase!==currentPhase,"changed phase duration advances correctly");
    await lace.setImage(acceptedPair);frame(lace,expected(acceptedPair.phaseA,{output:"2x",settings:lace.state.settings}),"accepted pair reused without rematching");
    await reject(()=>lace.setImage(acceptedPair,{mapping}),"controller","invalidMapping","accepted pair rejects remapping");require(lace.state.animating,"failed pair replacement keeps playback");
    let replacingStarted;const replacingGate=new Promise(resolve=>replacingStarted=resolve);
    Image.prototype.decode=function(){replacingStarted();return new Promise(()=>{});};
    const replacing=lace.setImage(Uint8Array.from(fixtures[0].bytes)).then(()=>null,error=>error);await replacingGate;
    const loadingPhase=lace.state.phase;advance(10);require(lace.state.phase!==loadingPhase&&lace.state.loading,"previous laced source keeps playing during decode");
    await reject(()=>lace.setImage({width:1,height:1,rgba:Uint8Array.of(0,0,0,0)}),"preparation","noVisiblePixels","failed replacement supersedes pending PNG");
    require((await replacing)?.code==="superseded"&&lace.state.animating&&!lace.state.loading,"failed latest replacement preserves prior laced playback");
    Image.prototype.decode=originalDecode;
    await lace.setImage(raw);require(lace.state.sourceKind==="still"&&!lace.state.animating,"still replacement stops laced loop");
    // A superseded decode cannot publish; latest settings/mode apply when loading ends.

    const requests=display();await requests.setImage(raw);let started;
    const gate=new Promise(r=>started=r);Image.prototype.decode=function(){started();return new Promise(()=>{});};
    const old=requests.setImage(Uint8Array.from(fixtures[0].bytes)).then(value=>({value}),error=>({error}));await gate;
    require(requests.state.loading,"PNG request publishes loading state");requests.updateSettings({brightness:68});requests.setMode("pixels");
    await requests.setImage(nextRaw);const oldResult=await old;require(oldResult.error?.code==="superseded","latest source aborts/rejects older decode");
    frame(requests,pixelExpected(prep(nextRaw).accept(),{settings:requests.state.settings}),"superseded completion cannot replace latest source");require(requests.state.settings.brightness===68&&requests.state.mode==="pixels"&&!requests.state.loading,"loading settings/mode retained by latest source");
    Image.prototype.decode=originalDecode;
    // Hold a real decode's publication while updating parameters.
    let release,entered;const enteredPromise=new Promise(r=>entered=r);Image.prototype.decode=async function(){await originalDecode.call(this);entered();await new Promise(r=>release=r);};
    const delayed=requests.setImage(Uint8Array.from(fixtures[0].bytes));await enteredPromise;requests.setMode("display");requests.updateSettings({contrast:81});requests.setOutput("2x");release();await delayed;Image.prototype.decode=originalDecode;
    const finalPrepared=await api.preparePNG(Uint8Array.from(fixtures[0].bytes));frame(requests,expected(finalPrepared.accept(),{output:"2x",settings:requests.state.settings}),"latest parameters apply at decode completion");
    // Cancel and dispose while decoding, and observe URL/scratch release.
    const create=document.createElement.bind(document),created=[],activeURLs=new Set(),url=URL.createObjectURL.bind(URL),revoke=URL.revokeObjectURL.bind(URL);
    document.createElement=function(...args){const element=create(...args);if(args[0]==="canvas")created.push(element);return element;};URL.createObjectURL=blob=>{const value=url(blob);activeURLs.add(value);return value;};URL.revokeObjectURL=value=>{activeURLs.delete(value);revoke(value);};
    try {
      const owned=display();await owned.setImage(pair);owned.pause();const ownedCanvas=owned.canvas,heldPixels=pixels(ownedCanvas);
      require(created.every(c=>c===ownedCanvas),"VICE draws allocate no staging canvases");
      let start;const ready=new Promise(r=>start=r);Image.prototype.decode=function(){start();return new Promise(()=>{});};
      const external=new AbortController(),canceled=owned.setImage(Uint8Array.from(fixtures[0].bytes),{signal:external.signal}).then(()=>null,error=>error);await ready;external.abort();require((await canceled)?.code==="aborted","in-flight signal abort");require(activeURLs.size===0&&!owned.state.loading&&equal(pixels(ownedCanvas),heldPixels),"abort releases URL and preserves frame");
      let disposeStart;const disposeReady=new Promise(r=>disposeStart=r);Image.prototype.decode=function(){disposeStart();return new Promise(()=>{});};
      const inFlight=owned.setImage(Uint8Array.from(fixtures[0].bytes)).then(()=>null,error=>error);await disposeReady;owned.dispose();owned.dispose();require((await inFlight)?.code==="disposed","dispose aborts pending decode");
      require(activeURLs.size===0&&created.every(c=>c===ownedCanvas),"dispose releases decode resources");require(equal(pixels(ownedCanvas),heldPixels)&&owned.state.disposed&&!owned.state.animating,"dispose leaves output pixels and stops loop");
      await reject(()=>owned.updateSettings({brightness:50}),"controller","disposed","updates after dispose reject");await reject(()=>owned.setImage(raw),"controller","disposed","sources after dispose reject");await reject(()=>owned.readback(),"controller","disposed","readback after dispose rejects");
    } finally {document.createElement=create;URL.createObjectURL=url;URL.revokeObjectURL=revoke;Image.prototype.decode=originalDecode;}
    // A tick failure pauses playback, retains the last frame and reports a structured error. The injected failure is
    // in drawing the frame into the canvas, which both the WebGL and the CPU path do.
    const errors=[],broken=display({output:"2x"});await broken.setImage(acceptedPair);broken.addEventListener("error",e=>errors.push(e.detail.error));const saved=held(broken);
    const drawImage=CanvasRenderingContext2D.prototype.drawImage,putImageData=CanvasRenderingContext2D.prototype.putImageData;
    CanvasRenderingContext2D.prototype.drawImage=CanvasRenderingContext2D.prototype.putImageData=function(){throw Error("injected draw failure");};
    try{advance(20);}finally{CanvasRenderingContext2D.prototype.drawImage=drawImage;CanvasRenderingContext2D.prototype.putImageData=putImageData;}
    require(errors.length===1&&errors[0].domain==="controller"&&errors[0].code==="renderFailed"&&!broken.state.playing&&!broken.state.animating,"tick failure pauses and reports error");require(equal(held(broken),saved),"tick failure retains last valid frame");broken.play();advance(20);frame(broken,expected(acceptedPair.phaseB,{output:"2x"}),"playback recovers after a draw failure");broken.dispose();
    // A new VICE frame computes its presentation taps, and on the CPU its CRT rows, in Int32Arrays; drawing a cached
    // frame again allocates none, so counting them counts the frames the controller generates.
    const cached=display({output:"3x"});let generated=0;
    const Int32=window.Int32Array;
    window.Int32Array=new Proxy(Int32,{construct(target,args){generated++;return Reflect.construct(target,args);}});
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
      // Readback renders the one-pixel-per-point frame on the CPU when first read, before the count resumes.
      frame(cached,expected(acceptedPair[cached.state.phase],{output:"2x",settings:cached.state.settings,aspectCorrection:false}),"cached laced phase uses square geometry after aspect change");
      const aspectPairReads=generated;advance(20);advance(20);require(generated===aspectPairReads,"square phases remain cached after regeneration");
    } finally {window.Int32Array=Int32;cached.dispose();}
    const fullPair=api.prepareRelatedPhases({phaseA:prep(raster(320,200)),phaseB:prep(raster(320,200,1))}),fullAccepted=fullPair.accept(),full=display({playing:false});
    await full.setImage(fullPair);frame(full,expected(fullAccepted.phaseA),"320x200 laced phase A at 600x400");
    full.play();advance(20);frame(full,expected(fullAccepted.phaseB),"320x200 laced phase B at 600x400");
    full.setMode("pixels");frame(full,pixelExpected(fullAccepted.intent),"320x200 reconstructed Pixels intent at default 2x");full.dispose();
    const clear={width:3,height:1,rgba:Uint8Array.of(255,255,255,255,0,0,0,0,0,0,0,255)},transparent=display({mode:"pixels"});await transparent.setImage(clear);const clearAccepted=prep(clear).accept();frame(transparent,pixelExpected(clearAccepted),"Pixels mode retains binary transparency at default 2x");
    const iframe=document.createElement("iframe");document.body.append(iframe);try{const other=display({canvas:iframe.contentDocument.createElement("canvas"),playing:false});await other.setImage(acceptedPair);frame(other,expected(acceptedPair.phaseA),"iframe output exact pixels");other.dispose();}finally{iframe.remove();}
    // Pictures in their own colors: CRT-Geom Deluxe draws them by default and VICE on request, with their pixel aspect.
    // Readback is the CPU's frame; a WebGL canvas stays within the tolerance of the CPU's device pixels.
    const gradient=(width,height)=>({width,height,rgba:Uint8Array.from(Array.from({length:width*height},(_,i)=>{const x=i%width,y=Math.floor(i/width);return [(x*6)&255,(y*10)&255,((x+y)*13)&255,255];}).flat())});
    const pictureOf=raw=>({width:raw.width,height:raw.height,rgba:raw.rgba});
    const deluxeExpected=(picture,{settings={},output="2x",aspectCorrection=true,pixelAspect=1,deviceScale=1}={})=>{
      const values=api.crtGeomDeluxeSettings(api.normalizeDisplaySettings(settings));
      const {width,height}=api.outputGeometry(output,picture,aspectCorrection,pixelAspect);
      const f=api.renderCRTGeomDeluxe(picture,values,width*deviceScale,height*deviceScale);
      return {...f,rgba:Array.from(f.rgba),values};
    };
    const deluxeFrame=(display,e,label,device=e)=>{
      const actual=held(display);require(equal(actual,{width:e.width,height:e.height,rgba:e.rgba}),label+" readback");
      const canvas=pixels(display.canvas),difference=api.crtGeomDeluxeDifference(device.rgba,canvas.rgba);
      require(canvas.width===device.width&&canvas.height===device.height&&(display.state.accelerated?api.withinCRTGeomDeluxeTolerance(difference,e.values):difference.maximum===0),
        `${label} canvas ${JSON.stringify(difference)} accelerated=${display.state.accelerated}`);
      frames.push({label,...actual});
    };
    const rgbRaw=gradient(40,25),rgb=pictureOf(rgbRaw),own=display({output:"2x"});
    let ownRenders=0;own.addEventListener("render",()=>ownRenders++);
    await own.setImage(rgbRaw);
    require(own.state.pictureKind==="rgb"&&own.state.activeRenderer==="crt-geom-deluxe"&&own.state.renderer==="auto"&&own.state.activePixelAspect==="square"&&own.state.hasC64Colors===null,"a picture in its own colors draws with CRT-Geom Deluxe");
    deluxeFrame(own,deluxeExpected(rgb,{output:"2x"}),"CRT-Geom Deluxe square-pixel picture");
    require(own.sourcePalette===null,"a picture in its own colors has no source palette");
    let count=ownRenders;own.updateSettings({brightness:150,saturation:20});require(ownRenders===count,"VICE's settings do not redraw a CRT-Geom Deluxe frame");
    own.updateSettings({crtGeomDeluxeHalation:0.2,crtGeomDeluxeCurvature:true});require(ownRenders===count+1,"CRT-Geom Deluxe's settings redraw it");
    deluxeFrame(own,deluxeExpected(rgb,{output:"2x",settings:own.state.settings}),"moved CRT-Geom Deluxe sliders, curved");
    own.setPixelAspect("snes");require(own.state.pixelAspect==="snes","pixel aspect preset");
    deluxeFrame(own,deluxeExpected(rgb,{output:"2x",settings:own.state.settings,pixelAspect:api.PIXEL_ASPECT_PRESETS.snes}),"SNES pixel aspect widens the window");
    require(own.readback().width===92,"SNES 40x25 at 2x is 92 wide");
    own.setAspectCorrection(false);deluxeFrame(own,deluxeExpected(rgb,{output:"2x",settings:own.state.settings,aspectCorrection:false}),"aspect correction off draws square pixels");
    own.setAspectCorrection(true);own.setPixelAspect(1.25);deluxeFrame(own,deluxeExpected(rgb,{output:"2x",settings:own.state.settings,pixelAspect:1.25}),"numeric pixel aspect");
    own.setRenderer("vice");require(own.state.activeRenderer==="vice","VICE draws a picture in its own colors on request");
    const viceRGB=api.renderVICE(rgb,{settings:api.viceSettings(own.state.settings),chipRevision:"vicii-normal",output:"2x",aspectCorrection:true,pixelAspect:1.25});
    frame(own,{...viceRGB,rgba:Array.from(viceRGB.rgba)},"VICE draws a picture in its own colors byte for byte");
    own.setMode("pixels");
    const ownPixels=api.renderRGBPixels(rgb,{...api.outputGeometry("2x",rgb,true,1.25),adjust:null});
    frame(own,{width:ownPixels.width,height:ownPixels.height,rgba:Array.from(ownPixels.rgba)},"VICE's Pixels mode shows a picture's own colors");
    own.setRenderer("crt-geom-deluxe");own.updateSettings({crtGeomDeluxeBrightness:1.2,crtGeomDeluxeSaturation:1.6});
    const adjusted=api.renderRGBPixels(rgb,{...api.outputGeometry("2x",rgb,true,1.25),adjust:api.colorAdjustment(api.crtGeomDeluxeSettings(own.state.settings))});
    frame(own,{width:adjusted.width,height:adjusted.height,rgba:Array.from(adjusted.rgba)},"CRT-Geom Deluxe's Pixels mode applies its color sliders");
    own.setMode("display");own.resetSettings();own.setPixelAspect("square");
    await reject(()=>own.setImage(rgbRaw,{mapping:[]}),"controller","invalidMapping","a mapping does not apply to a picture in its own colors");
    // C64 art takes a chosen pixel aspect in both renderers, and has the PAL C64's by default.
    own.setPixelAspect("snes");await own.setImage(raw);require(own.state.pictureKind==="c64"&&own.state.activeRenderer==="crt-geom-deluxe"&&own.state.activePixelAspect==="snes"&&own.state.hasC64Colors===true,"C64 art draws with the chosen renderer");
    deluxeFrame(own,deluxeExpected(accepted.indexedImage,{output:"2x",pixelAspect:api.PIXEL_ASPECT_PRESETS.snes}),"CRT-Geom Deluxe draws C64 art with a chosen pixel aspect");
    own.setRenderer("vice");
    const viceSNES=api.renderVICE(accepted.indexedImage,{settings:api.viceSettings(own.state.settings),chipRevision:"vicii-normal",output:"2x",aspectCorrection:true,pixelAspect:api.PIXEL_ASPECT_PRESETS.snes});
    frame(own,{...viceSNES,rgba:Array.from(viceSNES.rgba)},"VICE draws C64 art with a chosen pixel aspect");
    own.setRenderer("crt-geom-deluxe");own.setPixelAspect("auto");require(own.state.activePixelAspect==="c64","C64 art has the PAL C64's pixels by default");
    deluxeFrame(own,deluxeExpected(accepted.indexedImage,{output:"2x",pixelAspect:api.PIXEL_ASPECT_PRESETS.c64}),"CRT-Geom Deluxe draws C64 art with the PAL pixel aspect");
    own.setRenderer("auto");require(own.state.activeRenderer==="vice","auto draws C64 art with VICE");frame(own,expected(accepted,{output:"2x"}),"auto VICE frame");
    // A picture in its own colors from PNG bytes, and at two device pixels per point.
    const rgbPNG=new Uint8Array(await (await fetch("/Tests/CRTDisplayKitTests/Resources/CRTGeomDeluxe/rgb-40x25.png")).arrayBuffer());
    const retina=display({output:"3x",deviceScale:2,pixelAspect:"snes"});await retina.setImage(rgbPNG);
    const decodedRGB=(await api.decodePNG(rgbPNG)).image,rgbPicture=pictureOf({width:decodedRGB.width,height:decodedRGB.height,rgba:decodedRGB.rgba});
    require(retina.state.pictureKind==="rgb","PNG bytes in their own colors prepare as such");
    deluxeFrame(retina,deluxeExpected(rgbPicture,{output:"3x",pixelAspect:api.PIXEL_ASPECT_PRESETS.snes}),"device scale 2 reports the window at one pixel per point",
      deluxeExpected(rgbPicture,{output:"3x",pixelAspect:api.PIXEL_ASPECT_PRESETS.snes,deviceScale:2}));
    const c64PNG=new Uint8Array(await (await fetch("/Tests/CRTDisplayKitTests/Resources/CRTGeomDeluxe/c64-40x25.png")).arrayBuffer());
    await retina.setImage(c64PNG);require(retina.state.pictureKind==="c64"&&retina.state.activeRenderer==="vice","canonical PNG bytes prepare as C64 art");
    retina.dispose();own.dispose();
    // Animations: a GIF's frames share one mapping and play by their own durations in both modes, skipping missed frames
    // and whole plays; a finite animation ends on its last frame, and play starts it again.
    const {gif:writeGIF}=await import("/JavaScript/test/gif-writer.js");
    const canonical=api.CANONICAL_PALETTE.map(({r,g,b})=>(r<<16)|(g<<8)|b);
    const animated=writeGIF({width:7,height:5,palette:canonical,loop:0,frames:[i=>i%4,i=>i%8,i=>(i*7)%16].map((index,f)=>({width:7,height:5,indices:Array.from({length:35},(_,i)=>index(i)),delay:[4,6,2][f]}))});
    const movieAnimation=await api.prepareGIFAnimation(animated),acceptedFrames=movieAnimation.frames.map(f=>f.picture.preparedImport.accept());
    const movie=display({output:"2x"}),movieEvents=[];movie.addEventListener("render",e=>movieEvents.push(e.detail));
    await movie.setImage(animated);
    require(movie.state.sourceKind==="animation"&&movie.state.frameIndex===0&&movie.state.frameCount===3&&movie.state.ended===false&&movie.state.animating&&
      movie.state.pictureKind==="c64"&&movie.state.activeRenderer==="vice"&&movie.state.hasC64Colors===true&&movie.state.phase===null,"GIF bytes play as a C64 animation from its first frame");
    frame(movie,expected(acceptedFrames[0]),"animation frame 0");
    require(equal(movie.sourcePalette.map(c=>Array.from(c)),api.CANONICAL_PALETTE.map(c=>[c.r,c.g,c.b])),"the source palette covers the colors of every frame");
    require(equal(movie.sourceSize,{width:7,height:5}),"an animation's source size is its frames'");
    advance(39);require(movie.state.frameIndex===0,"a frame shows for its duration");
    advance(1);require(movie.state.frameIndex===1&&movieEvents.at(-1).reason==="frame"&&movieEvents.at(-1).state.frameIndex===1,"the next frame follows with a render notification");
    frame(movie,expected(acceptedFrames[1]),"animation frame 1");
    advance(80);require(movie.state.frameIndex===0,"missed frames are skipped");frame(movie,expected(acceptedFrames[0]),"a cached frame shows again");
    const movieRenders=movieEvents.length;advance(120*50+50);require(movie.state.frameIndex===1&&movieEvents.length===movieRenders+1,"whole missed plays are skipped without bursts");
    movie.pause();advance(1000);require(movie.state.frameIndex===1&&!movie.state.animating&&!movie.state.playing,"pause holds the frame");
    movie.play();advance(59);require(movie.state.frameIndex===1,"resume shows the held frame for its duration");advance(1);require(movie.state.frameIndex===2,"resume advances");
    movie.updateSettings({brightness:70});frame(movie,expected(acceptedFrames[2],{settings:movie.state.settings}),"a settings change redraws the shown frame");
    movie.setMode("pixels");require(movie.state.animating,"an animation plays in Pixels mode");frame(movie,pixelExpected(acceptedFrames[2],{settings:movie.state.settings}),"Pixels mode shows the frame's pixels");
    advance(20);require(movie.state.frameIndex===0,"Pixels mode follows the frames");frame(movie,pixelExpected(acceptedFrames[0],{settings:movie.state.settings}),"Pixels mode shows the next frame's pixels");
    movie.setMode("display");movie.resetSettings();
    // Stepping: a paused animation shows a chosen frame and holds it; playback continues from a chosen frame.
    movie.pause();const beforeStep=movieEvents.length;let stepChanges=0;const countStep=()=>stepChanges++;movie.addEventListener("statechange",countStep);
    movie.setFrameIndex(2);require(movie.state.frameIndex===2&&!movie.state.animating&&movieEvents.length===beforeStep+1&&movieEvents.at(-1).reason==="frame"&&movieEvents.at(-1).state.frameIndex===2&&stepChanges===1,
      "a paused animation shows a chosen frame with a render notification");
    frame(movie,expected(acceptedFrames[2]),"the chosen frame draws");
    advance(1000);require(movie.state.frameIndex===2,"a paused animation holds a chosen frame");
    movie.setFrameIndex(2);require(movieEvents.length===beforeStep+1&&stepChanges===1,"choosing the shown frame changes nothing");
    movie.setMode("pixels");movie.setFrameIndex(1);frame(movie,pixelExpected(acceptedFrames[1],{settings:movie.state.settings}),"Pixels mode shows a chosen frame");movie.setMode("display");
    frame(movie,expected(acceptedFrames[1]),"Display mode shows the frame chosen in Pixels mode");
    movie.play();advance(59);require(movie.state.frameIndex===1,"playback shows a chosen frame for its duration");advance(1);require(movie.state.frameIndex===2,"and continues from it");
    advance(10);movie.setFrameIndex(0);advance(39);require(movie.state.frameIndex===0,"choosing a frame while playing shows it for its whole duration");advance(1);require(movie.state.frameIndex===1,"and plays on");
    movie.removeEventListener("statechange",countStep);
    for(const bad of [-1,3,1.5,"1",Number.NaN,null])await reject(()=>movie.setFrameIndex(bad),"controller","invalidFrameIndex",`frame index ${String(bad)} is rejected`);
    require(movie.state.frameIndex===1,"a rejected frame index keeps the shown frame");
    await reject(()=>display({output:"2x"}).setFrameIndex(0),"controller","noAnimation","choosing a frame needs an animation");
    const offByOne=movieAnimation.frames[2].picture.preparedImport.sourceColors.map(sourceColor=>({sourceColor,targetIndex:(api.CANONICAL_PALETTE.findIndex(c=>c.r===sourceColor.r&&c.g===sourceColor.g&&c.b===sourceColor.b)+1)%16}));
    await movie.setImage(movieAnimation,{mapping:offByOne});
    const firstColors=movieAnimation.frames[0].picture.preparedImport.sourceColors.map(c=>c.r*65536+c.g*256+c.b);
    frame(movie,expected(movieAnimation.frames[0].picture.preparedImport.accept(offByOne.filter(m=>firstColors.includes(m.sourceColor.r*65536+m.sourceColor.g*256+m.sourceColor.b)))),"a caller's mapping applies to every frame");
    require(movie.state.frameIndex===0&&movie.state.animating,"a new animation starts from its first frame");
    await reject(()=>movie.setImage(movieAnimation,{mapping:offByOne.slice(1)}),"mapping","missingSourceColor","a mapping covers the colors of every frame");
    const twoFrames=loop=>writeGIF({width:2,height:1,palette:canonical,loop,frames:[{width:2,height:1,indices:[0,1],delay:2},{width:2,height:1,indices:[1,0],delay:2}]});
    const finite=display({output:"2x"});let finiteChanges=0;finite.addEventListener("statechange",()=>finiteChanges++);
    await finite.setImage(twoFrames());advance(20);require(finite.state.frameIndex===1,"a finite animation advances");
    const changesBefore=finiteChanges;advance(20);
    require(finite.state.ended===true&&!finite.state.animating&&finite.state.playing&&finite.state.frameIndex===1&&finiteChanges===changesBefore+1,"a GIF without a loop count plays once and ends on its last frame");
    advance(100);require(finite.state.frameIndex===1,"an ended animation holds its last frame");
    finite.play();require(finite.state.frameIndex===0&&finite.state.ended===false&&finite.state.animating,"play starts an ended animation again");
    await finite.setImage(twoFrames(1));advance(20);advance(20);require(finite.state.frameIndex===0&&!finite.state.ended,"a loop count of one plays twice");
    advance(20);advance(20);require(finite.state.ended&&finite.state.frameIndex===1,"and then ends");
    await finite.setImage(twoFrames(1));advance(1000);require(finite.state.ended&&finite.state.frameIndex===1,"a long wait ends a finite animation on its last frame");
    finite.pause();finite.play();require(finite.state.frameIndex===0&&finite.state.animating,"play after pause starts an ended animation again");
    await finite.setImage(twoFrames());advance(20);advance(20);require(finite.state.ended&&finite.state.frameIndex===1,"a finite animation ends before choosing a frame");
    finite.setFrameIndex(0);require(finite.state.frameIndex===0&&!finite.state.ended&&finite.state.animating,"choosing a frame of an ended animation plays on from it");
    advance(20);advance(20);require(finite.state.ended&&finite.state.frameIndex===1,"to its last frame, where it ends again");
    finite.pause();finite.setFrameIndex(1);require(finite.state.frameIndex===1&&!finite.state.ended&&!finite.state.animating,"a paused ended animation can show its last frame without ending");
    // Twenty colors across two frames: an animation in its own colors, through CRT-Geom Deluxe.
    const palette20=Array.from({length:20},(_,i)=>i*0x0b0d0f);
    const rgbGIF=writeGIF({width:8,height:3,palette:palette20,loop:0,frames:[0,4].map(offset=>({width:8,height:3,indices:Array.from({length:24},(_,i)=>(i+offset)%20),delay:5}))});
    const gifRGB=api.decodeGIF(rgbGIF),colorful=display({output:"2x"});await colorful.setImage(new Blob([rgbGIF]));
    require(colorful.state.sourceKind==="animation"&&colorful.state.pictureKind==="rgb"&&colorful.state.activeRenderer==="crt-geom-deluxe"&&colorful.state.hasC64Colors===null&&colorful.sourcePalette===null,
      "a GIF Blob in its own colors plays with CRT-Geom Deluxe");
    deluxeFrame(colorful,deluxeExpected({width:8,height:3,rgba:gifRGB.frames[0].rgba}),"CRT-Geom Deluxe draws an animation's first frame");
    advance(50);deluxeFrame(colorful,deluxeExpected({width:8,height:3,rgba:gifRGB.frames[1].rgba}),"CRT-Geom Deluxe draws an animation's next frame");
    await reject(()=>colorful.setImage(rgbGIF,{mapping:[]}),"controller","invalidMapping","a mapping does not apply to an animation in its own colors");
    const single=display({output:"2x"});await single.setImage(writeGIF({width:2,height:1,palette:canonical,frames:[{width:2,height:1,indices:[0,1]}]}));
    require(single.state.sourceKind==="still"&&single.state.frameIndex===null&&single.state.frameCount===null&&!single.state.animating,"a single-frame GIF is a still");
    await reject(()=>single.setFrameIndex(0),"controller","noAnimation","a still has no frames to choose");
    movie.dispose();finite.dispose();colorful.dispose();single.dispose();
    d.dispose();target.remove();
  } finally {for(const d of displays)d.dispose();window.requestAnimationFrame=raf;window.cancelAnimationFrame=caf;if(ownNow)Object.defineProperty(performance,"now",ownNow);else delete performance.now;}
  require(scheduled.size===0,"all controller-owned animation requests canceled");
  // Exercise the real browser clock too; deterministic clock tests establish boundary behavior above.
  const live=api.createDisplayController({output:"2x",phaseDurationMilliseconds:1});
  try {const pair=api.prepareRelatedPhases({phaseA:prep(raster(3,2)),phaseB:prep(raster(3,2,1))});let stop;const switched=new Promise(resolve=>{stop=event=>{if(event.detail.reason==="phase")resolve();};live.addEventListener("render",stop);});await live.setImage(pair);
    let timeout;try{await Promise.race([switched,new Promise((_,reject)=>timeout=setTimeout(()=>reject(Error("real playback did not advance")),2000))]);}finally{clearTimeout(timeout);live.removeEventListener("render",stop);}require(live.state.animating,"real requestAnimationFrame advances laced presentation");live.pause();require(!live.state.animating,"real playback pause cancels scheduling");
  } finally {live.dispose();}
  const webgl={vice:api.inspectVICEWebGL(),crtGeomDeluxe:api.inspectCRTGeomDeluxeWebGL()};
  return {checks,eventCounts,webgl,comparisons:await Promise.all(frames.map(async({rgba,...facts})=>({...facts,sha256:Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",Uint8Array.from(rgba)))).map(v=>v.toString(16).padStart(2,"0")).join("")})))};
}
