import {createColodoreDisplay} from "./internal/controller.js";
import {createDecodedRGBAImage, prepareImageImport, prepareRelatedPhases, evenColumnPhaseIndex, C64ImportError} from "./internal/import.js";
import {preparePNG} from "./internal/png.js";
import {normalizeSettings} from "./internal/contract.js";
import {importValueKinds,validateLimits} from "./internal/import/shared.js";
import {SETTING_ATTRIBUTES, CONTROL_DEFAULTS, ATTRIBUTE_PROPERTIES, parseAttribute, componentError} from "./internal/component/attributes.js";

const TAG = "c64-display", REGISTRATION = Symbol.for("C64DisplayKit.c64-display.contract");
function deferred() {
  let resolve,reject;
  const promise = new Promise((yes,no) => { resolve=yes;reject=no; });
  // Attribute-only users need no catch handler. The original promise still
  // rejects for callers who await it; avoid unsolicited unhandled rejections.
  promise.catch(() => {});
  return {promise,resolve,reject,started:false,settled:false};
}
function snapshotInput(value) {
  // Native Blob slots survive document/realm boundaries even when instanceof
  // uses a different window's constructor. Normalize them without reading bytes.
  if (typeof Blob !== "undefined") {
    let blob = false;
    try { Object.getOwnPropertyDescriptor(Blob.prototype,"size").get.call(value);blob=true; } catch {}
    if (blob) return value instanceof Blob ? value : new Blob([value],{type:value.type});
  }
  if (value instanceof Uint8Array) return new Uint8Array(value);
  if (value instanceof ArrayBuffer) return value.slice(0);
  if (importValueKinds.has(value)) return value;
  if (value && typeof value === "object" && "rgba" in value) {
    validateLimits(value.width,value.height);
    return createDecodedRGBAImage(value);
  }
  return value;
}

class DisplayElement extends (globalThis.HTMLElement ?? class {}) {
  static [REGISTRATION] = 1;
  static observedAttributes = ["src","src-a","src-b","even-column-phase","alt",...Object.keys(ATTRIBUTE_PROPERTIES)];
  #canvas; #statusBox; #statusText; #controller = null; #connected = false; #upgraded = false;
  #config = {...CONTROL_DEFAULTS,settings:normalizeSettings()};
  #source = null; #cache = null; #abort = null; #revision = 0; #completion = deferred();
  #status = "idle"; #error = null; #rendered = false; #reflecting = false;
  #phaseRole = "auto";

  constructor() {
    super();
    const shadow = this.attachShadow({mode:"open"});
    shadow.innerHTML = `<style>
      :host { display:inline-block; max-width:100%; vertical-align:top; }
      :host([hidden]) { display:none; }
      canvas { display:block; width:100%; height:auto; background:var(--c64-display-background,transparent); image-rendering:var(--c64-display-image-rendering,auto); }
      :host([mode="pixels"]) canvas { image-rendering:var(--c64-display-image-rendering,pixelated); }
      [hidden] { display:none; }
      .status { color:var(--c64-display-status-color,inherit); font:inherit; padding:0.5em 0; }
    </style><canvas part="canvas" hidden role="img"></canvas>
    <div class="status" part="status" role="status" aria-live="polite"><slot name="fallback"><span></span></slot></div>`;
    this.#canvas = shadow.querySelector("canvas");
    this.#statusBox = shadow.querySelector(".status");
    this.#statusText = shadow.querySelector("span");
  }
  connectedCallback() {
    if (this.#connected) return;
    if (!this.#upgraded) {
      this.#upgraded = true;
      // Properties assigned before registration must reach the real setters.
      for (const key of ["settings",...Object.values(ATTRIBUTE_PROPERTIES),"alt","src","srcA","srcB","evenColumnPhase","image"]) {
        if (Object.hasOwn(this,key)) { const value=this[key];delete this[key];this[key]=value; }
      }
    }
    this.#connected = true;
    this.#ensureController();
    this.#label();
    if (this.#source) {
      if (this.#completion.settled) this.#begin();
      this.#load(this.#revision);
    } else this.#ui("idle");
  }
  disconnectedCallback() { this.#disconnect(); }
  adoptedCallback() {
    this.#disconnect();
    // Adopted DOM nodes retain their old realm's prototype. Create the output
    // in its new document so the controller's own-realm Canvas check remains valid.
    const replacement = this.ownerDocument.createElement("canvas");
    replacement.setAttribute("part","canvas");replacement.setAttribute("role","img");
    if (this.#rendered) {
      try {
        const frame=this.#canvas.getContext("2d").getImageData(0,0,this.#canvas.width,this.#canvas.height);
        replacement.width=frame.width;replacement.height=frame.height;
        replacement.getContext("2d").putImageData(frame,0,0);
      } catch { this.#rendered=false; }
    }
    replacement.hidden=!this.#rendered;
    this.#canvas.replaceWith(replacement);this.#canvas=replacement;this.#label();
    if (this.isConnected) this.connectedCallback();
  }
  #ensureController() {
    if (this.#controller) return;
    this.#controller = createColodoreDisplay({canvas:this.#canvas,...this.#config});
    this.#controller.addEventListener("render",this.#onRender);
    this.#controller.addEventListener("error",this.#onPlaybackError);
  }
  #disconnect() {
    this.#connected = false;this.#revision++;this.#abort?.abort();this.#abort=null;
    if (this.#controller) {
      this.#controller.removeEventListener("render",this.#onRender);
      this.#controller.removeEventListener("error",this.#onPlaybackError);
      this.#controller.dispose();this.#controller=null;
    }
    if (this.#completion.started && !this.#completion.settled) this.#settle(false,componentError("disconnected"));
    this.#ui("disconnected");
  }
  #onRender = event => {
    if (!this.#connected) return;
    this.#rendered=true;this.#canvas.hidden=false;
    this.#emit("render",{reason:event.detail.reason,canvas:this.#canvas,state:event.detail.state});
  };
  #onPlaybackError = event => {
    this.#config={...this.#config,playing:false};
    this.#reflect("playing","false");this.#report(event.detail.error);
  };
  #emit(type,detail={}) {
    this.dispatchEvent(new CustomEvent(type,{bubbles:true,composed:true,detail:Object.freeze({...detail,status:this.#status})}));
  }
  #label() {
    const label=this.getAttribute("alt");
    if (label === "") { this.#canvas.setAttribute("aria-hidden","true");this.#canvas.removeAttribute("aria-label"); }
    else { this.#canvas.removeAttribute("aria-hidden");this.#canvas.setAttribute("aria-label",label ?? "C64 artwork"); }
  }
  #ui(status) {
    this.#status=status;
    this.setAttribute("aria-busy",status === "loading" ? "true" : "false");
    const messages={idle:"Choose an image to display.",loading:"Loading image...",error:"Unable to display this image.",disconnected:""};
    this.#statusText.textContent=messages[status] ?? "";
    this.#statusBox.hidden=status === "ready" || status === "disconnected";
    this.#canvas.hidden=!this.#rendered;
  }
  #report(error) {
    this.#error=error instanceof C64ImportError ? error : componentError("displayFailed",{},error);
    this.#ui("error");this.#emit("error",{error:this.#error});
  }
  #begin() {
    this.#revision++;this.#abort?.abort();this.#abort=null;
    if (this.#completion.started && !this.#completion.settled) this.#settle(false,componentError("superseded"));
    if (this.#completion.started || this.#completion.settled) this.#completion=deferred();
    this.#completion.started=true;
  }
  #settle(success,value) {
    const completion=this.#completion;
    if (completion.settled) return;
    completion.settled=true;(success ? completion.resolve : completion.reject)(value);
  }
  async #prepare(source,signal) {
    if (source.error) throw source.error;
    let input=source.value,url=null;
    let phaseURLs;
    if (source.kind === "urls" && source.value.some(value=>!value?.trim())) throw componentError("incompletePhasePair");
    if (source.kind === "url" || source.kind === "urls") {
      try {
        if (source.kind === "urls") {
          phaseURLs=source.value.map(value=>new URL(value,this.ownerDocument.baseURI).href);
          url=JSON.stringify(phaseURLs);
        } else url=new URL(source.value,this.ownerDocument.baseURI).href;
      }
      catch (cause) { throw componentError("invalidSourceURL",{},cause); }
    }
    if (this.#cache?.source === source && this.#cache.url === url) return {prepared:this.#cache.prepared,url};
    if (phaseURLs) {
      const [phaseA,phaseB]=await Promise.all(phaseURLs.map(async url=>preparePNG(await this.#fetch(url,signal),{signal})));
      const role=source.role === "auto" ? evenColumnPhaseIndex(phaseA.sourceImage,phaseB.sourceImage) : source.role === "phaseA" ? 0 : 1;
      const prepared=prepareRelatedPhases({phaseA,phaseB,evenColumnPhase:role === 0 ? "phaseA" : "phaseB"});
      if (role === null) throw componentError("inconclusivePhaseAlignment");
      return {prepared,url};
    }
    if (url !== null) input=await this.#fetch(url,signal);
    const kind=importValueKinds.get(input);
    let prepared;
    if (["prepared","accepted","relatedPrepared","relatedAccepted"].includes(kind)) prepared=input;
    else if (kind === "decoded" || (input && typeof input === "object" && "rgba" in input)) prepared=prepareImageImport(input);
    else if ((typeof Blob !== "undefined" && input instanceof Blob) || input instanceof Uint8Array || input instanceof ArrayBuffer) prepared=await preparePNG(input,{signal});
    else throw componentError("invalidInput");
    return {prepared,url};
  }
  async #fetch(url,signal) {
    let response;
    try { response=await this.ownerDocument.defaultView.fetch(url,{signal}); }
    catch (cause) { throw componentError("sourceLoadFailed",{url},cause); }
    if (!response.ok) throw componentError("httpError",{url,status:response.status});
    return snapshotInput(await response.blob());
  }
  async #load(revision) {
    if (!this.#connected || !this.#source) return;
    const abort=new AbortController(),source=this.#source,controller=this.#controller;
    this.#abort=abort;this.#error=null;this.#ui("loading");this.#emit("loading");
    const current=()=>this.#connected && revision === this.#revision && !abort.signal.aborted;
    try {
      if (!current()) return;
      const result=await this.#prepare(source,abort.signal);
      if (!current()) return;
      const prepared=result.prepared;
      await controller.setImage(prepared,{signal:abort.signal});
      if (!current()) return;
      this.#cache={source,url:result.url,prepared};
      this.#abort=null;this.#error=null;this.#ui("ready");this.#settle(true,this.#canvas);
      this.#emit("ready",{canvas:this.#canvas,state:controller.state});
    } catch (error) {
      if (!current()) return;
      const problem=error instanceof C64ImportError ? error : componentError("displayFailed",{},error);
      abort.abort();
      this.#abort=null;this.#settle(false,problem);this.#report(problem);
    }
  }
  #selectSource(source) {
    this.#begin();this.#source=source;
    if (!source) {
      this.#cache=null;
      if (this.#controller) { this.#controller.dispose();this.#controller=null; }
      this.#canvas.width=this.#canvas.height=0;this.#rendered=false;
      this.#settle(false,componentError("noSource"));this.#ui(this.#connected ? "idle" : "disconnected");
      if (this.#connected) this.#ensureController();
    } else if (this.#connected) this.#load(this.#revision);
  }
  #selectURLSource() {
    const a=this.getAttribute("src-a"),b=this.getAttribute("src-b"),src=this.getAttribute("src");
    const source=src?.trim() ? {kind:"url",value:src} : a?.trim() || b?.trim() ? {kind:"urls",value:[a,b],role:this.#phaseRole} : null;
    if (source && this.#source?.kind === source.kind && JSON.stringify(this.#source) === JSON.stringify(source)) return;
    this.#selectSource(source);
  }
  #reflect(name,value) {
    this.#reflecting=true;
    try { if (value === null) this.removeAttribute(name);else this.setAttribute(name,value); }
    finally { this.#reflecting=false; }
  }
  #apply(property,value) {
    const previous=this.#config;
    if (Object.values(SETTING_ATTRIBUTES).includes(property)) {
      this.#config={...previous,settings:normalizeSettings({...previous.settings,[property]:value})};
    } else this.#config={...previous,[property]:value};
    try {
      if (this.#controller) {
        if (Object.values(SETTING_ATTRIBUTES).includes(property)) this.#controller.updateSettings({[property]:value});
        else if (property === "output") this.#controller.setOutput(value);
        else if (property === "mode") this.#controller.setMode(value);
        else if (property === "aspectCorrection") this.#controller.setAspectCorrection(value);
        else if (property === "playing") this.#controller[value ? "play" : "pause"]();
        else this.#controller.setPhaseDuration(value);
      }
    } catch (error) { this.#config=previous;throw error; }
    this.#error=null;
    if (this.#status === "error" && this.#rendered) this.#ui("ready");
  }
  attributeChangedCallback(name,oldValue,newValue) {
    if (this.#reflecting || oldValue === newValue) return;
    if (name === "alt") { this.#label();return; }
    if (["src","src-a","src-b"].includes(name)) {
      if (newValue?.trim()) {
        for (const other of name === "src" ? ["src-a","src-b"] : ["src"]) this.#reflect(other,null);
      }
      this.#selectURLSource();return;
    }
    if (name === "even-column-phase") {
      const role=newValue ?? "auto";
      if (!["auto","phaseA","phaseB"].includes(role)) { this.#report(componentError("invalidAttribute",{attribute:name,value:newValue}));return; }
      this.#phaseRole=role;
      if (this.#source?.kind === "urls") this.#selectURLSource();
      return;
    }
    try { this.#apply(ATTRIBUTE_PROPERTIES[name],parseAttribute(name,newValue)); }
    catch (error) { this.#report(error); }
  }
  get canvas(){return this.#canvas;}
  get ready(){return this.#completion.promise;}
  get state(){return Object.freeze({status:this.#status,error:this.#error,display:this.#controller?.state ?? null});}
  get image(){return this.#source?.kind === "image" ? snapshotInput(this.#source.value) : null;}
  set image(value) {
    for (const name of ["src","src-a","src-b"]) this.#reflect(name,null);
    let source=null;
    if (value !== null && value !== undefined) {
      try { source={kind:"image",value:snapshotInput(value)}; }
      catch (error) { source={kind:"image",error}; }
    }
    this.#selectSource(source);
  }
  get src(){return this.getAttribute("src") ?? "";}
  set src(value){
    for (const name of ["src-a","src-b"]) this.#reflect(name,null);
    if(value === null || value === undefined) { if(this.hasAttribute("src"))this.removeAttribute("src");else this.#selectSource(null); }
    else this.setAttribute("src",String(value));
  }
  get srcA(){return this.getAttribute("src-a") ?? "";}
  set srcA(value){this.#setPhaseURL("src-a",value);}
  get srcB(){return this.getAttribute("src-b") ?? "";}
  set srcB(value){this.#setPhaseURL("src-b",value);}
  #setPhaseURL(name,value) {
    if (value === null || value === undefined) this.removeAttribute(name);
    else this.setAttribute(name,String(value));
  }
  get evenColumnPhase(){return this.#phaseRole;}
  set evenColumnPhase(value) {
    if (value !== null && value !== undefined && !["auto","phaseA","phaseB"].includes(value)) {
      const error=componentError("invalidAttribute",{attribute:"even-column-phase",value});this.#report(error);throw error;
    }
    if (value === null || value === undefined) this.removeAttribute("even-column-phase");
    else this.setAttribute("even-column-phase",value);
  }
  get alt(){return this.getAttribute("alt") ?? "";}
  set alt(value){if(value === null || value === undefined)this.removeAttribute("alt");else this.setAttribute("alt",String(value));}
  get settings(){return this.#config.settings;}
  set settings(value) {
    let next;
    try { next=normalizeSettings(value); }
    catch (cause) { const error=componentError("invalidSettings",{},cause);this.#report(error);throw error; }
    const previous=this.#config;this.#config={...previous,settings:next};
    try { this.#controller?.updateSettings(next); }
    catch (error) { this.#config=previous;this.#report(error);throw error; }
    for (const [name,property] of Object.entries(SETTING_ATTRIBUTES)) this.#reflect(name,String(next[property]));
    this.#error=null;if(this.#status === "error" && this.#rendered)this.#ui("ready");
  }
  #display() { if(!this.#controller)throw componentError("disconnected");return this.#controller; }
  play(){this.playing=true;}
  pause(){this.playing=false;}
  readback(){return this.#display().readback();}
  exportIndexedPNG(options){return this.#display().exportIndexedPNG(options);}
  exportRenderedPNG(options){return this.#display().exportRenderedPNG(options);}
  #getDisplayProperty(property){return Object.hasOwn(this.#config.settings,property) ? this.#config.settings[property] : this.#config[property];}
  #setDisplayAttribute(name,value){
    let parsed;
    try {
      const defaultValue=parseAttribute(name,null);
      if (value !== null && value !== undefined && typeof value !== typeof defaultValue) throw componentError("invalidAttribute",{attribute:name});
      parsed=parseAttribute(name,value === null || value === undefined ? null : String(value));
      this.#apply(ATTRIBUTE_PROPERTIES[name],parsed);
    } catch (error) { this.#report(error);throw error; }
    this.#reflect(name,value === null || value === undefined ? null : String(parsed));
  }
  static {
    for (const [attribute,property] of Object.entries(ATTRIBUTE_PROPERTIES)) {
      Object.defineProperty(this.prototype,property,{configurable:true,
        get(){return this.#getDisplayProperty(property);},set(value){this.#setDisplayAttribute(attribute,value);}});
    }
  }
}
export function registerC64Display() {
  if (!globalThis.customElements || !globalThis.HTMLElement) throw componentError("browserUnavailable");
  const existing=customElements.get(TAG);
  if (existing) {
    if (existing[REGISTRATION] !== 1) throw componentError("registrationConflict",{name:TAG});
    return existing;
  }
  customElements.define(TAG,DisplayElement);
  return DisplayElement;
}
export const C64DisplayElement = globalThis.customElements && globalThis.HTMLElement ? registerC64Display() : null;
