// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer
export async function runConvenienceChecks(api, fixtures) {
  const checks = [], comparisons = [];
  const require = (condition, label) => { if (!condition) throw Error(label); checks.push(label); };
  const pixels = canvas => Array.from(canvas.getContext("2d").getImageData(0,0,canvas.width,canvas.height).data);
  const equal = (a,b) => JSON.stringify(a) === JSON.stringify(b);
  const assertFrame = (a,b,label) => {
    require(a.width === b.width && a.height === b.height && equal(pixels(a), pixels(b)), label);
    comparisons.push({label,width:a.width,height:a.height,rgba:pixels(a)});
  };
  const reject = async (operation,domain,code,label) => {
    let error; try { await operation(); } catch(e) { error = e; }
    require(error instanceof api.C64ImportError && error.domain === domain && error.code === code,
      `${label}: ${error?.domain}/${error?.code}`);
  };
  const explicit = (accepted, options = {}) => {
    const renderer = api.createColodoreRenderer();
    try { return renderer.render(accepted.indexedImage, options); } finally { renderer.dispose(); }
  };
  const rgba = Uint8Array.from(Array.from({length:35},(_,i) => {
    const c = api.CANONICAL_PALETTE[(i*7)%16]; return [c.r,c.g,c.b,255];
  }).flat());
  const raw = {width:7,height:5,rgba}, owned = api.createDecodedRGBAImage(raw), prepared = api.prepareImageImport(owned), accepted = prepared.accept();
  for (const output of ["signal-rgb","presentation-2x","presentation-3x"]) {
    for (const chipRevision of ["vicii-normal","vicii-first"]) {
      for (const effects of [{},{brightness:62,contrast:85,saturation:72,scanLines:false,hanoverBars:true,delayType:"u-only-1084"},
        {scanLines:true,chromaSubsampling:false,delayLine:false}]) {
        const options = {output,settings:{...effects,chipRevision}};
        const expected = explicit(accepted, options);
        assertFrame(await api.renderColodore(raw, options), expected, `RGBA ${output} ${chipRevision} ${JSON.stringify(effects)}`);
      }
    }
  }
  for (const input of [owned,prepared,accepted]) assertFrame(await api.renderColodore(input),explicit(accepted), `owned/reviewed input ${input.constructor.name}`);
  const noncanonical = {width:3,height:2,rgba:Uint8Array.of(130,50,54,255,3,2,1,255,0,0,0,0,130,50,54,255,3,2,1,255,130,50,54,255)};
  const review = api.prepareImageImport(noncanonical), state = review.makeMappingState(); state.assign(review.sourceColors[0], 7);
  assertFrame(await api.renderColodore(noncanonical,{mapping:state}), explicit(review.accept(state)), "explicit edited mapping state");
  assertFrame(await api.renderColodore(review,{mapping:state.mappings}), explicit(review.accept(state)), "explicit edited mapping array");
  assertFrame(await api.renderColodore(review.accept(state)), explicit(review.accept(state)), "accepted mapping is reused");
  require(pixels(await api.renderColodore(noncanonical,{output:"signal-rgb"})).every((v,i)=>i%4!==3||v===255), "binary-alpha display remains opaque");
  for (const [width,height] of [[1,1],[1,7],[8,1],[16,9],[384,272]]) {
    const input = {width,height,rgba:Uint8Array.from(Array.from({length:width*height},()=>[255,255,255,255]).flat())};
    assertFrame(await api.renderColodore(input), explicit(api.prepareImageImport(input).accept()), `geometry ${width}x${height}`);
  }
  for (const f of fixtures) {
    const bytes = Uint8Array.from(f.bytes);
    const proposed = await api.preparePNG(bytes), expected = explicit(proposed.accept());
    for (const input of [bytes,bytes.buffer,new Blob([bytes],{type:"image/png"}),new File([bytes],f.id+".png",{type:"image/png"})]) {
      assertFrame(await api.renderColodore(input), expected, `PNG ${f.id} ${input.constructor.name}`);
    }
  }
  const target = document.createElement("canvas"); target.width=4; target.height=3;
  target.id="owned-output";target.style.width="11px";document.body.append(target);
  const ctx=target.getContext("2d");ctx.fillStyle="rgb(30,60,90)";ctx.fillRect(0,0,4,3);
  ctx.translate(1,2);ctx.globalAlpha=0.4;
  const before={width:target.width,height:target.height,pixels:pixels(target),transform:ctx.getTransform().toString(),alpha:ctx.globalAlpha};
  const unchanged=label=>require(target.width===before.width&&target.height===before.height&&equal(pixels(target),before.pixels)&&ctx.getTransform().toString()===before.transform&&ctx.globalAlpha===before.alpha,label);
  for(const [options,code] of [[{settings:{oops:true}},"invalidSettings"],[{output:"bad"},"invalidOutput"],[{oops:1},"invalidOptions"]]) {
    await reject(()=>api.renderColodore(raw,{canvas:target,...options}),"render",code,`invalid options ${code}`);unchanged(`canvas preserved ${code}`);
  }
  const partial={width:1,height:1,rgba:Uint8Array.of(4,4,4,128)};
  await reject(()=>api.renderColodore(partial,{canvas:target}),"preparation","partiallyTransparentPixel","partial alpha failure");unchanged("partial-alpha failure preserves canvas");
  await reject(()=>api.renderColodore(Uint8Array.of(1,2,3),{canvas:target}),"pngMetadata","invalidSignature","malformed PNG failure");unchanged("PNG failure preserves canvas");
  await reject(()=>api.renderColodore(accepted,{canvas:target,mapping:state}),"render","invalidMapping","accepted remap conflict");unchanged("mapping conflict preserves canvas");
  const tooLarge = api.prepareImageImport({width:6000,height:1,rgba:new Uint8Array(6000*4).fill(255)}).accept();
  await reject(()=>api.renderColodore(tooLarge,{canvas:target}),"render","renderFailed","output allocation bounds");unchanged("oversized output preserves canvas");
  const abort = new AbortController(), pending=api.renderColodore(raw,{canvas:target,signal:abort.signal});abort.abort();
  await reject(()=>pending,"render","aborted","immediate RGBA cancellation");unchanged("immediate cancellation preserves canvas");
  const decode=Image.prototype.decode, controller=new AbortController();
  Image.prototype.decode=function(){queueMicrotask(()=>controller.abort());return new Promise(()=>{});};
  try {await reject(()=>api.renderColodore(Uint8Array.from(fixtures[0].bytes),{canvas:target,signal:controller.signal}),"pngAdapter","aborted","in-flight PNG cancellation");unchanged("PNG cancellation preserves canvas");}
  finally {Image.prototype.decode=decode;}
  // Inject a failure in the existing renderer's scratch path, before final commit.
  const getImageData=CanvasRenderingContext2D.prototype.getImageData;
  CanvasRenderingContext2D.prototype.getImageData=function(...args){if(this.canvas!==target)throw Error("scratch failure");return getImageData.apply(this,args);};
  try {await reject(()=>api.renderColodore(raw,{canvas:target}),"render","renderFailed","scratch renderer failure");}
  finally {CanvasRenderingContext2D.prototype.getImageData=getImageData;}
  unchanged("renderer failure preserves canvas");
  const late = new AbortController();
  CanvasRenderingContext2D.prototype.getImageData=function(...args){const frame=getImageData.apply(this,args);if(this.canvas!==target)late.abort();return frame;};
  try {await reject(()=>api.renderColodore(raw,{canvas:target,signal:late.signal}),"render","aborted","cancellation immediately before commit");}
  finally {CanvasRenderingContext2D.prototype.getImageData=getImageData;}
  unchanged("late cancellation preserves canvas");
  const excess={width:17,height:1,rgba:Uint8Array.from(Array.from({length:17},(_,i)=>[i,i*2,i*3,255]).flat())};
  await reject(()=>api.renderColodore(excess,{canvas:target}),"preparation","tooManyColors","seventeenth visible color");
  unchanged("excess-color failure preserves canvas");
  const output=await api.renderColodore(raw,{canvas:target,settings:{brightness:70}});
  require(output===target&&target.id==="owned-output"&&target.style.width==="11px"&&target.isConnected,"supplied canvas identity/CSS/placement retained");
  assertFrame(target,explicit(accepted,{settings:{brightness:70}}),"supplied canvas exact pixels and context reset");
  assertFrame(await api.renderColodore(raw,{canvas:target}),explicit(accepted),"one-shot defaults reset between calls");
  const iframe=document.createElement("iframe");document.body.append(iframe);
  try {const other=iframe.contentDocument.createElement("canvas");require(await api.renderColodore(accepted,{canvas:other})===other,"iframe-owned canvas accepted");assertFrame(other,explicit(accepted),"iframe pixels");}finally{iframe.remove();}
  const webgl=document.createElement("canvas"); if(webgl.getContext("webgl"))await reject(()=>api.renderColodore(raw,{canvas:webgl}),"render","contextUnavailable","incompatible canvas context");
  await reject(()=>api.renderColodore("/artwork.png"),"render","invalidInput","URL fetching deferred");
  // Snapshot source/settings and mutable review state at the call boundary.
  const mutable={width:3,height:2,rgba:new Uint8Array(noncanonical.rgba)}, settings={brightness:64};
  const expected=explicit(api.prepareImageImport(mutable).accept(),{settings});
  const snapshot=api.renderColodore(mutable,{settings});mutable.rgba.fill(255);settings.brightness=1;
  assertFrame(await snapshot,expected,"raw input/settings snapshot ownership");
  const mutableOptions={}, resultPromise=api.renderColodore(raw,mutableOptions);
  mutableOptions.canvas=document.createElement("canvas");
  assertFrame(await resultPromise,explicit(accepted),"options snapshot cannot clear returned canvas");
  const file=Uint8Array.from(fixtures[0].bytes), filePrepared=await api.preparePNG(file), mapping=filePrepared.makeMappingState(), original=explicit(filePrepared.accept(mapping));
  const mapped=api.renderColodore(file,{mapping});mapping.assign(mapping.sourceColors[0],(mapping.targetIndexFor(mapping.sourceColors[0])+1)%16);
  assertFrame(await mapped,original,"mapping-state snapshot before PNG decode");
  // Track all newly created surfaces and decode URLs across one-shot completion.
  const createElement=document.createElement.bind(document), created=[],active=new Set(),createURL=URL.createObjectURL.bind(URL),revokeURL=URL.revokeObjectURL.bind(URL);
  document.createElement=function(...args){const element=createElement(...args);if(args[0]==="canvas")created.push(element);return element;};
  URL.createObjectURL=b=>{const u=createURL(b);active.add(u);return u;};URL.revokeObjectURL=u=>{active.delete(u);revokeURL(u);};
  try {
    const retained=await api.renderColodore(file), held=pixels(retained);
    require(created.filter(c=>c.width>0&&c.height>0).length===1&&retained.width>0,"only returned canvas retains storage");
    require(active.size===0,"success releases decode URLs");
    created.length=0;await api.renderColodore(file,{canvas:target});
    require(created.every(c=>c.width===0&&c.height===0),"supplied output releases all scratch canvases");
    require(equal(pixels(retained),held),"independent returned canvas retains pixels");
    created.length=0;await reject(()=>api.renderColodore(tooLarge,{canvas:target}),"render","renderFailed","tracked failure");
    require(created.every(c=>c.width===0&&c.height===0)&&active.size===0,"failure releases scratch canvases/URLs");
    const c=new AbortController();Image.prototype.decode=function(){queueMicrotask(()=>c.abort());return new Promise(()=>{});};
    try{await reject(()=>api.renderColodore(file,{canvas:target,signal:c.signal}),"pngAdapter","aborted","tracked decode abort");}
    finally{Image.prototype.decode=decode;}
    require(created.every(c=>c.width===0&&c.height===0)&&active.size===0,"abort releases scratch canvases/URLs");
  } finally {document.createElement=createElement;URL.createObjectURL=createURL;URL.revokeObjectURL=revokeURL;target.remove();}
  const frames = await Promise.all(comparisons.map(async ({rgba,...facts}) => ({...facts,sha256:Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",Uint8Array.from(rgba)))).map(v=>v.toString(16).padStart(2,"0")).join("")})));
  return {checks,comparisons:frames};
}
