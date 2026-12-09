export async function runComponentChecks(api,component,fixtures,origin,corsOrigin,preUpgrade) {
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
  // VICE draws Display frames at the window's device pixel ratio, rounded, and reports them at one pixel per CSS pixel.
  const deviceScale=devicePixelRatio>1?Math.round(devicePixelRatio):1;
  // The renderer's settings for the component's public ones.
  const rendererSettings=settings=>api.controllerSettings(api.normalizeComponentSettings(settings));
  // The CPU renderer's Display frame for an accepted image: readback's pixels, and the canvas's device pixels.
  const expected=(image,settings={},output="3x",aspectCorrection=true)=>{
    const values=rendererSettings(settings);
    const options={settings:values,chipRevision:values.chipRevision,output,aspectCorrection};
    const frame=api.renderVICE(image.indexedImage,options);
    return Object.assign(frame,{device:deviceScale===1?frame:api.renderVICE(image.indexedImage,{...options,deviceScale})});
  };
  // Pixels mode: the accepted image's indices through VICE's CRT-off palette at VICE's window size.
  const pixelExpected=(image,settings={},output="3x",aspectCorrection=true)=>api.renderPixels(image.indexedImage,{
    palette:api.displayPalette(rendererSettings(settings)),
    ...api.viceOutputDimensions(output,image.indexedImage,aspectCorrection),
    transparentPixels:image.transparentPixelMask});
  // A Display frame's canvas holds device pixels at a device pixel ratio above one; Pixels mode's holds the readback.
  function expectFrame(element,wanted,label,device=wanted.device??wanted) {
    const actual=element.readback();
    check(actual.width===wanted.width&&actual.height===wanted.height&&equal(Array.from(actual.rgba),Array.from(wanted.rgba)),label);
    check(element.canvas.width===device.width&&element.canvas.height===device.height&&equal(frameBytes(element.canvas),Array.from(device.rgba)),label+" visible canvas");
    frames.push({label,width:actual.width,height:actual.height,rgba:actual.rgba});
  }
  // The visible frame as it stands: readback, and the canvas's pixels, which are device pixels in Display mode.
  const visible=element=>Object.assign(element.readback(),{device:{width:element.canvas.width,height:element.canvas.height,rgba:frameBytes(element.canvas)}});
  async function reject(promise,domain,code,label) {
    let error;try{await promise;}catch(value){error=value;}
    check(error instanceof Error&&error.domain===domain&&error.code===code,`${label}: ${error?.domain}/${error?.code}`);
    return error;
  }
  function create(attributes={}) {
    const element=document.createElement("crt-display");elements.push(element);
    for(const [name,value] of Object.entries(attributes))element.setAttribute(name,value);
    document.body.append(element);return element;
  }
  const originalDecode=Image.prototype.decode;
  let decodes=0;Image.prototype.decode=function(){decodes++;return originalDecode.call(this);};
  const activeURLs=new Set(),makeURL=URL.createObjectURL.bind(URL),revokeURL=URL.revokeObjectURL.bind(URL);
  URL.createObjectURL=blob=>{const url=makeURL(blob);activeURLs.add(url);return url;};
  URL.revokeObjectURL=url=>{activeURLs.delete(url);revokeURL(url);};
  try {
    check(customElements.get("crt-display")===component.CRTDisplayElement,"explicit component registration");
    check(component.registerCRTDisplay()===component.CRTDisplayElement,"repeat registration returns same constructor");
    const second=await import("/JavaScript/src/component.js?second-copy");
    check(second.CRTDisplayElement===component.CRTDisplayElement,"duplicate module copy reuses registered implementation");
    await preUpgrade.ready;elements.push(preUpgrade);
    expectFrame(preUpgrade,expected(accepted(raw()),{viceBrightness:61}),"pre-registration image/settings properties upgrade");
    check(!preUpgrade.shadowRoot.querySelector('[part="artwork"]'),"plain displays have no inspector trigger");
    const firstInspectable = create({inspector:"", alt:"First artwork", "vice-brightness":"80"});
    const secondInspectable = create({inspector:"", alt:"Second artwork"});
    const trigger = element => element.shadowRoot.querySelector('[part="artwork"]');
    const panel = element => element.shadowRoot.querySelector('[part="inspector"]');
    check(trigger(firstInspectable).disabled && panel(firstInspectable).hidden,"inspectors wait for a ready image and start closed");
    firstInspectable.image = raw();
    const longName = "A very long artwork filename that cannot fit on a single row of the floating inspector.png";
    secondInspectable.image = new File([bytes("canonical-indexed")], longName);
    await Promise.all([firstInspectable.ready, secondInspectable.ready]);
    const firstPanel = panel(firstInspectable);
    const secondPanel = panel(secondInspectable);
    trigger(firstInspectable).click();
    check(!firstPanel.hidden && trigger(firstInspectable).getAttribute("aria-expanded") === "true" &&
      getComputedStyle(trigger(firstInspectable)).cursor === "pointer", "the ready artwork opens its inspector from the pointer target");
    check(firstPanel.querySelector("#inspector-original").textContent === "7×5" &&
      firstPanel.querySelector("#inspector-rendered").textContent === `${firstInspectable.frameSize.width}×${firstInspectable.frameSize.height}` &&
      firstPanel.querySelectorAll(".palette-swatch").length === 16, "the inspector reads source geometry, CSS frame geometry, and palette");
    const filename = firstPanel.querySelector(".inspector-filename");
    check(filename.textContent === "First artwork" && !firstPanel.querySelector(".inspector-grip"),
      "the filename row replaces the drag handle and uses artwork text for unnamed inputs");
    const glyphs = [...firstPanel.querySelectorAll(".inspector-control svg")];
    check(glyphs.length === 3 && glyphs.every(glyph => getComputedStyle(glyph).fill === "rgb(255, 255, 255)"),
      "all three calibration glyphs are white");
    const slider = firstPanel.querySelector("#brightness");
    slider.value = "145";
    slider.dispatchEvent(new Event("input"));
    check(firstInspectable.viceBrightness === 145 && secondInspectable.viceBrightness === 100 &&
      slider.getAttribute("aria-valuetext") === "145%", "calibration updates only the selected image and its readout");
    trigger(secondInspectable).click();
    check(firstPanel.hidden && !secondPanel.hidden && secondPanel.querySelector("#brightness").value === "100",
      "switching images closes the old panel and shows the new image's settings");
    const longFilename = secondPanel.querySelector(".inspector-filename");
    const titleStyle = getComputedStyle(longFilename);
    check(longFilename.textContent === longName && longFilename.title === longName &&
      longFilename.scrollWidth > longFilename.clientWidth && titleStyle.whiteSpace === "nowrap" &&
      titleStyle.textOverflow === "ellipsis", "long File names display on one line with the full filename in the tooltip");
    trigger(firstInspectable).click();
    check(secondPanel.hidden && slider.value === "145", "returning to an image preserves its settings");
    if (matchMedia("(min-width: 48rem) and (min-height: 32rem)").matches) {
      const left = Number.parseFloat(firstPanel.style.left);
      filename.dispatchEvent(new KeyboardEvent("keydown", {key:"ArrowRight"}));
      check(Number.parseFloat(firstPanel.style.left) === left + 8, "the floating inspector can be moved from the filename row");
      const spacer = document.createElement("div");
      spacer.style.height = "200vh";
      document.body.append(spacer);
      const start = scrollY;
      const bounds = trigger(firstInspectable).getBoundingClientRect();
      const aboveThreshold = Math.floor(start + bounds.bottom - bounds.height * 0.6);
      const belowThreshold = Math.ceil(start + bounds.bottom - bounds.height * 0.4);
      const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
      const waitFor = async (condition, label) => {
        for (let attempt = 0; attempt < 30 && !condition(); attempt++) await frame();
        check(condition(), label);
      };
      try {
        scrollTo(0, aboveThreshold);
        await frame();
        await frame();
        check(!firstPanel.hidden && !firstPanel.inert, "the inspector stays visible above the artwork visibility threshold");
        scrollTo(0, belowThreshold);
        if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
          await waitFor(() => firstPanel.inert, "the inspector starts fading below 50% artwork visibility");
          check(firstPanel.getAnimations().some(animation => animation.effect.getKeyframes().at(-1).opacity === "0"),
            "scroll dismissal fades the panel to zero opacity");
          scrollTo(0, aboveThreshold);
          await waitFor(() => !firstPanel.inert && !firstPanel.hidden, "returning above the threshold cancels an in-progress fade");
          scrollTo(0, belowThreshold);
        }
        await waitFor(() => firstPanel.hidden, "less than 50% artwork visibility hides even a moved inspector");
        check(trigger(firstInspectable).getAttribute("aria-expanded") === "true", "scrolling away retains the open state");
        scrollTo(0, aboveThreshold);
        await waitFor(() => !firstPanel.hidden, "the open inspector returns above the visibility threshold");
        check(Number.parseFloat(firstPanel.style.left) === left + 8, "the panel retains its drag position when it returns");

        scrollTo(0, start + innerHeight);
        await waitFor(() => firstPanel.hidden, "the inspector can be dismissed while its artwork is offscreen");
        document.dispatchEvent(new KeyboardEvent("keydown", {key:"Escape", cancelable:true}));
        scrollTo(0, start);
        await frame();
        await frame();
        check(firstPanel.hidden && trigger(firstInspectable).getAttribute("aria-expanded") === "false",
          "an explicitly dismissed inspector stays closed on return");
        trigger(firstInspectable).click();
        filename.dispatchEvent(new KeyboardEvent("keydown", {key:"ArrowRight"}));
      } finally {
        spacer.remove();
        scrollTo(0, start);
      }
      filename.dispatchEvent(new KeyboardEvent("keydown", {key:"Home"}));
      check(Number.parseFloat(firstPanel.style.left) === left, "Home restores the inspector beside the active artwork");
    }
    const original = document.createElement("img");
    original.slot = "original";
    original.src = "/fixtures/canonical-indexed%2Epng?version=1";
    firstInspectable.append(original);
    await original.decode();
    firstInspectable.setAttribute("original-view", "");
    check(getComputedStyle(firstInspectable.canvas).display === "none" && original.getBoundingClientRect().width > 0 &&
      trigger(firstInspectable).title === "Click for image details" && firstPanel.dataset.view === "original" &&
      filename.textContent === "canonical-indexed.png" &&
      firstPanel.querySelector("#inspector-palette-kind").textContent === "Source" &&
      getComputedStyle(firstPanel.querySelector(".inspector-controls")).display === "none", "Original shows the caller's image and source palette without calibration controls");
    firstInspectable.removeAttribute("original-view");
    check(getComputedStyle(firstInspectable.canvas).display !== "none" &&
      firstPanel.querySelector("#inspector-palette-kind").textContent === "Normalized", "returning to CRT restores its view and palette");
    firstPanel.querySelector("#inspector-crt").click();
    check(firstInspectable.mode === "pixels" && secondInspectable.mode === "display" &&
      firstPanel.querySelector("#inspector-crt").textContent === "Turn on CRT", "CRT mode is also per image");
    firstPanel.querySelector("#inspector-reset").click();
    check(firstInspectable.viceBrightness === 80 && firstInspectable.mode === "pixels", "Reset restores the image's initial calibration and retains its mode");
    const close = firstPanel.querySelector(".inspector-close");
    firstPanel.querySelector("#inspector-reset").focus();
    close.click();
    for (const animation of firstPanel.getAnimations()) animation.finish();
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    check(firstPanel.hidden && firstInspectable.shadowRoot.activeElement === trigger(firstInspectable),
      "closing the inspector returns focus to the artwork");
    trigger(secondInspectable).click();
    document.dispatchEvent(new KeyboardEvent("keydown", {key:"Escape", cancelable:true}));
    for (const animation of secondPanel.getAnimations()) animation.finish();
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    check(secondPanel.hidden, "Escape closes the active inspector");
    firstInspectable.removeAttribute("inspector");
    check(!trigger(firstInspectable) && firstInspectable.canvas.parentNode === firstInspectable.shadowRoot,
      "removing the opt-in restores the plain canvas");
    firstInspectable.remove();
    secondInspectable.remove();
    // A picture in its own colors: the inspector has no sixteen-color palette, and its sliders are CRT-Geom Deluxe's.
    {
      const gradient=(width,height)=>({width,height,rgba:Uint8Array.from(Array.from({length:width*height},(_,i)=>{const x=i%width,y=Math.floor(i/width);return [(x*6)&255,(y*10)&255,((x+y)*13)&255,255];}).flat())});
      const own=create({inspector:"","pixel-aspect":"snes"});own.image=gradient(40,25);await own.ready;
      check(own.canvas.getAttribute("aria-label")==="Artwork","a picture in its own colors without alt text is labeled as artwork");
      trigger(own).click();const ownPanel=panel(own),brightness=ownPanel.querySelector("#brightness");
      check(ownPanel.querySelector(".palette").hidden&&brightness.name==="crtGeomDeluxeBrightness"&&brightness.min==="0.1"&&brightness.max==="2"&&
        ownPanel.querySelector("#saturation").max==="4"&&ownPanel.querySelector("output").textContent==="1.00","the inspector shows CRT-Geom Deluxe's color sliders without a palette");
      check(ownPanel.querySelector("#inspector-aspect").textContent==="True"&&ownPanel.querySelector("#inspector-aspect").title==="True Aspect (SNES pixels)","the inspector names the picture's pixel aspect");
      brightness.value="1.2";brightness.dispatchEvent(new Event("input"));
      check(own.crtGeomDeluxeBrightness===1.2&&own.viceBrightness===100&&brightness.getAttribute("aria-valuetext")==="1.20","CRT-Geom Deluxe's brightness slider sets its own setting");
      own.renderer="vice";
      check(brightness.name==="viceBrightness"&&brightness.max==="200"&&ownPanel.querySelector(".palette").hidden,"choosing VICE switches the sliders to VICE's");
      ownPanel.querySelector("#inspector-reset").click();check(own.crtGeomDeluxeBrightness===1.2&&own.viceBrightness===100,"Reset restores the drawing renderer's sliders");
      own.remove();
    }
    const e=create({alt:"Spectrum through VICE",id:"display-one",class:"artwork"});
    const events=[];for(const type of ["loading","ready","error","render"])e.addEventListener(type,event=>events.push({type,...event.detail}));
    const early=e.ready;e.image=raw();await early;
    check(e.state.status==="ready"&&e.getAttribute("aria-busy")==="false","first readiness and busy state");
    check(events.some(x=>x.type==="loading")&&events.some(x=>x.type==="ready")&&events.some(x=>x.type==="render"&&x.reason==="source"),"source lifecycle events");
    check(events.filter(x=>x.type==="ready"||x.type==="render").every(x=>x.state.output==="3x"),"ready and render events expose the short default output name");
    check(e.canvas.getAttribute("aria-label")==="Spectrum through VICE"&&e.canvas.getAttribute("role")==="img","accessible canvas alt label");
    check(e.id==="display-one"&&e.className==="artwork"&&e.shadowRoot.querySelector('[part="status"]').hidden,"ordinary host attributes and status parts");
    expectFrame(e,expected(accepted(raw())),"default component/renderer parity");
    check(e.renderer==="auto"&&e.pixelAspect==="square"&&e.state.display.renderer==="auto"&&e.state.display.activeRenderer==="vice"&&e.state.display.pictureKind==="c64",
      "C64 art draws with VICE by default");
    const config={viceBrightness:64,viceContrast:86,viceSaturation:73,viceTint:4.5,viceGamma:1.8,viceBlur:20,viceScanlineShade:40,
      viceOddLineOffset:10,viceUOnlyDelayLine:true,chipRevision:"vicii-first"};
    e.settings=config;e.output="2x";
    expectFrame(e,expected(accepted(raw()),config,"2x"),"full settings property and output parity");
    check(e.getAttribute("vice-u-only-delay-line")==="true"&&e.getAttribute("chip-revision")==="vicii-first"&&e.getAttribute("vice-contrast")==="86","settings reflect documented attributes");
    e.setAttribute("vice-u-only-delay-line","false");check(e.viceUOnlyDelayLine===false,"false boolean attribute disables setting");
    e.setAttribute("vice-u-only-delay-line","");check(e.viceUOnlyDelayLine===true,"bare boolean attribute enables setting");
    e.removeAttribute("vice-brightness");check(e.viceBrightness===100,"removed numeric attribute restores default");
    e.removeAttribute("vice-u-only-delay-line");check(e.viceUOnlyDelayLine===false,"removed boolean attribute restores default");
    e.removeAttribute("vice-odd-line-offset");check(e.viceOddLineOffset===-12.5,"removing the odd-line offset restores VICE's default");
    e.removeAttribute("chip-revision");check(e.chipRevision==="vicii-normal","removing the chip revision restores the later revisions");
    expectFrame(e,expected(accepted(raw()),e.settings,"2x"),"attribute changes reach the renderer");
    const before=visible(e),validSettings=e.settings,errorCount=events.filter(x=>x.type==="error").length;
    e.setAttribute("vice-brightness","invalid");
    check(events.filter(x=>x.type==="error").length===errorCount+1&&e.state.error.code==="invalidAttribute","invalid attribute reports structured event");
    expectFrame(e,before,"invalid attribute preserves canvas");check(equal(e.settings,validSettings),"invalid attribute preserves valid configuration");
    check(!e.shadowRoot.querySelector('[part="status"]').hidden,"error fallback is visible");
    e.viceBrightness=57;check(e.state.status==="ready","valid correction clears parameter error");
    const ignored=e.readback(),ignoredErrors=events.filter(x=>x.type==="error").length;
    e.setAttribute("colodore-brightness","10");
    check(e.state.status==="ready"&&events.filter(x=>x.type==="error").length===ignoredErrors&&equal(Array.from(e.readback().rgba),Array.from(ignored.rgba))&&!("colodoreBrightness" in e),
      "Colodore's attributes are ignored");
    e.removeAttribute("colodore-brightness");
    e.setAttribute("renderer","colodore");
    check(e.state.error?.code==="invalidAttribute"&&e.renderer==="auto"&&equal(Array.from(e.readback().rgba),Array.from(ignored.rgba)),"the renderer attribute rejects Colodore and keeps the frame");
    e.removeAttribute("renderer");
    await reject((async()=>{e.settings={viceBrightness:201};})(),"component","invalidSettings","invalid settings property rejects");
    await reject((async()=>{e.settings={brightness:58};})(),"component","invalidSettings","former unprefixed settings names are rejected");
    await reject((async()=>{e.settings={colodoreBrightness:58};})(),"component","invalidSettings","Colodore's settings are rejected");
    e.settings=config;
    e.settings={viceBrightness:58};
    check(e.viceContrast===125&&e.viceUOnlyDelayLine===false&&e.viceTint===0&&e.chipRevision==="vicii-normal",
      "settings property replaces omitted settings with defaults");
    e.alt="";check(e.canvas.getAttribute("aria-hidden")==="true"&&!e.canvas.hasAttribute("aria-label"),"empty alt marks output decorative");
    e.alt="Restored label";
    const nativePNG=await api.preparePNG(bytes("canonical-indexed"));
    const srcOnly=create({src:"/fixtures/canonical-indexed.png"});await srcOnly.ready;
    check(equal(srcOnly.settings,api.DEFAULT_COMPONENT_SETTINGS)&&srcOnly.output==="3x"&&srcOnly.mode==="display"&&srcOnly.aspectCorrection===true&&srcOnly.playing===true,
      "src-only markup uses all public display defaults");
    expectFrame(srcOnly,expected(nativePNG.accept()),"src-only markup renders with default parameters");
    const outputEvents=[];srcOnly.addEventListener("render",event=>outputEvents.push(event.detail));
    srcOnly.output="2x";
    check(srcOnly.output==="2x"&&srcOnly.getAttribute("output")==="2x"&&srcOnly.state.display.output==="2x"&&outputEvents.at(-1).state.output==="2x","2x property reflects into markup, state, and render events");
    expectFrame(srcOnly,expected(nativePNG.accept(),{},"2x"),"2x property renders VICE's window at double size");
    srcOnly.setAttribute("output","3x");
    check(srcOnly.output==="3x"&&srcOnly.state.display.output==="3x"&&outputEvents.at(-1).state.output==="3x","3x markup updates property, state, and render events");
    expectFrame(srcOnly,expected(nativePNG.accept()),"3x attribute retains corrected rendering");
    srcOnly.output="2x";srcOnly.removeAttribute("output");
    check(srcOnly.output==="3x"&&srcOnly.state.display.output==="3x","removing output restores the 3x default");
    expectFrame(srcOnly,expected(nativePNG.accept()),"removed output restores default rendering");
    const pixelView=create({mode:"pixels"});pixelView.image=raw();await pixelView.ready;
    const pixelSource=accepted(raw()),canonicalPixels=pixelSource.canonicalPreview();
    check(pixelView.output==="3x"&&pixelView.state.display.output==="3x","Pixels markup uses the shared 3x default");
    // VICE's factory settings draw the canonical colors with the CRT filter off.
    check(equal(paletteRows(pixelView.displayPalette),api.CANONICAL_PALETTE.map(c=>[c.r,c.g,c.b])),"the default displayPalette is the canonical palette");
    expectFrame(pixelView,pixelExpected(pixelSource),"Pixels default readback and canvas are exact corrected 3x");
    // The source's own colors by index: two off-canonical colors, the other fourteen indices unused.
    const sourceRows=(...images)=>{
      const rows=Array(16).fill(null);
      for(const image of images)for(const {sourceColor:c,targetIndex} of image.acceptedMappings)rows[targetIndex]??=[c.r,c.g,c.b];
      return rows;
    };
    const paletteSlots=palette=>Array.from(palette,rgb=>rgb&&Array.from(rgb));
    check(equal(paletteSlots(pixelView.sourcePalette),sourceRows(pixelSource))&&pixelView.sourcePalette.every(Boolean),
      "sourcePalette gives every index a canonical image uses its source color");
    const offCanonical={width:3,height:1,rgba:Uint8Array.of(3,4,5,255,250,251,252,255,3,4,5,255)};
    const offView=create({mode:"pixels"});offView.image=offCanonical;await offView.ready;
    const offRows=sourceRows(accepted(offCanonical));
    check(equal(paletteSlots(offView.sourcePalette),offRows)&&offRows.filter(Boolean).length===2
      &&offRows.some(rgb=>equal(rgb,[3,4,5]))&&offRows.some(rgb=>equal(rgb,[250,251,252])),
      "sourcePalette keeps the source's own colors at their mapped indices and null elsewhere");
    offView.sourcePalette[offRows.findIndex(Boolean)].fill(0);
    check(equal(paletteSlots(offView.sourcePalette),offRows),"sourcePalette snapshots do not change subsequent results");
    pixelView.output="2x";
    expectFrame(pixelView,pixelExpected(pixelSource,{},"2x"),"Pixels output property selects exact corrected 2x");
    pixelView.setAttribute("output","3x");
    expectFrame(pixelView,pixelExpected(pixelSource),"Pixels output attribute selects exact corrected 3x");
    pixelView.output="2x";pixelView.removeAttribute("output");
    expectFrame(pixelView,pixelExpected(pixelSource),"Pixels removed output restores 3x");
    pixelView.output="2x";
    const defaultPixels=pixelView.readback();
    for(const settings of [{viceBrightness:67},{viceContrast:73},{viceSaturation:25},{viceTint:10},{viceGamma:2},{chipRevision:"vicii-first"}]){
      pixelView.settings=settings;
      expectFrame(pixelView,pixelExpected(pixelSource,pixelView.settings,"2x"),`Pixels palette control ${Object.keys(settings)[0]} matches VICE's palette`);
      check(!equal(Array.from(pixelView.readback().rgba),Array.from(defaultPixels.rgba)),"palette control changes visible Pixels colors");
    }
    pixelView.settings={viceBrightness:64,viceContrast:87,viceSaturation:32,viceBlur:90,chipRevision:"vicii-first"};
    expectFrame(pixelView,pixelExpected(pixelSource,pixelView.settings,"2x"),"Pixels uses adjusted palette colors at corrected 2x");
    check(equal(paletteRows(pixelView.displayPalette),paletteRows(api.displayPalette(rendererSettings(pixelView.settings)))),
      "displayPalette exposes all calibrated colors in index order");
    const adjustedPixels=pixelView.readback();
    pixelView.viceBlur=0;pixelView.viceScanlineShade=10;pixelView.viceOddLineOffset=30;pixelView.viceUOnlyDelayLine=true;
    expectFrame(pixelView,adjustedPixels,"Pixels ignores spatial CRT controls while keeping palette adjustments");
    const pixelPNG=(await api.decodePNG(await pixelView.exportRenderedPNG())).image;
    check(equal([pixelPNG.width,pixelPNG.height],[adjustedPixels.width,adjustedPixels.height])&&equal(Array.from(pixelPNG.rgba),Array.from(pixelView.readback().rgba)),"Pixels rendered PNG has the selected scale and exact pixels");
    const indexedPixels=(await api.decodePNG(await pixelView.exportIndexedPNG())).image;
    check(indexedPixels.width===7&&indexedPixels.height===5&&equal(Array.from(indexedPixels.rgba),Array.from(canonicalPixels.rgba)),"Pixels indexed PNG retains source dimensions and canonical colors");
    pixelView.remove();document.body.append(pixelView);await pixelView.ready;
    expectFrame(pixelView,pixelExpected(pixelSource,pixelView.settings,"2x"),"Pixels reconnect retains scale and palette adjustments");
    pixelView.mode="display";
    expectFrame(pixelView,expected(pixelSource,pixelView.settings,"2x"),"Display restores corrected 2x geometry and picture controls");
    pixelView.mode="pixels";
    expectFrame(pixelView,pixelExpected(pixelSource,pixelView.settings,"2x"),"Pixels restores corrected 2x geometry with retained palette adjustments");
    pixelView.settings={};expectFrame(pixelView,pixelExpected(pixelSource,{},"2x"),"Pixels reset restores canonical palette without changing scale");
    const aspectEvents=[],aspectDecodeStart=decodes;
    pixelView.addEventListener("render",event=>aspectEvents.push(event.detail));
    pixelView.settings={viceBrightness:64,viceContrast:87,viceSaturation:32};
    for(const aspectCorrection of [false,true]) for(const output of ["2x","3x"]) {
      pixelView.output=output;pixelView.aspectCorrection=aspectCorrection;
      check(pixelView.getAttribute("aspect-correction")===String(aspectCorrection)&&pixelView.state.display.aspectCorrection===aspectCorrection,"aspect property reflects into markup and state");
      expectFrame(pixelView,pixelExpected(pixelSource,pixelView.settings,output,aspectCorrection),`Pixels property aspect=${aspectCorrection} ${output}`);
      const size=pixelView.frameSize,paletteSettings=pixelView.settings;
      pixelView.mode="display";
      expectFrame(pixelView,expected(pixelSource,paletteSettings,output,aspectCorrection),`Display property aspect=${aspectCorrection} ${output}`);
      check(equal(size,pixelView.frameSize)&&equal(pixelView.settings,paletteSettings),"switching modes preserves dimensions and palette controls");
      pixelView.mode="pixels";
    }
    check(aspectEvents.some(event=>event.reason==="aspectCorrection"&&event.state.aspectCorrection===false),"aspect changes emit render events with the current setting");
    pixelView.output="2x";pixelView.setAttribute("aspect-correction","false");
    expectFrame(pixelView,pixelExpected(pixelSource,pixelView.settings,"2x",false),"false aspect attribute selects square geometry");
    pixelView.remove();document.body.append(pixelView);await pixelView.ready;
    expectFrame(pixelView,pixelExpected(pixelSource,pixelView.settings,"2x",false),"reconnection retains square geometry and palette settings");
    pixelView.setAttribute("aspect-correction","");check(pixelView.aspectCorrection===true,"bare aspect attribute enables correction");
    pixelView.aspectCorrection=false;pixelView.removeAttribute("aspect-correction");
    expectFrame(pixelView,pixelExpected(pixelSource,pixelView.settings,"2x"),"removed aspect attribute restores corrected geometry");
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
    e.viceBrightness=62;e.output="3x";e.chipRevision="vicii-first";
    check(decodes===sourceDecodeStart+1,"attribute updates do not decode source again");
    expectFrame(e,expected(nativePNG.accept(),e.settings,e.output),"PNG component/renderer parity");
    const exported=await api.decodePNG(await e.exportRenderedPNG());
    check(equal(Array.from(exported.image.rgba),Array.from(e.readback().rgba)),"component rendered export pixels");
    const indexed=await api.decodePNG(await e.exportIndexedPNG());
    check(equal(Array.from(indexed.image.rgba),Array.from(nativePNG.accept().canonicalPreview().rgba)),"component indexed export pixels");
    const bounded=e.readback();e.image={width:17000,height:1,rgba:new Uint8Array(17000*4)};
    await reject(e.ready,"preparation","imageTooLarge","raw source bounds before snapshot allocation");
    check(equal(Array.from(e.readback().rgba),Array.from(bounded.rgba)),"oversized decoded source preserves prior output");
    const resize=create({style:"width:900px",alt:"Responsive image"});resize.image=raw();await resize.ready;
    const parent=document.createElement("div");parent.style.width="120px";document.body.append(parent);parent.append(resize);
    await resize.ready;check(resize.canvas.getBoundingClientRect().width<=120.1&&resize.canvas.width===expected(accepted(raw())).device.width,"responsive CSS keeps intrinsic pixels");
    expectFrame(resize,expected(accepted(raw())),"CSS sizing does not change intrinsic frame");parent.remove();
    const fallback=create();const content=document.createElement("span");content.slot="fallback";content.textContent="Page-owned fallback";fallback.append(content);
    check(fallback.shadowRoot.querySelector("slot").assignedElements()[0]===content,"custom fallback slot stays page-owned");
    // Source replacement and URL loading use normal browser fetch.
    const url=create({src:"/fixtures/canonical-indexed.png","vice-brightness":"60",output:"2x"});await url.ready;
    expectFrame(url,expected(nativePNG.accept(),{viceBrightness:60},"2x"),"relative src URL pipeline");
    const urlFrame=visible(url);url.src="/fixtures/missing.png";
    const http=await reject(url.ready,"component","httpError","HTTP failure readiness");
    check(http.details.status===404&&url.state.status==="error","HTTP error status and fallback");expectFrame(url,urlFrame,"HTTP failure keeps previous picture");
    url.src="/fixtures/not-a-png.png";await reject(url.ready,"pngMetadata","invalidSignature","PNG header failure readiness");expectFrame(url,urlFrame,"decode failure keeps previous picture");
    url.src="/fixtures/seventeen-colors.png";await url.ready;
    check(url.state.display.pictureKind==="rgb"&&url.state.display.activeRenderer==="crt-geom-deluxe"&&url.canvas.getAttribute("aria-label")==="Artwork",
      "seventeen colors draw in their own colors with CRT-Geom Deluxe");
    url.src=corsOrigin+"/fixtures/canonical-indexed.png";await reject(url.ready,"component","sourceLoadFailed","normal cross-origin CORS failure");
    url.src="/fixtures/slow.png?latest-parameters";const slowReady=url.ready;check(url.getAttribute("aria-busy")==="true","URL loading exposes busy state");
    url.settings={viceBrightness:67,viceScanlineShade:20};url.output="3x";await slowReady;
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
    const owned=document.createElement("crt-display");elements.push(owned);const ownedBytes=bytes("canonical-indexed");owned.image=ownedBytes;ownedBytes.fill(0);
    const getterBytes=owned.image;getterBytes.fill(0);document.body.append(owned);await owned.ready;
    expectFrame(owned,expected(nativePNG.accept()),"disconnected assignment snapshots source and getter bytes");
    const phaseRaw=shift=>({width:8,height:4,rgba:Uint8Array.from(Array.from({length:32},(_,i)=>{
      const c=api.CANONICAL_PALETTE[Math.floor(((i%8)+shift)/2)+Math.floor(i/8)*3];return[c.r,c.g,c.b,255];
    }).flat())});
    for (const shift of [0,1]) phaseSourceURLs.push(makeURL(await api.encodeIndexedPNG(accepted(phaseRaw(shift)))));
    const [pngA,pngB]=await Promise.all(phaseSourceURLs.map(async url=>api.preparePNG(await (await fetch(url)).blob())));
    const declarativePair=api.prepareRelatedPhases({phaseA:pngA,phaseB:pngB,evenColumnPhase:"phaseA"}).accept();
    const declarative=create({"src-a":phaseSourceURLs[0],"src-b":phaseSourceURLs[1],playing:"false",output:"2x"});
    await declarative.ready;
    check(declarative.srcA===phaseSourceURLs[0]&&declarative.srcB===phaseSourceURLs[1]&&declarative.evenColumnPhase==="auto","phase URL properties reflect declarative attributes");
    check(equal(paletteSlots(declarative.sourcePalette),sourceRows(declarativePair.intent,declarativePair.phaseA,declarativePair.phaseB))
      &&declarative.sourcePalette.includes(null),"a laced pair's sourcePalette covers both phases and the intent");
    expectFrame(declarative,expected(declarativePair.phaseA,{},"2x"),"declarative pair automatic alignment and phase A");
    declarative.mode="pixels";
    expectFrame(declarative,pixelExpected(declarativePair.intent,{},"2x"),"declarative pair reconstructs detected intent");
    for(const output of ["2x","3x"]){
      declarative.output=output;expectFrame(declarative,pixelExpected(declarativePair.intent,{},output),`declarative reconstructed intent ${output}`);
      check(!declarative.state.display.animating&&declarative.state.display.output===output,"scaled reconstructed component stays static with selected output");
      for(const aspectCorrection of [false,true]) {
        declarative.aspectCorrection=aspectCorrection;
        expectFrame(declarative,pixelExpected(declarativePair.intent,{},output,aspectCorrection),`laced intent aspect=${aspectCorrection} ${output}`);
        const size=declarative.frameSize;
        declarative.mode="display";
        expectFrame(declarative,expected(declarativePair.phaseA,{},output,aspectCorrection),`laced phase aspect=${aspectCorrection} ${output}`);
        check(equal(size,declarative.frameSize),"laced mode switch preserves the selected aspect geometry");
        declarative.mode="pixels";
      }
    }
    declarative.output="2x";
    const pairDecodeCount=decodes;declarative.viceBrightness=63;declarative.mode="display";
    check(decodes===pairDecodeCount,"pair settings do not decode either phase again");
    declarative.remove();document.body.append(declarative);await declarative.ready;
    check(decodes===pairDecodeCount,"pair reconnect reuses both prepared phases");
    expectFrame(declarative,expected(declarativePair.phaseA,{viceBrightness:63},"2x"),"declarative pair reconnect parity");
    declarative.evenColumnPhase="phaseB";await declarative.ready;declarative.mode="pixels";
    const reversedPair=api.prepareRelatedPhases({phaseA:pngA,phaseB:pngB,evenColumnPhase:"phaseB"}).accept();
    expectFrame(declarative,pixelExpected(reversedPair.intent,declarative.settings,"2x"),"explicit phase role replaces automatic alignment and retains palette controls");
    await reject((async()=>{declarative.evenColumnPhase="invalid";})(),"component","invalidAttribute","invalid role property rejects");
    check(declarative.evenColumnPhase==="phaseB","invalid role preserves last valid role");
    declarative.evenColumnPhase=null;await declarative.ready;declarative.mode="display";
    const heldPair=visible(declarative);declarative.srcB=null;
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
    expectFrame(declarative,expected(accepted(raw()),{viceBrightness:63},"2x"),"superseded pair cannot publish over image");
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
      const inline = create({inspector:""});
      iframe.contentDocument.body.append(iframe.contentDocument.adoptNode(inline));
      inline.image = raw();
      await inline.ready;
      trigger(inline).click();
      const inlinePanel = panel(inline);
      check(!inlinePanel.hidden && !inlinePanel.hasAttribute("popover") &&
        inlinePanel.getBoundingClientRect().top >= trigger(inline).getBoundingClientRect().bottom,
        "a narrow document puts the inspector below the artwork in its own document");
      inline.remove();
      const adopted=iframe.contentDocument.adoptNode(detachable);iframe.contentDocument.body.append(adopted);await adopted.ready;
      check(adopted.canvas instanceof iframe.contentWindow.HTMLCanvasElement,"adoption recreates output in new document realm");
      expectFrame(adopted,expected(nativePNG.accept()),"adopted component output parity");
      const relative=create({src:"../../fixtures/canonical-indexed.png",output:"2x"});await relative.ready;
      const base=iframe.contentDocument.createElement("base");base.href=origin+"/alt/first/deep/";iframe.contentDocument.head.append(base);
      iframe.contentDocument.body.append(iframe.contentDocument.adoptNode(relative));await relative.ready;
      const alternate=(await api.preparePNG(bytes("canonical-truecolor"))).accept();
      expectFrame(relative,expected(alternate,{},"2x"),"adopted relative URL resolves against new document base");relative.remove();
      const relativePair=create({"src-a":"../../fixtures/canonical-indexed.png","src-b":"../../fixtures/canonical-indexed.png",
        "even-column-phase":"phaseA",playing:"false",output:"2x"});await relativePair.ready;
      iframe.contentDocument.body.append(iframe.contentDocument.adoptNode(relativePair));await relativePair.ready;
      expectFrame(relativePair,expected(alternate,{},"2x"),"adopted phase URLs resolve against new document base");relativePair.remove();
      document.body.append(document.adoptNode(adopted));await adopted.ready;
      check(adopted.canvas instanceof HTMLCanvasElement,"readoption restores parent realm");
    } finally {iframe.remove();}
    // The component's frames must equal the Swift renderer's pinned outputs, through URL loading and import.
    const resources="/Tests/CRTDisplayKitTests/Resources/";
    const vectors=await (await fetch(resources+"VICE/renderer-vectors.json")).json();
    const vector=(image,output,model="8565",scale)=>vectors.outputs.find(v=>v.image===image&&v.output===output&&v.settings.model===model&&v.deviceScale===scale);
    const sha=async rgba=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",rgba))).map(value=>value.toString(16).padStart(2,"0")).join("");
    const viceDevice=(element,image,scale=deviceScale)=>{
      const settings=api.controllerSettings(element.settings);
      return api.renderVICE(image,{settings,chipRevision:settings.chipRevision,output:element.output,aspectCorrection:element.aspectCorrection,deviceScale:scale});
    };
    async function expectVector(element,wanted,label,image){
      const actual=element.readback();
      check(actual.width===wanted.width&&actual.height===wanted.height&&await sha(actual.rgba)===wanted.sha256,label);
      check(equal(element.frameSize,{width:actual.width,height:actual.height})&&Object.isFrozen(element.frameSize),label+" frameSize is the readback size");
      const device=deviceScale===1?actual:viceDevice(element,image);
      const canvasBytes=frameBytes(element.canvas),mismatch=canvasBytes.findIndex((value,i)=>value!==device.rgba[i]);
      check(element.canvas.width===wanted.width*deviceScale&&element.canvas.height===wanted.height*deviceScale&&mismatch<0&&canvasBytes.length===device.rgba.length,
        label+` visible canvas (${element.canvas.width}x${element.canvas.height}, first difference at ${mismatch}: ${canvasBytes.slice(mismatch,mismatch+4)} for ${Array.from(device.rgba.slice(mismatch,mismatch+4))}, accelerated ${element.state.display.accelerated})`);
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
    const unrendered=document.createElement("crt-display");
    check(unrendered.frameSize===null&&unrendered.sourcePalette===null,"frameSize and sourcePalette are null before a frame is drawn");
    const vice=create({src:strikeforceURL});await vice.ready;
    check(vice.viceContrast===125&&vice.viceOddLineOffset===-12.5,"markup uses VICE's factory defaults");
    const markupOptions={settings:api.DEFAULT_VICE_SETTINGS,chipRevision:"vicii-normal",output:"3x",aspectCorrection:true};
    expectFrame(vice,api.renderVICE(strikeforce.indexedImage,markupOptions),"VICE markup renders the 125% factory defaults",
      api.renderVICE(strikeforce.indexedImage,{...markupOptions,deviceScale}));
    // VICE's Display frames draw with WebGL where the browser has WebGL 2 and its output passes the check against the
    // CPU's; the CPU draws them otherwise. A driver that fails the check fails here, though the component still draws.
    const webgl=api.inspectVICEWebGL(),accelerated=Boolean(webgl.results);
    const differing=webgl.results?.filter(result=>result.differences!==0)??[];
    check(differing.length===0,differing.length?`VICE's WebGL output differs from the CPU's: ${JSON.stringify(differing)}`:
      accelerated?"VICE's WebGL check output equals the CPU's byte for byte":`WebGL 2 is unavailable (${webgl.error}); the WebGL checks below expect the CPU`);
    check(vice.state.display.accelerated===accelerated,accelerated?"VICE Display draws with WebGL":"VICE Display draws on the CPU");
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
    check(equal(vice.state.display.settings,vice.settings)&&!Object.hasOwn(vice.state.display.settings,"tint")&&vice.state.display.settings.viceTint===-2.3,
      "display state reports settings with the public names");
    const viceExport = await vice.exportIndexedPNG();
    const viceExportMetadata = api.readPNGMetadata(new Uint8Array(await viceExport.arrayBuffer()));
    check(equal(viceExportMetadata.palette, api.CANONICAL_PALETTE),
      "VICE indexed export uses the frozen factory palette despite custom picture settings");
    const viceFrame=vice.readback(),renders=[];vice.addEventListener("render",event=>renders.push(event.detail.reason));
    const errors=[];vice.addEventListener("error",event=>errors.push(event.detail.error));
    const thrown=assign=>{try{assign();}catch(error){return error;}return null;};
    check(thrown(()=>{vice.output="signal-rgb";})?.code==="invalidAttribute"&&errors.at(-1)?.code==="invalidAttribute"&&vice.output==="3x"&&vice.state.display.output==="3x",
      "signal-rgb is not an output, and the output is kept");
    check(renders.length===0&&equal(Array.from(vice.readback().rgba),Array.from(viceFrame.rgba)),"a rejected output draws nothing");
    vice.mode="pixels";
    const viceSettings=api.controllerSettings(vice.settings);
    const size=api.viceOutputDimensions("3x",strikeforce.indexedImage,true);
    const palette=api.createVICEPalette(api.viceResourceSettings(viceSettings,viceSettings.chipRevision));
    check(palette.map(rgb=>Array.from(rgb,v=>v.toString(16).padStart(2,"0")).join("")).join()===vectors.palettes.find(p=>p.settings.model==="6569R1"&&p.settings.tint===908).colors.join(),
      "VICE Pixels palette equals the Swift palette");
    expectFrame(vice,api.renderPixels(strikeforce.indexedImage,{palette,...size}),"VICE Pixels uses VICE's palette at VICE's window size");
    check(vice.state.display.accelerated===false,"VICE Pixels draws on the CPU");
    vice.mode="display";await expectVector(vice,vector("strikeforce","presentation3x","6569R1"),"Pixels to Display keeps VICE's geometry and settings",strikeforce.indexedImage);
    check(equal(paletteRows(vice.displayPalette),paletteRows(palette)),"VICE displayPalette is the calibrated Pixels palette in CRT mode");
    const snapshot=vice.displayPalette;
    snapshot[0][0]^=255;
    check(equal(paletteRows(vice.displayPalette),paletteRows(palette)),"displayPalette snapshots do not change subsequent results");
    const smallURL=resources+"VICE/TestImages/strikeforce-320x200.png";
    const smallImage=(await api.preparePNG(await (await fetch(smallURL)).blob())).accept().indexedImage;
    const small=create({src:smallURL,"vice-contrast":"125","vice-saturation":"125","vice-gamma":"2.2"});await small.ready;
    small.removeAttribute("vice-gamma");await expectVector(small,vector("strikeforce-320x200","presentation3x"),"320x200 starts on the display window's raster line, 900x600 at 3x",smallImage);
    small.output="2x";await expectVector(small,vector("strikeforce-320x200","presentation2x"),"320x200 at 2x is VICE's 600x400 window",smallImage);
    // Settings at the ends of their ranges, at each output and aspect mode: the canvas holds the CPU's device pixels.
    {
      const canvasBytes=c=>c.getContext("2d").getImageData(0,0,c.width,c.height).data;
      const sameBytes=(a,b)=>a.length===b.length&&a.every((value,i)=>value===b[i]);
      const saved=small.settings;
      for(const variant of [
        {viceBlur:0,viceScanlineShade:0},
        {viceBlur:100,viceScanlineShade:100,viceGamma:4},
        {viceBrightness:200,viceContrast:200,viceSaturation:200,viceTint:25,viceGamma:0},
        {viceBrightness:0,viceContrast:0,viceSaturation:0,viceTint:-25},
        {viceOddLineOffset:50,viceUOnlyDelayLine:true,chipRevision:"vicii-first"},
        {viceOddLineOffset:-50,viceGamma:2.2,viceTint:-7.3,viceBlur:37.5},
      ]){
        small.settings={...saved,...variant};
        for(const [output,aspectCorrection] of [["2x",true],["3x",true],["2x",false],["3x",false]]){
          small.output=output;small.aspectCorrection=aspectCorrection;
          const device=viceDevice(small,smallImage);
          check(small.canvas.width===device.width&&small.canvas.height===device.height&&sameBytes(canvasBytes(small.canvas),device.rgba)&&small.state.display.accelerated===accelerated,
            `VICE ${JSON.stringify(variant)} at ${output}${aspectCorrection?"":" without aspect correction"} draws the CPU's device pixels`);
        }
      }
      small.settings=saved;small.output="2x";small.aspectCorrection=true;
    }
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
    // CRT-Geom Deluxe draws pictures in their own colors with WebGL where the browser has WebGL 2 and its output stays
    // within the tolerance of the CPU's; the CPU draws them otherwise. Readback is always the CPU's frame.
    {
      const deluxeWebGL=api.inspectCRTGeomDeluxeWebGL(),deluxeAccelerated=Boolean(deluxeWebGL.results?.every(result=>result.passes));
      check(!deluxeWebGL.results||deluxeAccelerated,deluxeWebGL.results?`CRT-Geom Deluxe's WebGL check stays within the tolerance: ${JSON.stringify(deluxeWebGL.results.map(r=>r.difference))}`:
        `WebGL 2 is unavailable (${deluxeWebGL.error}); CRT-Geom Deluxe draws on the CPU`);
      const rgbURL=resources+"CRTGeomDeluxe/rgb-40x25.png";
      const decoded=(await api.decodePNG(await (await fetch(rgbURL)).blob())).image,picture={width:decoded.width,height:decoded.height,rgba:decoded.rgba};
      const deluxe=create({src:rgbURL,"pixel-aspect":"snes",output:"2x"});await deluxe.ready;
      const deluxeExpected=(scale=1)=>{
        const values=api.crtGeomDeluxeSettings(api.controllerSettings(deluxe.settings));
        const rgb=deluxe.state.display.pictureKind==="rgb",drawn=rgb?picture:c64Picture;
        const pixelAspect=rgb?api.pixelAspectValue(deluxe.pixelAspect):api.PIXEL_ASPECT_PRESETS.c64;
        const {width,height}=api.outputGeometry(deluxe.output,drawn,deluxe.aspectCorrection,pixelAspect);
        return {values,frame:api.renderCRTGeomDeluxe(drawn,values,width*scale,height*scale)};
      };
      let c64Picture=null;
      const expectDeluxe=label=>{
        const {values,frame}=deluxeExpected(),device=deviceScale===1?frame:deluxeExpected(deviceScale).frame,actual=deluxe.readback();
        check(actual.width===frame.width&&actual.height===frame.height&&equal(Array.from(actual.rgba),Array.from(frame.rgba)),label);
        const difference=api.crtGeomDeluxeDifference(device.rgba,frameBytes(deluxe.canvas));
        check(deluxe.canvas.width===device.width&&deluxe.canvas.height===device.height&&deluxe.state.display.accelerated===deluxeAccelerated&&
          (deluxeAccelerated?api.withinCRTGeomDeluxeTolerance(difference,values):difference.maximum===0),`${label} visible canvas ${JSON.stringify(difference)}`);
        frames.push({label,width:actual.width,height:actual.height,rgba:actual.rgba});
      };
      check(deluxe.state.display.pictureKind==="rgb"&&deluxe.state.display.activeRenderer==="crt-geom-deluxe"&&deluxe.readback().width===92,"a picture in its own colors draws with CRT-Geom Deluxe at its pixel aspect");
      expectDeluxe("CRT-Geom Deluxe draws the picture at 2x with the SNES pixel aspect");
      deluxe.setAttribute("crt-geom-deluxe-halation","0.2");deluxe.setAttribute("crt-geom-deluxe-curvature","false");deluxe.crtGeomDeluxeSaturation=1.6;
      check(deluxe.crtGeomDeluxeHalation===0.2&&deluxe.crtGeomDeluxeCurvature===false&&deluxe.getAttribute("crt-geom-deluxe-saturation")==="1.6","CRT-Geom Deluxe's attributes and properties reflect each other");
      expectDeluxe("CRT-Geom Deluxe's attributes reach the renderer");
      deluxe.output="3x";deluxe.pixelAspect=1.25;check(deluxe.getAttribute("pixel-aspect")==="1.25","a numeric pixel aspect reflects to its attribute");
      expectDeluxe("CRT-Geom Deluxe at 3x with a numeric pixel aspect");
      const thrown=assign=>{try{assign();}catch(error){return error;}return null;};
      check(thrown(()=>{deluxe.crtGeomDeluxeSpotSize=0.6;})?.code==="invalidAttribute"&&deluxe.crtGeomDeluxeSpotSize===0.3,"out-of-range CRT-Geom Deluxe settings are rejected");
      check(thrown(()=>{deluxe.pixelAspect="pal";})?.code==="invalidAttribute"&&deluxe.pixelAspect===1.25,"unknown pixel aspects are rejected");
      deluxe.mode="pixels";
      const pixelsSize=api.outputGeometry("3x",picture,true,1.25);
      const pixels=api.renderRGBPixels(picture,{...pixelsSize,adjust:api.colorAdjustment(api.crtGeomDeluxeSettings(api.controllerSettings(deluxe.settings)))});
      expectFrame(deluxe,pixels,"CRT-Geom Deluxe's Pixels mode shows the picture's own colors through its color sliders");
      deluxe.mode="display";deluxe.renderer="vice";
      const viceOptions={settings:api.viceSettings(api.controllerSettings(deluxe.settings)),chipRevision:"vicii-normal",output:"3x",aspectCorrection:true,pixelAspect:1.25};
      expectFrame(deluxe,api.renderVICE(picture,viceOptions),"VICE draws the picture in its own colors on request",api.renderVICE(picture,{...viceOptions,deviceScale}));
      check(deluxe.state.display.activeRenderer==="vice"&&deluxe.sourcePalette===null,"a picture in its own colors has no source palette");
      await reject(Promise.resolve().then(()=>deluxe.exportIndexedPNG()),"controller","noIndexedImage","a picture in its own colors has no indexed export");
      deluxe.renderer="crt-geom-deluxe";deluxe.removeAttribute("crt-geom-deluxe-curvature");deluxe.src=strikeforceURL;await deluxe.ready;
      c64Picture=strikeforce.indexedImage;
      check(deluxe.state.display.pictureKind==="c64"&&deluxe.state.display.activeRenderer==="crt-geom-deluxe","the renderer choice holds for C64 art");
      expectDeluxe("CRT-Geom Deluxe draws C64 art with the PAL pixel aspect");
      check(equal(paletteRows(deluxe.displayPalette),api.crtGeomDeluxeDisplayPalette(api.crtGeomDeluxeSettings(api.controllerSettings(deluxe.settings))).map(c=>[c.r,c.g,c.b])),
        "displayPalette is CRT-Geom Deluxe's palette through its color sliders while it draws");
      deluxe.remove();
    }
    const vicePair=create({"src-a":phaseSourceURLs[0],"src-b":phaseSourceURLs[1],"even-column-phase":"phaseA",playing:"false",output:"2x"});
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
    const independent=create();independent.image=raw();await independent.ready;e.settings={viceBrightness:10};
    expectFrame(independent,expected(accepted(raw())),"independent elements retain separate settings");
    independent.src=null;await reject(independent.ready,"component","noSource","clearing image selection readiness");
    check(independent.canvas.width===0&&!independent.state.display.hasImage,"clearing source releases prior image and output");
    check(activeURLs.size===0,"all completed sources release temporary decoder URLs");
  } finally {
    for(const element of elements)element.remove();
    for(const url of phaseSourceURLs)revokeURL(url);
    Image.prototype.decode=originalDecode;URL.createObjectURL=makeURL;URL.revokeObjectURL=revokeURL;
  }
  return {checks,comparisons:await Promise.all(frames.map(async({rgba,...facts})=>({...facts,
    sha256:Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",rgba))).map(value=>value.toString(16).padStart(2,"0")).join("")})))};
}
