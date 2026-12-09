// CRTDisplayKit 0.3.0 (f7099ca, modified)
// Renderer reproducing VICE 3.10's VIC-II PAL CRT emulation, https://vice-emu.sourceforge.io/
(()=>{var tn=Object.freeze(["2x","3x"]),ft="3x";function Be(t){if(!tn.includes(t))throw new RangeError(`unsupported output: ${t}`);return t}function St(t,e){if(!Number.isSafeInteger(t)||!Number.isSafeInteger(e)||t<=0||e<=0)throw new RangeError("image dimensions must be positive safe integers");if(t>16384||e>16384||t*e>16777216)throw new RangeError("Canvas dimensions exceed 16,384 per side or 16,777,216 pixels")}function nr({width:t,height:e,indices:r}){if(St(t,e),!(r instanceof Uint8Array))throw new TypeError("indices must be a Uint8Array");if(r.length!==t*e)throw new RangeError(`expected ${t*e} color indices, got ${r.length}`);let n=new Uint8Array(r);for(let i=0;i<n.length;i++)if(n[i]>15)throw new RangeError(`invalid C64 color index ${n[i]} at offset ${i}`);return Object.freeze({width:t,height:e,indices:n})}function ir(t,{palette:e,width:r,height:n,transparentPixels:i}){let o=nr(t);if(i!==void 0&&i.length!==o.indices.length)throw new RangeError("pixel transparency mask must match the input raster");let s=r*4,a=new Uint8ClampedArray(s*n);for(let c=0;c<n;c++){let l=Math.floor((c+.5)*o.height/n),u=c*s;for(let f=0;f<r;f++){let g=l*o.width+Math.floor((f+.5)*o.width/r),d=u+f*4;if(i?.[g])continue;let p=e[o.indices[g]];a[d]=p[0],a[d+1]=p[1],a[d+2]=p[2],a[d+3]=255}}return{width:r,height:n,rgba:a}}var or=Object.freeze({brightness:{min:0,max:200,scale:10,offset:0},contrast:{min:0,max:200,scale:10,offset:0},saturation:{min:0,max:200,scale:10,offset:0},tint:{min:-25,max:25,scale:40,offset:1e3},gamma:{min:0,max:4,scale:1e3,offset:0},blur:{min:0,max:100,scale:10,offset:0},scanlineShade:{min:0,max:100,scale:10,offset:0},oddLineOffset:{min:-50,max:50,scale:20,offset:1e3}}),Tt=Object.freeze({brightness:100,contrast:125,saturation:125,tint:0,gamma:1,blur:50,scanlineShade:75,oddLineOffset:-12.5,uOnlyDelayLine:!1}),rn=1250,sr=Object.freeze({"vicii-normal":"8565","vicii-first":"6569R1"});function nn(t={}){if(t===null||typeof t!="object"||Array.isArray(t))throw new TypeError("VICE settings must be an object");for(let r of Object.keys(t))if(!Object.hasOwn(Tt,r))throw new TypeError(`unknown VICE setting: ${r}`);let e={...Tt,...t};for(let[r,n]of Object.entries(or)){let i=e[r];if(typeof i!="number"||!Number.isFinite(i)||i<n.min||i>n.max)throw new RangeError(`VICE ${r} must be a finite number from ${n.min} through ${n.max}`)}if(typeof e.uOnlyDelayLine!="boolean")throw new TypeError("VICE uOnlyDelayLine must be a Boolean");return Object.freeze(e)}var ar="vicii-normal",zt=Object.freeze({chipRevision:ar,...Tt});function ze(t={}){if(t===null||typeof t!="object"||Array.isArray(t))throw new TypeError("settings must be an object");let{chipRevision:e=ar,...r}=t;if(!Object.hasOwn(sr,e))throw new RangeError("chipRevision must be vicii-normal or vicii-first");return Object.freeze({chipRevision:e,...nn(r)})}function tt(t,e){let r=sr[e];if(!r)throw new RangeError("chipRevision must be vicii-normal or vicii-first");let n={oddLinePhase:rn,uOnlyDelayLine:t.uOnlyDelayLine,model:r};for(let[i,o]of Object.entries(or))n[i]=Math.round(o.offset+t[i]*o.scale);return n}var _=Math.fround,ye=t=>Math.fround(Number(t)),Q=(t,e,r,n,i,o)=>({luminance:t,evenAngle:e,evenAmplitude:r,oddAngle:n,oddAmplitude:i,sign:o}),cr=[Q("0.000","0","0.000","0","0.000",0),Q("1.000","0","0.000","0","0.000",0),Q("0.306","89.00","0.202","102.00","0.232",1),Q("0.639","89.25","0.191","101.75","0.228",-1),Q("0.363","-131.50","0.226","-120.50","0.211",-1),Q("0.500","235.45","0.222","247.95","0.205",1),Q("0.237","-372.40","0.234","3.60","0.200",1),Q("0.763","-11.40","0.231","2.60","0.191",-1),Q("0.363","-58.00","0.213","-45.50","0.221",-1),Q("0.237","140.00","0.226","153.00","0.202",1),Q("0.500","89.00","0.202","102.00","0.232",1),Q("0.306","0","0.000","0","0.000",0),Q("0.461","0","0.000","0","0.000",0),Q("0.763","-124.55","0.222","-112.05","0.205",1),Q("0.461","-372.40","0.234","3.60","0.200",1),Q("0.639","0","0.000","0","0.000",0)],on=[Q("0.000","0","0.000","0","0.000",0),Q("1.000","0","0.000","0","0.000",0),Q("0.306","93.50","0.212","111.50","0.215",1),Q("0.639","93.00","0.215","110.00","0.217",-1),Q("0.363","-137.00","0.214","-121.00","0.213",-1),Q("0.500","231.70","0.216","245.70","0.212",1),Q("0.237","-384.40","0.215","-5.40","0.213",1),Q("0.763","-10.40","0.215","-19.40","0.214",-1),Q("0.363","-60.00","0.211","-48.00","0.215",-1),Q("0.237","146.50","0.212","145.50","0.213",1),Q("0.500","93.50","0.212","111.50","0.215",1),Q("0.306","0","0.000","0","0.000",0),Q("0.461","0","0.000","0","0.000",0),Q("0.763","-128.30","0.216","-114.30","0.212",1),Q("0.461","-384.40","0.215","-5.40","0.213",1),Q("0.639","0","0.000","0","0.000",0)],sn=["0.000","1.000","0.237","0.763","0.500","0.500","0.237","0.763","0.500","0.237","0.500","0.237","0.500","0.763","0.500","0.763"],ur={"6569R1":cr.map((t,e)=>({...t,luminance:sn[e]})),6569:cr,8565:on},Yn=Object.freeze(Object.keys(ur));function lr(t,e){let r=_(Number(t.luminance)*256),n=_(Number(e?t.oddAmplitude:t.evenAmplitude)*256),i=_(n/ye("1.75")),o=_(ye(e?t.oddAngle:t.evenAngle)+(e?180:0)),s=Math.PI/180,a=_(i*Math.cos(o*s)),c=_(i*Math.sin(o*s)),l=_(a/ye("0.493111")),u=_(c/ye("0.877283"));return t.sign===0?(l=0,u=0):t.sign===-1&&(l=-l,u=-u),{y:r,p:l,q:u}}var fr=Object.fromEntries(Object.entries(ur).map(([t,e])=>[t,{even:e.map(r=>lr(r,!1)),odd:e.map(r=>lr(r,!0))}]));function dr(t){return fr[t].even}function ie(t){if(Number.isNaN(t))return 0;if(t===1/0)return 2147483647;if(t===-1/0)return-2147483648;let e=Math.trunc(t);return e>=2147483648?2147483647:e<-2147483648?-2147483648:e}function jt(t){let e=_((t.brightness-1e3)*ye("0.128")),r=_(t.contrast/1e3),n=_(t.gamma/1e3),i=_(t.scanlineShade/1e3),o=Math.pow(255,_(1-n));return{g:a=>{let c=_(_(a+e)*r);return c<=0?0:Math.max(0,_(o*Math.pow(c,n)))},shade:i}}function Lt(t){let e=_(_(t.saturation*ye("0.256"))*ye("1.75")),r=ie(_(_(t.tint*ye("0.025"))-25)),n=Math.trunc(64*t.blur/1e3)|0,i=ie(_(_(_(t.oddLineOffset*ye("0.00075"))+ye("0.25"))*32)),{even:o,odd:s}=fr[t.model],a=Int32Array.from(o,f=>ie(_(f.y*256))),c=jt(t),l=new Uint8Array(768);for(let f=-256;f<=511;f++)l[f+256]=Math.min(255,ie(c.g(f)));let u=new Uint8Array(1536);for(let f=-512;f<=1023;f++)u[f+512]=Math.min(255,ie(_(c.g(_(f/2))*c.shade)));return{side:a.map(f=>Math.imul(f,n)),center:a.map(f=>Math.imul(f,255-2*n|0)),evenU:Int32Array.from(o,f=>ie(_(f.p*e))),evenV:Int32Array.from(o,f=>ie(_(_(f.q+r)*e))),oddU:Int32Array.from(s,f=>0-ie(_(f.p*e))|0),oddV:Int32Array.from(s,f=>0-ie(_(_(f.q-r)*e))|0),oddLineGain:i,picture:l,between:u}}function Pt(t,e){return t===384&&e===272?16:t===408&&e===293?8:51}function rt({width:t,height:e,indices:r},n,i=Pt(t,e)){let o=Lt(n),s=z=>(i+z&1)!==0,a=new Uint8Array((e+4)*t);for(let z=0;z<r.length;z++)a[2*t+z]=Math.min(r[z],15);let c=z=>(z+2)*t,l=2*t,u=new Uint8ClampedArray(l*2*e*4),f=new Int32Array(t+1),g=new Int32Array(t+1),d=new Int32Array(t+1);function p(z,j,R,N){let U=j?o.oddU:o.evenU,Y=j?o.oddV:o.evenV,H=c(z);for(let W=0;W<=t;W++){let V=0,D=0;for(let $=H+W-2;$<=H+W+1;$++)V=V+U[a[$]]|0,D=D+Y[a[$]]|0;R[W]=V,N[W]=D}}function h(z,j,R,N,U,Y,H){let W=c(z),V=Y?o.oddLineGain:32;for(let D=0;D<=t;D++)f[D]=(o.side[a[W+D-1]]+o.center[a[W+D]]|0)+o.side[a[W+D+1]]|0,g[D]=Math.imul(j[D]+N[D]|0,V),d[D]=n.uOnlyDelayLine?Math.imul(R[D]+R[D]|0,V):Math.imul(R[D]+U[D]|0,V);for(let D=0;D<l;D++){let $=D>>1,ce,le,ue;(D&1)===0?(ce=f[$],le=g[$],ue=d[$]):(ce=(f[$]+f[$+1]|0)>>1,le=(g[$]+g[$+1]|0)>>1,ue=(d[$]+d[$+1]|0)>>1),H.r[D]=Rt((ce+ue|0)>>16),H.b[D]=Rt((ce+le|0)>>16),H.g[D]=Rt((ce-((Math.imul(50,le)+Math.imul(130,ue)|0)>>8)|0)>>16)}}function x(z,j,R){let N=2*z*l*4;for(let U=0;U<l;U++,N+=4)u[N]=o.picture[Fe(j.r[U],-256,511)+256],u[N+1]=o.picture[Fe(j.g[U],-256,511)+256],u[N+2]=o.picture[Fe(j.b[U],-256,511)+256],u[N+3]=255;for(let U=0;U<l;U++,N+=4)u[N]=o.between[Fe(j.r[U]+R.r[U]|0,-512,1023)+512],u[N+1]=o.between[Fe(j.g[U]+R.g[U]|0,-512,1023)+512],u[N+2]=o.between[Fe(j.b[U]+R.b[U]|0,-512,1023)+512],u[N+3]=255}let y=()=>new Int32Array(t+1),m=()=>({r:new Int32Array(l),g:new Int32Array(l),b:new Int32Array(l)}),A=y(),v=y(),C=y(),M=y();p(i>0?-1:0,s(-1),A,v);let E=m(),k=m();for(let z=0;z<=e;z++){let j=s(z);z<e?(p(z,j,C,M),h(z,C,M,A,v,j,k),[A,C]=[C,A],[v,M]=[M,v]):(p(z-1,j,C,M),h(z-1,C,M,A,v,j,k)),z>0&&x(z-1,E,k),[E,k]=[k,E]}return{width:l,height:2*e,rgba:u}}function Rt(t){return t<<16>>16}function Fe(t,e,r){return t<e?e:t>r?r:t}var b=Math.fround,mr=Math.fround(.93650794);function Ve(t,e,r,n){let i=Math.trunc(t*r/2),o=Math.trunc(e*r/2);return n==="off"?{width:i,height:o}:{width:Math.ceil(b(i*mr)),height:o}}function hr(t,e,r){let n=Math.min(r,Math.max(0,Math.ceil(b(t-.5)))),i=Math.min(r,Math.max(n,Math.ceil(b(e-.5))));return{first:n,count:i-n}}function an(t,e,r,n,i,o){let s=r*o,a=n*o,c=b(r/n),l=b(b(t/e)*mr),u=1,f=1;i==="true"&&(l<c?u=b(l/c):f=b(c/l));let g=b(b(s*b(1-u))/2),d=b(b(s*b(1+u))/2),p=b(b(a*b(1-f))/2),h=b(b(a*b(1+f))/2),x=(y,m,A,v,C)=>{let M=b(b(y-m)/b(A-m));return b(b(b(.5+b(M*(v-1)))/v)*C)};return{width:s,height:a,columns:hr(g,d,s),rows:hr(p,h,a),textureX:y=>x(b(y+.5),g,d,r,t),textureY:y=>x(b(y+.5),p,h,n,e)}}var Re=b(1/3),Ge=b(1/3),Dt=[b(b(12-b(9*Re))-b(6*Ge)),b(b(-18+b(12*Re))+b(6*Ge)),b(6-b(2*Re))],dt=[b(-Re-b(6*Ge)),b(b(6*Re)+b(30*Ge)),b(b(-12*Re)-b(48*Ge)),b(b(8*Re)+b(24*Ge))];function ht(t){let e=Math.abs(t);if(e<1)return b(b(b(b(b(b(Dt[0]*e)*e)*e)+b(b(Dt[1]*e)*e))+Dt[2])/6);if(e<2){let r=b(b(b(dt[0]*e)*e)*e);return b(b(b(b(r+b(b(dt[1]*e)*e))+b(dt[2]*e))+dt[3])/6)}return 0}function pr(t,e){let r=new Int32Array(t.length*4),n=new Float32Array(t.length*4);return t.forEach((i,o)=>{let s=b(i+.5),a=Math.floor(s),c=b(s-a),l=[ht(b(c+1)),ht(c),ht(b(1-c)),ht(b(2-c))],u=b(b(b(l[0]+l[1])+l[2])+l[3]);for(let f=0;f<4;f++)r[o*4+f]=Math.min(Math.max(a-2+f,0),e-1),n[o*4+f]=b(l[f]/u)}),{index:r,weight:n}}var nt=Float32Array.from({length:256},(t,e)=>b(e/255));function Nt(t){return Math.round(b(255*Math.min(1,Math.max(0,t))))}function kt(t,e,r){if(!Number.isSafeInteger(r)||r<1)throw new RangeError(`invalid device scale: ${r}`);return t===2&&e==="off"&&r===1}function pt(t,e,r,n=1){let i=Ve(t.width,t.height,e,r),o=an(t.width,t.height,i.width,i.height,r,n),{columns:s,rows:a}=o,c=s.count===0||a.count===0;return{width:o.width,height:o.height,columns:s,rows:a,columnTaps:c?null:pr(Array.from({length:s.count},(l,u)=>o.textureX(s.first+u)),t.width),rowTaps:c?null:pr(Array.from({length:a.count},(l,u)=>o.textureY(a.first+u)),t.height)}}function Te(t,e,r,n=1){if(kt(e,r,n))return t;let{width:i,height:o,columns:s,rows:a,columnTaps:c,rowTaps:l}=pt(t,e,r,n),u=new Uint8ClampedArray(i*o*4);if(s.count===0||a.count===0)return{width:i,height:o,rgba:u};let f=s.count,g=t.rgba,d=new Float32Array(t.height*f*3);for(let p=0;p<t.height;p++){let h=p*t.width*4,x=p*f*3;for(let y=0;y<f;y++,x+=3){let m=0,A=0,v=0;for(let C=y*4;C<y*4+4;C++){let M=c.weight[C],E=h+c.index[C]*4;m=b(m+b(M*nt[g[E]])),A=b(A+b(M*nt[g[E+1]])),v=b(v+b(M*nt[g[E+2]]))}d[x]=m,d[x+1]=A,d[x+2]=v}}for(let p=0;p<a.count;p++){let h=((a.first+p)*i+s.first)*4;for(let x=0;x<f;x++,h+=4){let y=0,m=0,A=0;for(let v=p*4;v<p*4+4;v++){let C=l.weight[v],M=(l.index[v]*f+x)*3;y=b(y+b(C*d[M])),m=b(m+b(C*d[M+1])),A=b(A+b(C*d[M+2]))}u[h]=Nt(y),u[h+1]=Nt(m),u[h+2]=Nt(A),u[h+3]=255}}return{width:i,height:o,rgba:u}}var cn=`#version 300 es
// One triangle that covers the viewport.
void main() {
  vec2 corner = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
}`,gr=`
int add(int a, int b) { return int(uint(a) + uint(b)); }
int subtract(int a, int b) { return int(uint(a) - uint(b)); }
int multiply(int a, int b) { return int(uint(a) * uint(b)); }
int shiftRight(int value, int bits) { return value >= 0 ? value >> bits : ~((~value) >> bits); }
int wrap16(int value) {
  int low = int(uint(value) & 0xffffu);
  return low >= 0x8000 ? low - 0x10000 : low;
}`,ln=`#version 300 es
precision highp float;
precision highp int;
precision highp usampler2D;

uniform usampler2D indices;
uniform int width;
uniform int height;
uniform int firstRasterLine;
uniform int oddLineGain;
uniform int uOnlyDelayLine;
uniform int side[16];
uniform int center[16];
uniform int evenU[16];
uniform int evenV[16];
uniform int oddU[16];
uniform int oddV[16];
out ivec4 channels;
${gr}

bool isOddRow(int row) {
  return ((firstRasterLine + row) & 1) != 0;
}

// VICE's draw buffer: rows back to back, so a column beyond either end of a
// row is the adjacent row's, and index 0 on the lines around the frame.
int pixel(int row, int column) {
  int position = row * width + column;
  if (position < 0 || position >= width * height) {
    return 0;
  }
  uint index = texelFetch(indices, ivec2(position % width, position / width), 0).r;
  return int(min(index, 15u));
}

ivec2 chromaSums(int row, bool odd, int x) {
  int u = 0;
  int v = 0;
  for (int k = -2; k <= 1; k++) {
    int index = pixel(row, x + k);
    u = add(u, odd ? oddU[index] : evenU[index]);
    v = add(v, odd ? oddV[index] : evenV[index]);
  }
  return ivec2(u, v);
}

// Luma, U, and V of channel row y at column x. The row after the last repeats
// the last row with the next raster line's tables and gain.
ivec3 signalAt(int y, int x) {
  int pixelRow = y < height ? y : height - 1;
  bool odd = isOddRow(y);
  int gain = odd ? oddLineGain : 32;
  ivec2 sums = chromaSums(pixelRow, odd, x);
  int previousRow = y > 0 ? y - 1 : (firstRasterLine > 0 ? -1 : 0);
  ivec2 previous = chromaSums(previousRow, isOddRow(y - 1), x);
  int luma = add(add(side[pixel(pixelRow, x - 1)], center[pixel(pixelRow, x)]), side[pixel(pixelRow, x + 1)]);
  int u = multiply(add(sums.x, previous.x), gain);
  int v = uOnlyDelayLine != 0 ? multiply(add(sums.y, sums.y), gain) : multiply(add(sums.y, previous.y), gain);
  return ivec3(luma, u, v);
}

void main() {
  ivec2 position = ivec2(gl_FragCoord.xy);
  int x = position.x / 2;
  ivec3 value = signalAt(position.y, x);
  if ((position.x & 1) != 0) {
    ivec3 next = signalAt(position.y, x + 1);
    value = ivec3(shiftRight(add(value.x, next.x), 1), shiftRight(add(value.y, next.y), 1),
      shiftRight(add(value.z, next.z), 1));
  }
  int r = wrap16(shiftRight(add(value.x, value.z), 16));
  int b = wrap16(shiftRight(add(value.x, value.y), 16));
  int g = wrap16(shiftRight(subtract(value.x, shiftRight(add(multiply(50, value.y), multiply(130, value.z)), 8)), 16));
  channels = ivec4(r, g, b, 0);
}`,un=`#version 300 es
precision highp float;
precision highp int;
precision highp isampler2D;
precision highp usampler2D;

uniform isampler2D channels;
uniform usampler2D pictureCurve;
uniform usampler2D betweenCurve;
out uvec4 frame;
${gr}

uint picture(int channel) {
  return texelFetch(pictureCurve, ivec2(clamp(channel, -256, 511) + 256, 0), 0).r;
}

uint between(int sum) {
  return texelFetch(betweenCurve, ivec2(clamp(sum, -512, 1023) + 512, 0), 0).r;
}

void main() {
  ivec2 position = ivec2(gl_FragCoord.xy);
  int row = position.y / 2;
  ivec4 current = texelFetch(channels, ivec2(position.x, row), 0);
  if ((position.y & 1) == 0) {
    frame = uvec4(picture(current.r), picture(current.g), picture(current.b), 255u);
  } else {
    ivec4 next = texelFetch(channels, ivec2(position.x, row + 1), 0);
    frame = uvec4(between(add(current.r, next.r)), between(add(current.g, next.g)),
      between(add(current.b, next.b)), 255u);
  }
}`,fn=`#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
precision highp isampler2D;
precision highp usampler2D;

uniform usampler2D frame;
uniform isampler2D columnIndices;
uniform sampler2D columnWeights;
uniform isampler2D rowIndices;
uniform sampler2D rowWeights;
uniform sampler2D unitValues;
uniform int outputHeight;
uniform ivec2 firstPixel;
uniform ivec2 pixelCount;
uniform int unfiltered;
// Always 0, but unknown to the compiler; see product().
uniform uint zero;
out vec4 color;

float unit(uint value) {
  return texelFetch(unitValues, ivec2(int(value), 0), 0).r;
}

// Each product rounds before it is added, as on the CPU; a fused multiply-add
// rounds once and moves presented pixels by 1. GLSL ES cannot turn fusing off,
// and the drivers' fast math reassociates arithmetic barriers such as a
// multiplication by a uniform one, so the product's bits pass through an
// integer exclusive or with a uniform zero: only a rounded float32 has bits.
float product(float weight, float value) {
  return uintBitsToFloat(floatBitsToUint(weight * value) ^ zero);
}

// Rounds half away from zero, as the CPU's Math.round does for these values.
// The scaled value is a product too: fused into the subtraction below, it
// would round half a step the CPU has already rounded up. scaled - whole is
// exact for any scaled in 0...255.
float unitByte(float value) {
  float scaled = product(255.0, clamp(value, 0.0, 1.0));
  float whole = floor(scaled);
  return scaled - whole >= 0.5 ? whole + 1.0 : whole;
}

void main() {
  // The canvas's first row is the framebuffer's last.
  ivec2 position = ivec2(int(gl_FragCoord.x), outputHeight - 1 - int(gl_FragCoord.y));
  if (unfiltered != 0) {
    color = vec4(texelFetch(frame, position, 0)) / 255.0;
    return;
  }
  ivec2 local = position - firstPixel;
  if (any(lessThan(local, ivec2(0))) || any(greaterThanEqual(local, pixelCount))) {
    color = vec4(0.0);
    return;
  }
  ivec4 columns = texelFetch(columnIndices, ivec2(local.x, 0), 0);
  vec4 columnWeight = texelFetch(columnWeights, ivec2(local.x, 0), 0);
  ivec4 rows = texelFetch(rowIndices, ivec2(local.y, 0), 0);
  vec4 rowWeight = texelFetch(rowWeights, ivec2(local.y, 0), 0);
  float r = 0.0;
  float g = 0.0;
  float b = 0.0;
  for (int k = 0; k < 4; k++) {
    float hr = 0.0;
    float hg = 0.0;
    float hb = 0.0;
    for (int m = 0; m < 4; m++) {
      uvec4 texel = texelFetch(frame, ivec2(columns[m], rows[k]), 0);
      float w = columnWeight[m];
      hr = hr + product(w, unit(texel.r));
      hg = hg + product(w, unit(texel.g));
      hb = hb + product(w, unit(texel.b));
    }
    float w = rowWeight[k];
    r = r + product(w, hr);
    g = g + product(w, hg);
    b = b + product(w, hb);
  }
  color = vec4(unitByte(r), unitByte(g), unitByte(b), 255.0) / 255.0;
}`,X=Object.freeze({indices:0,channels:1,pictureCurve:2,betweenCurve:3,frame:4,columnIndices:5,columnWeights:6,rowIndices:7,rowWeights:8,unitValues:9}),dn=8,He=class extends Error{};function hn(t){let e=t.createElement("canvas");e.width=e.height=1;let r=e.getContext("webgl2",{alpha:!0,premultipliedAlpha:!0,antialias:!1,depth:!1,stencil:!1,preserveDrawingBuffer:!1,powerPreference:"default"});if(!r)return null;let n=null,i=!1;e.addEventListener("webglcontextlost",x=>{x.preventDefault(),i=!0,n=null}),e.addEventListener("webglcontextrestored",()=>{i=!1});function o(x,y){let m=r.createShader(x);if(r.shaderSource(m,y),r.compileShader(m),!r.getShaderParameter(m,r.COMPILE_STATUS))throw new He(r.getShaderInfoLog(m)??"shader compilation failed");return m}function s(x,y){let m=r.createProgram();if(r.attachShader(m,o(r.VERTEX_SHADER,cn)),r.attachShader(m,o(r.FRAGMENT_SHADER,x)),r.linkProgram(m),!r.getProgramParameter(m,r.LINK_STATUS))throw new He(r.getProgramInfoLog(m)??"program link failed");let A=new Proxy({},{get:(v,C)=>v[C]??=r.getUniformLocation(m,C)});r.useProgram(m);for(let v of y)r.uniform1i(A[v],X[v]);return{program:m,uniforms:A}}function a(x){let y=r.createTexture();return r.activeTexture(r.TEXTURE0+x),r.bindTexture(r.TEXTURE_2D,y),r.texParameteri(r.TEXTURE_2D,r.TEXTURE_MIN_FILTER,r.NEAREST),r.texParameteri(r.TEXTURE_2D,r.TEXTURE_MAG_FILTER,r.NEAREST),r.texParameteri(r.TEXTURE_2D,r.TEXTURE_WRAP_S,r.CLAMP_TO_EDGE),r.texParameteri(r.TEXTURE_2D,r.TEXTURE_WRAP_T,r.CLAMP_TO_EDGE),y}function c(x,y,m,A,v,C,M,E){r.activeTexture(r.TEXTURE0+x),r.bindTexture(r.TEXTURE_2D,y),r.texImage2D(r.TEXTURE_2D,0,m,A,v,0,C,M,E)}function l(x,y,m,A){let v=a(x),C=r.createFramebuffer(),M="";return{handle:v,framebuffer:C,resize(E,k){if(M!==`${E}x${k}`){if(c(x,v,y,E,k,m,A,null),r.bindFramebuffer(r.FRAMEBUFFER,C),r.framebufferTexture2D(r.FRAMEBUFFER,r.COLOR_ATTACHMENT0,r.TEXTURE_2D,v,0),r.checkFramebufferStatus(r.FRAMEBUFFER)!==r.FRAMEBUFFER_COMPLETE)throw new He("incomplete framebuffer");M=`${E}x${k}`}}}}function u(){r.pixelStorei(r.UNPACK_ALIGNMENT,1),r.pixelStorei(r.PACK_ALIGNMENT,1),r.disable(r.BLEND),r.disable(r.DITHER);let x=r.createVertexArray();r.bindVertexArray(x);let y=s(ln,["indices"]),m=s(un,["channels","pictureCurve","betweenCurve"]),A=s(fn,["frame","columnIndices","columnWeights","rowIndices","rowWeights","unitValues"]);r.uniform1ui(A.uniforms.zero,0);let v={picture:a(X.pictureCurve),between:a(X.betweenCurve)},C={columnIndices:a(X.columnIndices),columnWeights:a(X.columnWeights),rowIndices:a(X.rowIndices),rowWeights:a(X.rowWeights)};return c(X.unitValues,a(X.unitValues),r.R32F,256,1,r.RED,r.FLOAT,nt),{limit:Math.min(r.getParameter(r.MAX_TEXTURE_SIZE),...r.getParameter(r.MAX_VIEWPORT_DIMS)),channels:y,frame:m,present:A,curves:v,taps:C,channelRows:l(X.channels,r.RGBA16I,r.RGBA_INTEGER,r.SHORT),frameTexture:l(X.frame,r.RGBA8UI,r.RGBA_INTEGER,r.UNSIGNED_BYTE),images:new Map,boundImage:null,tablesKey:null,tapsKey:null}}function f(x,y){let m=x.images.get(y);if(m)x.images.delete(y);else{if(m=a(X.indices),c(X.indices,m,r.R8UI,y.width,y.height,r.RED_INTEGER,r.UNSIGNED_BYTE,y.indices),x.images.size>=dn){let[A,v]=x.images.entries().next().value;x.images.delete(A),r.deleteTexture(v)}x.boundImage=null}x.images.set(y,m),x.boundImage!==y&&(r.activeTexture(r.TEXTURE0+X.indices),r.bindTexture(r.TEXTURE_2D,m),x.boundImage=y)}function g(x,y){let m=JSON.stringify(y);if(x.tablesKey===m)return;let A=Lt(y),{uniforms:v}=x.channels;r.useProgram(x.channels.program);for(let C of["side","center","evenU","evenV","oddU","oddV"])r.uniform1iv(v[C],A[C]);r.uniform1i(v.oddLineGain,A.oddLineGain),r.uniform1i(v.uOnlyDelayLine,y.uOnlyDelayLine?1:0),c(X.pictureCurve,x.curves.picture,r.R8UI,768,1,r.RED_INTEGER,r.UNSIGNED_BYTE,A.picture),c(X.betweenCurve,x.curves.between,r.R8UI,1536,1,r.RED_INTEGER,r.UNSIGNED_BYTE,A.between),x.tablesKey=m}function d(x,y,m){if(x.tapsKey===m)return;let{columns:A,rows:v,columnTaps:C,rowTaps:M}=y;if(C){let{taps:E}=x;c(X.columnIndices,E.columnIndices,r.RGBA32I,A.count,1,r.RGBA_INTEGER,r.INT,C.index),c(X.columnWeights,E.columnWeights,r.RGBA32F,A.count,1,r.RGBA,r.FLOAT,C.weight),c(X.rowIndices,E.rowIndices,r.RGBA32I,v.count,1,r.RGBA_INTEGER,r.INT,M.index),c(X.rowWeights,E.rowWeights,r.RGBA32F,v.count,1,r.RGBA,r.FLOAT,M.weight)}x.tapsKey=m}function p(x,y,m,A,v){r.bindFramebuffer(r.FRAMEBUFFER,m),r.viewport(0,0,A,v),r.useProgram(x[y].program),r.drawArrays(r.TRIANGLES,0,3)}function h(x,y,m,A,v,C){n??=u();let M=n,{width:E,height:k}=x,z=2*E;if([E,k,z,2*k,m.width,m.height].some(U=>U>M.limit)||Math.max(m.columns.count,m.rows.count)>M.limit||((e.width<m.width||e.height<m.height)&&(e.width=Math.max(e.width,m.width),e.height=Math.max(e.height,m.height)),r.drawingBufferWidth<e.width||r.drawingBufferHeight<e.height))return!1;f(M,x),g(M,y),d(M,m,JSON.stringify([E,k,A,v,C])),M.channelRows.resize(z,k+1),r.useProgram(M.channels.program);let{uniforms:R}=M.channels;r.uniform1i(R.width,E),r.uniform1i(R.height,k),r.uniform1i(R.firstRasterLine,Pt(E,k)),p(M,"channels",M.channelRows.framebuffer,z,k+1),M.frameTexture.resize(z,2*k),p(M,"frame",M.frameTexture.framebuffer,z,2*k),r.useProgram(M.present.program);let N=M.present.uniforms;return r.uniform1i(N.outputHeight,m.height),r.uniform1i(N.unfiltered,kt(A,v,C)?1:0),r.uniform2i(N.firstPixel,m.columns.first,m.rows.first),r.uniform2i(N.pixelCount,m.columnTaps?m.columns.count:0,m.rowTaps?m.rows.count:0),p(M,"present",null,m.width,m.height),!r.isContextLost()}return{canvas:e,gl:r,get usable(){return!i&&!r.isContextLost()},draw(x,y,m,A,v,C,M){if(i||r.isContextLost())return!1;try{if(!h(y,m,A,v,C,M))return!1;let{width:E,height:k}=A;return x.drawImage(e,0,e.height-k,E,k,0,0,E,k),!0}catch(E){if(E instanceof He)return n=null,i=!0,!1;throw E}},read(x,y,m,A,v,C){if(!h(x,y,m,A,v,C))return null;let{width:M,height:E}=m,k=new Uint8Array(M*E*4);r.readPixels(0,0,M,E,r.RGBA,r.UNSIGNED_BYTE,k);let z=new Uint8ClampedArray(k.length),j=M*4;for(let R=0;R<E;R++)z.set(k.subarray((E-1-R)*j,(E-R)*j),R*j);return z}}}function pn(){let r=new Uint8Array(312);for(let n=0;n<r.length;n++)r[n]=n*7+Math.floor(n/24)*5&15;return{width:24,height:13,indices:r}}function mn(t){return gn(t).every(e=>e.differences===0)}function gn(t){let e=pn(),r={brightness:1100,contrast:1300,saturation:1400,tint:1080,gamma:1100,blur:600,scanlineShade:700,oddLineOffset:900,oddLinePhase:1250,uOnlyDelayLine:!1,model:"6569R1"},n=rt(e,r),i=[];for(let[o,s,a]of[[3,"true",1],[2,"true",2],[2,"off",1]]){let c=Te(n,o,s,a),l=pt(n,o,s,a),u=t.read(e,r,l,o,s,a),f=u?.length===c.rgba.length?0:1/0,g=0,d=null;for(let p=0;u&&f!==1/0&&p<u.length;p++){let h=Math.abs(u[p]-c.rgba[p]);h&&(f+=1,g=Math.max(g,h),d??={index:p,actual:u[p],expected:c.rgba[p]})}i.push({scale:o,aspectMode:s,deviceScale:a,differences:f,largest:g,first:d})}return i}var We;function bn(){if(We===void 0){We=null;try{let t=typeof document>"u"?null:hn(document);t&&mn(t)&&(We=t)}catch{We=null}}return We?.usable?We:null}function br(t,{settings:e,scale:r,aspectMode:n,deviceScale:i}){let o=bn();if(!o)return null;let s={width:2*t.width,height:2*t.height},a=pt(s,r,n,i),c=Ve(s.width,s.height,r,n),l=null,u=null,f=null,g=()=>l??=rt(t,e);return{width:c.width,height:c.height,get rgba(){return u??=Te(g(),r,n),u.rgba},device:{width:a.width,height:a.height,draw(d){if(o.draw(d,t,e,a,r,n,i))return!0;f??=Te(g(),r,n,i);let p=d.createImageData(a.width,a.height);return p.data.set(f.rgba),d.putImageData(p,0,0),!1}}}}function Ut(t){return Be(t)==="2x"?2:3}function _t(t,{width:e,height:r},n){return Ve(2*e,2*r,Ut(t),n?"true":"off")}function xr(t,{settings:e,chipRevision:r,output:n,aspectCorrection:i,deviceScale:o}){return br(t,{settings:tt(e,r),scale:Ut(n),aspectMode:i?"true":"off",deviceScale:o})}function wr(t,{settings:e,chipRevision:r,output:n,aspectCorrection:i,deviceScale:o}){let s=Ut(n),a=i?"true":"off",c=rt(t,tt(e,r));if(o===1)return Te(c,s,a);let l=Te(c,s,a,o),{width:u,height:f}=Ve(c.width,c.height,s,a),g=null;return{width:u,height:f,device:l,get rgba(){return g??=Te(c,s,a),g.rgba}}}var Z=Math.fround,mt=t=>Math.fround(Number(t));function yr(t){let e=Z(t.saturation/1e3),r=Z(Z(t.tint/Z(2e3/50))-25),n=jt(t),i=o=>{let s=Math.min(Math.max(ie(Z(o+.5)),0),255);return Math.min(ie(Z(n.g(s)+.5)),255)};return dr(t.model).map(o=>{let s=Z(o.p*e),a=Z(Z(o.q+r)*e),c=Z(o.y+Z(mt("1.402")*a)),l=Z(Z(o.y-Z(mt("0.344136")*s))-Z(mt("0.714136")*a)),u=Z(o.y+Z(mt("1.772")*s));return Uint8ClampedArray.of(i(c),i(l),i(u))})}var it=Object.freeze([Object.freeze({id:"vice-default",entries:Object.freeze([Object.freeze([0,0]),Object.freeze([16777215,1]),Object.freeze([11484248,2]),Object.freeze([8319958,3]),Object.freeze([11157749,4]),Object.freeze([6477106,5]),Object.freeze([2899436,6]),Object.freeze([16777030,7]),Object.freeze([12018462,8]),Object.freeze([7820032,9]),Object.freeze([15629205,10]),Object.freeze([6447714,11]),Object.freeze([9737364,12]),Object.freeze([12058502,13]),Object.freeze([7570943,14]),Object.freeze([13487565,15])])}),Object.freeze({id:"hawkeye",entries:Object.freeze([Object.freeze([13013554,8]),Object.freeze([16777083,7]),Object.freeze([16777215,1]),Object.freeze([12282449,2]),Object.freeze([0,0]),Object.freeze([8487297,11]),Object.freeze([14417822,13]),Object.freeze([11974326,12]),Object.freeze([14737632,15]),Object.freeze([11640575,14]),Object.freeze([11138047,3]),Object.freeze([9271552,9]),Object.freeze([16100246,10]),Object.freeze([6902773,6]),Object.freeze([10020177,5]),Object.freeze([12545787,4])])}),Object.freeze({id:"iron-lord",entries:Object.freeze([Object.freeze([12057535,13]),Object.freeze([16513931,7]),Object.freeze([15722983,15]),Object.freeze([15696799,10]),Object.freeze([14195803,8]),Object.freeze([16579068,1]),Object.freeze([8344327,9]),Object.freeze([5723987,11]),Object.freeze([1645849,0]),Object.freeze([10725287,12]),Object.freeze([9648716,2]),Object.freeze([5194968,6]),Object.freeze([13794797,4]),Object.freeze([10721279,14]),Object.freeze([11991802,3]),Object.freeze([6999919,5])])}),Object.freeze({id:"armalyte",entries:Object.freeze([Object.freeze([1645849,0]),Object.freeze([10725287,12]),Object.freeze([15727079,15]),Object.freeze([5723987,11]),Object.freeze([5194968,6]),Object.freeze([8344327,9]),Object.freeze([10721279,14]),Object.freeze([15696799,10]),Object.freeze([11991802,3]),Object.freeze([16579068,1]),Object.freeze([14195803,8]),Object.freeze([16513931,7]),Object.freeze([9648716,2]),Object.freeze([6999919,5]),Object.freeze([12057535,13])])}),Object.freeze({id:"c64gfx",entries:Object.freeze([Object.freeze([0,0]),Object.freeze([3421059,6]),Object.freeze([5131854,11]),Object.freeze([5389824,9]),Object.freeze([6068316,5]),Object.freeze([7171260,14]),Object.freeze([7683389,2]),Object.freeze([7763574,12]),Object.freeze([8107188,3]),Object.freeze([8148271,8]),Object.freeze([8209544,4]),Object.freeze([10476447,13]),Object.freeze([10724259,15]),Object.freeze([10973039,10]),Object.freeze([13356156,7]),Object.freeze([16777215,1])])}),Object.freeze({id:"pepto-default",entries:Object.freeze([Object.freeze([0,0]),Object.freeze([16777215,1]),Object.freeze([8467256,2]),Object.freeze([7720648,3]),Object.freeze([9321623,4]),Object.freeze([5680205,5]),Object.freeze([3026075,6]),Object.freeze([15593841,7]),Object.freeze([9326633,8]),Object.freeze([5584896,9]),Object.freeze([12872817,10]),Object.freeze([4868682,11]),Object.freeze([8092539,12]),Object.freeze([11141023,13]),Object.freeze([7368171,14]),Object.freeze([11711154,15])])}),Object.freeze({id:"source-56f2",entries:Object.freeze([Object.freeze([0,0]),Object.freeze([16777215,1]),Object.freeze([12282449,2]),Object.freeze([11138047,3]),Object.freeze([13463508,4]),Object.freeze([9037185,5]),Object.freeze([6902773,6]),Object.freeze([16777083,7]),Object.freeze([13013554,8]),Object.freeze([9271552,9]),Object.freeze([16100246,10]),Object.freeze([8487297,11]),Object.freeze([11974326,12]),Object.freeze([13500358,13]),Object.freeze([11640575,14]),Object.freeze([14737632,15])])}),Object.freeze({id:"source-249805",entries:Object.freeze([Object.freeze([0,0]),Object.freeze([9689580,3]),Object.freeze([10771396,4]),Object.freeze([5783995,6]),Object.freeze([15400328,7]),Object.freeze([10442049,8]),Object.freeze([10132122,12])])}),Object.freeze({id:"aseprite",entries:Object.freeze([Object.freeze([0,0]),Object.freeze([16777215,1]),Object.freeze([8535605,2]),Object.freeze([7582908,3]),Object.freeze([8669074,4]),Object.freeze([6528339,5]),Object.freeze([3946120,6]),Object.freeze([12766333,7]),Object.freeze([8803889,8]),Object.freeze([5587472,9]),Object.freeze([11627876,10]),Object.freeze([5263440,11]),Object.freeze([7895160,12]),Object.freeze([10607762,13]),Object.freeze([7630271,14]),Object.freeze([10461087,15])])})]);function gt({r:t,g:e,b:r}){let n=p=>{let h=p/255;return h<=.04045?h/12.92:Math.pow((h+.055)/1.055,2.4)},i=n(t),o=n(e),s=n(r),a=i*.4124564+o*.3575761+s*.1804375,c=i*.2126729+o*.7151522+s*.072175,l=i*.0193339+o*.119192+s*.9503041,u=p=>p>.008856?Math.pow(p,1/3):7.787*p+16/116,f=u(a/.95047),g=u(c),d=u(l/1.08883);return{L:116*g-16,a:500*(f-g),b:200*(g-d)}}function vr(t,e){let r=Math.sqrt(t.a*t.a+t.b*t.b),n=Math.sqrt(e.a*e.a+e.b*e.b),i=(r+n)/2,o=.5*(1-Math.sqrt(Math.pow(i,7)/(Math.pow(i,7)+Math.pow(25,7)))),s=t.a*(1+o),a=e.a*(1+o),c=Math.sqrt(s*s+t.b*t.b),l=Math.sqrt(a*a+e.b*e.b),u=(H,W)=>{if(H===0&&W===0)return 0;let V=Math.atan2(W,H)*180/Math.PI;return V<0&&(V+=360),V},f=u(s,t.b),g=u(a,e.b),d=e.L-t.L,p=l-c,h;c*l===0?h=0:Math.abs(g-f)<=180?h=g-f:g-f>180?h=g-f-360:h=g-f+360;let x=2*Math.sqrt(c*l)*Math.sin(h*Math.PI/360),y=(t.L+e.L)/2,m=(c+l)/2,A;c*l===0?A=f+g:Math.abs(f-g)<=180?A=(f+g)/2:f+g<360?A=(f+g+360)/2:A=(f+g-360)/2;let v=1-.17*Math.cos((A-30)*Math.PI/180)+.24*Math.cos(2*A*Math.PI/180)+.32*Math.cos((3*A+6)*Math.PI/180)-.2*Math.cos((4*A-63)*Math.PI/180),C=30*Math.exp(-Math.pow((A-275)/25,2)),M=2*Math.sqrt(Math.pow(m,7)/(Math.pow(m,7)+Math.pow(25,7))),E=(y-50)*(y-50),k=1+.015*E/Math.sqrt(20+E),z=1+.045*m,j=1+.015*m*v,R=-Math.sin(2*C*Math.PI/180)*M,N=d/k,U=p/z,Y=x/j;return Math.sqrt(N*N+U*U+Y*Y+R*U*Y)}function Ar(t){let e=t.length;if(e===0)return[];let r=t[0].length;if(r<e)throw new RangeError("assignment requires at least as many columns as rows");let n=new Float64Array(e+1),i=new Float64Array(r+1),o=new Int32Array(r+1),s=new Int32Array(r+1);for(let c=1;c<=e;c++){o[0]=c;let l=0,u=new Float64Array(r+1).fill(Number.MAX_VALUE),f=new Uint8Array(r+1);do{f[l]=1;let g=o[l],d=Number.MAX_VALUE,p=0;for(let h=1;h<=r;h++){if(f[h])continue;let x=t[g-1][h-1]-n[g]-i[h];x<u[h]&&(u[h]=x,s[h]=l),u[h]<d&&(d=u[h],p=h)}for(let h=0;h<=r;h++)f[h]?(n[o[h]]+=d,i[h]-=d):u[h]-=d;l=p}while(o[l]!==0);do{let g=s[l];o[l]=o[g],l=g}while(l!==0)}let a=new Array(e).fill(0);for(let c=1;c<=r;c++)o[c]>0&&o[c]<=e&&(a[o[c]-1]=c-1);return a}var ne=new WeakMap,F=class extends Error{constructor(e,r,n={}){super(`${e}: ${r}`),this.name="C64ImportError",this.domain=e,this.code=r,this.details=Object.freeze({...n})}};function S(t,e,r){throw new F(t,e,r)}function P({r:t,g:e,b:r}){return t<<16|e<<8|r}function pe(t){return(!t||![t.r,t.g,t.b].every(e=>Number.isInteger(e)&&e>=0&&e<=255))&&S("mapping","invalidRGBColor"),Object.freeze({r:t.r,g:t.g,b:t.b})}var Ie=Object.freeze([0,16777215,11484248,8319958,11157749,6477106,2899436,16777030,12018462,7820032,15629205,6447714,9737364,12058502,7570943,13487565].map(t=>Object.freeze({r:t>>16,g:t>>8&255,b:t&255}))),xn=Object.freeze(["black","white","red","cyan","purple","green","blue","yellow","orange","brown","light red","dark gray","gray","light green","light blue","light gray"]),J=Object.freeze({maximumPixelCount:16777216,maximumDimension:16384});function Qt(t,e){(!Number.isSafeInteger(t)||!Number.isSafeInteger(e)||t<=0||e<=0)&&S("preparation","invalidDimensions",{width:t,height:e});let r=t*e*4;return Number.isSafeInteger(r)||S("preparation","dimensionOverflow",{width:t,height:e}),r}function ee(t,e,r=J){(r===null||typeof r!="object"||Array.isArray(r))&&S("preparation","invalidLimits");let n={maximumPixelCount:r.maximumPixelCount??J.maximumPixelCount,maximumDimension:r.maximumDimension??J.maximumDimension};(!Number.isSafeInteger(n.maximumPixelCount)||!Number.isSafeInteger(n.maximumDimension)||n.maximumPixelCount<=0||n.maximumDimension<=0)&&S("preparation","invalidLimits");let i=Qt(t,e);return(t>n.maximumDimension||e>n.maximumDimension||i/4>n.maximumPixelCount)&&S("preparation","imageTooLarge",{width:t,height:e,...n}),i}function Ee(t,e="preparation"){return!(t instanceof Uint8Array)&&!(t instanceof Uint8ClampedArray)&&S(e,"invalidByteBuffer"),t}function bt(t,e){Array.isArray(e)||S("mapping","invalidMappings");let r=new Set(t.map(P)),n=new Set,i=new Map;for(let o of e){let s=pe(o.sourceColor),a=P(s),c=o.targetIndex;r.has(a)||S("mapping","missingSourceColor",{sourceColor:s}),(!Number.isInteger(c)||c<0||c>15)&&S("mapping","invalidTargetIndex",{targetIndex:c}),i.has(a)&&S("mapping","duplicateSourceColor",{sourceColor:s}),n.has(c)&&S("mapping","duplicateTargetIndex",{targetIndex:c}),i.set(a,c),n.add(c)}for(let o of t)i.has(P(o))||S("mapping","missingSourceColor",{sourceColor:o});return i}function Or(t,e,r=it){return xt(t,e,r)?.targets??null}function xt(t,e,r=it){if(t.length===0)return null;let n=[],i=null;for(let s of r){let a=new Map(s.entries),c=new Set(s.ambiguousColors??[]);if(!t.every(u=>a.has(P(u))||c.has(P(u))))continue;if(t.some(u=>c.has(P(u))))return null;let l=t.map(u=>a.get(P(u)));if(!l.some(u=>u===void 0)){if(new Set(l).size!==l.length||i&&l.some((u,f)=>u!==i[f]))return null;i=l,n.push(s.id),n.push(...s.aliases??[])}}if(!i)return null;let o=new Set(e);return i.every(s=>o.has(s))?{targets:i,paletteIDs:n.sort()}:null}function wn(t,e){let r=[...new Map(e.map(o=>[P(o),o])).values()],n=[],i=new Set;for(let o of t){let s=null,a=1/0,c=!1;for(let l of r){let u=(o.r-l.r)**2+(o.g-l.g)**2+(o.b-l.b)**2;u<a?(s=l,a=u,c=!1):u===a&&(c=!0)}if(!s||a>48||c||i.has(P(s)))return null;n.push(s),i.add(P(s))}return n}function Ir(t,e){if(!e?.isIndexed||!e.palette)return null;let r=wn(t,e.palette);return r?xt(r,Array.from({length:16},(n,i)=>i)):null}var Er=new WeakSet;function Cr(t){return Er.has(t)}function Mr(t){let e=Ee(t,"pngMetadata"),r=[137,80,78,71,13,10,26,10];(e.length<8||!r.every((o,s)=>e[s]===o))&&S("pngMetadata","invalidSignature"),e.length<33&&S("pngMetadata","truncatedChunk");let n=o=>e[o]*16777216+(e[o+1]<<16)+(e[o+2]<<8)+e[o+3];String.fromCharCode(...e.subarray(12,16))!=="IHDR"&&S("pngMetadata","invalidChunkOrder",{chunk:String.fromCharCode(...e.subarray(12,16))}),n(8)!==13&&S("pngMetadata","invalidHeader");let i=4294967295;for(let o=12;o<29;o++){i^=e[o];for(let s=0;s<8;s++)i=i&1?3988292384^i>>>1:i>>>1}return(i^4294967295)>>>0!==n(29)&&S("pngMetadata","invalidChunkChecksum",{chunk:"IHDR"}),Sr(e,16)}function Sr(t,e){let r=c=>t[c]*16777216+(t[c+1]<<16)+(t[c+2]<<8)+t[c+3],n=r(e),i=r(e+4),o=t[e+8],s=t[e+9],a={0:[1,2,4,8,16],2:[8,16],3:[1,2,4,8],4:[8,16],6:[8,16]};return(!n||!i||n>2147483647||i>2147483647||!a[s]?.includes(o)||t[e+10]!==0||t[e+11]!==0||t[e+12]>1)&&S("pngMetadata","invalidHeader"),{width:n,height:i,bitDepth:o,colorType:s,interlaceMethod:t[e+12]}}function Bt(t){let e=Ee(t,"pngMetadata"),r=[137,80,78,71,13,10,26,10],n=(f,g)=>S("pngMetadata",f,g===void 0?{}:{chunk:g});(e.length<8||!r.every((f,g)=>e[g]===f))&&n("invalidSignature");let i=f=>e[f]*16777216+(e[f+1]<<16)+(e[f+2]<<8)+e[f+3],o=(f,g)=>{let d=4294967295;for(let p=f;p<g;p++){d^=e[p];for(let h=0;h<8;h++)d=d&1?3988292384^d>>>1:d>>>1}return(d^4294967295)>>>0},s=8,a=null,c=null,l=null,u=!1;for(;s<e.length;){e.length-s<12&&n("truncatedChunk");let f=i(s),g=s+8,d=g+f;(f>2147483647||f>e.length-s-12)&&n("truncatedChunk");let p=Array.from(e.subarray(s+4,g));(!p.every(x=>x>=65&&x<=90||x>=97&&x<=122)||p[2]&32)&&n("invalidChunkType");let h=String.fromCharCode(...p);if(!a&&h!=="IHDR"&&n("invalidChunkOrder",h),h==="IHDR"&&f!==13&&n("invalidHeader"),h==="PLTE"&&(f===0||f>768||f%3)&&n("invalidPalette"),h==="tRNS"&&(f===0||f>256)&&n("invalidTransparency"),h==="IEND"&&f!==0&&n("invalidChunkOrder",h),["IHDR","PLTE","tRNS","IEND"].includes(h)&&o(s+4,d)!==i(d)&&n("invalidChunkChecksum",h),h==="IHDR")(a||s!==8)&&n("invalidChunkOrder",h),a=Sr(e,g);else if(h==="PLTE"){(u||c||l)&&n("invalidChunkOrder",h),([0,4].includes(a.colorType)||a.colorType===3&&f/3>2**a.bitDepth)&&n("invalidPalette"),c=[];for(let x=g;x<d;x+=3)c.push(Object.freeze({r:e[x],g:e[x+1],b:e[x+2]}))}else if(h==="tRNS")(u||l)&&n("invalidChunkOrder",h),a.colorType===3?(!c||f>c.length)&&n("invalidTransparency"):a.colorType===0?f!==2&&n("invalidTransparency"):a.colorType===2?f!==6&&n("invalidTransparency"):n("invalidTransparency"),l=Array.from(e.subarray(g,d));else if(h==="IDAT")a.colorType===3&&!c&&n("invalidPalette"),u=!0;else if(h==="IEND"){u||n("missingImageData");let x=a.colorType===3,y=x?[...l??[],...new Array(c.length-(l?.length??0)).fill(255)]:null,m=null;x&&[16,17].includes(c.length)&&Ie.every((v,C)=>P(v)===P(c[C]))&&(c.length===16?m="sixteenColors":l?.length===17&&l.slice(0,16).every(v=>v===255)&&l[16]===0&&(m="sixteenColorsAndTransparency"));let A=Object.freeze({...a,palette:c&&Object.freeze(c),transparencyBytes:l&&Object.freeze(l),isIndexed:x,paletteEntryCount:c?.length??null,indexedPaletteAlpha:y&&Object.freeze(y),hasPartialPaletteTransparency:y?.some(v=>v!==0&&v!==255)??!1,canonicalPaletteLayout:m,declaresCanonicalC64Palette:m!==null});return Er.add(A),A}else p[0]&32||n("unsupportedCriticalChunk",h);s=d+4}n("missingEnd")}var ae=new WeakMap,se=new WeakMap,oe=new WeakMap,re=new WeakMap,je=new WeakMap,Ht=t=>Object.freeze(t.map(pe)),Le=t=>Object.freeze(t.map(e=>Object.freeze({sourceColor:pe(e.sourceColor),targetIndex:e.targetIndex}))),Tr=new Map(Ie.map((t,e)=>[P(t),e])),yn=it.find(t=>t.id==="pepto-default").entries,vn=[[...yn].sort((t,e)=>t[1]-e[1]).map(([t])=>gt({r:t>>16,g:t>>8&255,b:t&255})),Ie.map(t=>gt(t))],yt=Array.from({length:16},(t,e)=>e),Ft=class{constructor(e){ae.set(this,e),ne.set(this,"decoded"),Object.freeze(this)}get width(){return ae.get(this).width}get height(){return ae.get(this).height}get rowBytes(){return this.width*4}get colorSpace(){return ae.get(this).colorSpace}get alphaMode(){return ae.get(this).alphaMode}get rgba(){return new Uint8Array(ae.get(this).rgba)}};function Pe({width:t,height:e,rgba:r,colorSpace:n="sRGB",alphaMode:i="straight"}){let o=Qt(t,e),s=Ee(r);o!==s.length&&S("preparation","invalidRGBACount",{expected:o,actual:s.length});let a=new Uint8Array(s);if(o!==a.length&&S("preparation","invalidRGBACount",{expected:o,actual:a.length}),["sRGB","deviceRGB"].includes(n)||S("preparation","invalidColorSpace"),["straight","premultiplied"].includes(i)||S("preparation","invalidAlphaMode"),i==="premultiplied")for(let c=0;c<o;c+=4)[0,1,2].some(l=>a[c+l]>a[c+3])&&S("preparation","invalidPremultipliedPixel",{offset:c});return new Ft({width:t,height:e,rgba:a,colorSpace:n,alphaMode:i})}function qe(t){return ae.has(t)?t:Pe(t)}function An(t,{stoppingAfter:e=Number.MAX_SAFE_INTEGER}={}){let r=Ee(t,"mapping");r.length%4&&S("mapping","invalidRGBACount",{expected:Math.floor(r.length/4)*4,actual:r.length}),(!Number.isSafeInteger(e)||e<0)&&S("mapping","invalidScanLimit");let n=new Set,i=[];for(let o=0;o<r.length;o+=4){let s=r[o+3];if(s===0)continue;s!==255&&S("mapping","partiallyTransparentPixel",{alpha:s});let a={r:r[o],g:r[o+1],b:r[o+2]},c=P(a);if(!n.has(c)&&(n.add(c),i.push(pe(a)),i.length>e))return Object.freeze({colors:Object.freeze(i),exceededLimit:!0})}return i.length||S("mapping","noPixels"),Object.freeze({colors:Object.freeze(i),exceededLimit:!1})}function On(t,e=null){let r=Ht(t).slice(),n=[];if(!e?.isIndexed||!e.palette)return Object.freeze(r);let i=(o,s)=>(o.r-s.r)**2+(o.g-s.g)**2+(o.b-s.b)**2;for(let o of e.palette){let s=-1,a=Number.MAX_VALUE;for(let c=0;c<r.length;c++){let l=i(r[c],o);l<a&&(a=l,s=c)}s>=0&&a<=48&&n.push(r.splice(s,1)[0])}return Object.freeze([...n,...r])}function Rr(t,e=yt){if(!t.length)return Object.freeze([]);let r=Or(t,e);if(r)return Le(t.map((o,s)=>({sourceColor:o,targetIndex:r[s]})));let n=t.map(o=>gt(o)),i=null;for(let o of vn){let s=n.map(l=>e.map(u=>vr(l,o[u]))),a=Ar(s),c=0;for(let l=0;l<s.length;l+=1)c+=s[l][a[l]];(i===null||c<i.cost)&&(i={cost:c,assignment:a})}return Le(t.map((o,s)=>({sourceColor:o,targetIndex:e[i.assignment[s]]})))}var wt=class{constructor(e,r){e.length||S("mapping","noPixels"),e.length>16&&S("mapping","tooManyColors",{count:e.length,maximum:16});let n=new Set;for(let a of e){let c=P(a);n.has(c)&&S("mapping","duplicateSourceColor",{sourceColor:a}),n.add(c)}let i=bt(e,r),o=e.map(a=>i.get(P(a))),s=yt.filter(a=>!o.includes(a));re.set(this,{colors:e,targets:o,unused:s,initialTargets:[...o],initialUnused:[...s]}),ne.set(this,"mapping"),Object.freeze(this)}get sourceColors(){return re.get(this).colors}get mappings(){let e=re.get(this);return Le(e.colors.map((r,n)=>({sourceColor:r,targetIndex:e.targets[n]})))}get usedTargetIndices(){return Uint8Array.from(re.get(this).targets).sort()}get unusedTargetIndices(){return Uint8Array.from(re.get(this).unused)}get targetPaletteIndices(){let e=re.get(this);return Uint8Array.from([...e.targets,...e.unused])}get targetPalette(){return Object.freeze(Array.from(this.targetPaletteIndices,e=>Ie[e]))}targetIndexFor(e){let r=re.get(this),n=r.colors.findIndex(i=>P(i)===P(pe(e)));return n<0?null:r.targets[n]}sourceColorAssignedTo(e){let r=re.get(this),n=r.targets.indexOf(e);return n<0?null:r.colors[n]}assign(e,r){(!Number.isInteger(r)||r<0||r>15)&&S("mapping","invalidTargetIndex",{targetIndex:r});let n=re.get(this),i=pe(e),o=n.colors.findIndex(a=>P(a)===P(i));if(o<0&&S("mapping","missingSourceColor",{sourceColor:i}),n.targets[o]===r)return;let s=n.targets.indexOf(r);if(s>=0)[n.targets[o],n.targets[s]]=[n.targets[s],n.targets[o]];else{let a=n.unused.indexOf(r),c=n.targets[o];n.targets[o]=r,n.unused[a]=c}}swap(e,r){let n=re.get(this),i=a=>{let c=pe(a),l=n.colors.findIndex(u=>P(u)===P(c));return l<0&&S("mapping","missingSourceColor",{sourceColor:c}),l},o=i(e),s=i(r);[n.targets[o],n.targets[s]]=[n.targets[s],n.targets[o]]}replaceMappings(e){let r=re.get(this),n=bt(r.colors,e),i=r.colors.map(a=>n.get(P(a))),o=new Set(i),s=[...r.unused.filter(a=>!o.has(a)),...r.targets.filter(a=>!o.has(a))];r.targets=i,r.unused=s}resetToInitialMappings(){let e=re.get(this);e.targets=[...e.initialTargets],e.unused=[...e.initialUnused]}};function jr({sourceColors:t,mappings:e}){return new wt(Ht(t),e)}var Gt=class{constructor(e){se.set(this,e),ne.set(this,"prepared"),Object.freeze(this)}get sourceImage(){return se.get(this).sourceImage}get pngMetadata(){return se.get(this).metadata}get sourceColors(){return se.get(this).colors}get sourceColorCount(){return this.sourceColors.length}get status(){return se.get(this).status}get sourcePaletteRecognition(){return se.get(this).recognition}get proposedMappings(){return se.get(this).mappings}get transparentPixelMask(){return new Uint8Array(se.get(this).mask)}get hasTransparency(){return se.get(this).mask.includes(1)}get proposedTargetPalette(){return this.makeMappingState().targetPalette}get canonicalImage(){return this.status==="alreadyCanonical"?this.accept().indexedImage:null}makeMappingState(){return new wt(this.sourceColors,this.proposedMappings)}accept(e=this.proposedMappings){let r=re.has(e)?e.mappings:e,n=se.get(this),i=bt(n.colors,r),o=ae.get(n.sourceImage),s=new Uint8Array(o.width*o.height);for(let c=0;c<s.length;c++){if(n.mask[c])continue;let l=c*4,u=o.rgba[l]<<16|o.rgba[l+1]<<8|o.rgba[l+2],f=i.get(u);f===void 0&&S("mapping","missingSourceColor",{sourceColor:pe({r:o.rgba[l],g:o.rgba[l+1],b:o.rgba[l+2]})}),s[c]=f}let a=Le(n.colors.map(c=>({sourceColor:c,targetIndex:i.get(P(c))})));return new Vt({...n,prepared:this,mappings:a,indices:s,usesProposedMapping:a.every((c,l)=>c.targetIndex===n.mappings[l].targetIndex)})}},Vt=class{constructor(e){oe.set(this,e),ne.set(this,"accepted"),Object.freeze(this)}get sourceImage(){return oe.get(this).sourceImage}get pngMetadata(){return oe.get(this).metadata}get sourceColors(){return oe.get(this).colors}get preparedImport(){return oe.get(this).prepared}get acceptedMappings(){return oe.get(this).mappings}get sourcePaletteRecognition(){return oe.get(this).recognition}get usesProposedMapping(){return oe.get(this).usesProposedMapping}get indexedImage(){let e=oe.get(this);return Object.freeze({width:e.sourceImage.width,height:e.sourceImage.height,indices:new Uint8Array(e.indices)})}get transparentPixelMask(){return new Uint8Array(oe.get(this).mask)}get hasTransparency(){return oe.get(this).mask.includes(1)}get usedCanonicalIndices(){return Uint8Array.from(this.acceptedMappings.map(e=>e.targetIndex)).sort()}get unusedCanonicalIndices(){let e=new Set(this.usedCanonicalIndices);return Uint8Array.from(yt.filter(r=>!e.has(r)))}canonicalPreview(){let e=oe.get(this),r=new Uint8Array(e.indices.length*4);for(let n=0;n<e.indices.length;n++){if(e.mask[n])continue;let i=Ie[e.indices[n]],o=n*4;r[o]=i.r,r[o+1]=i.g,r[o+2]=i.b,r[o+3]=255}return Pe({width:e.sourceImage.width,height:e.sourceImage.height,rgba:r,colorSpace:"deviceRGB",alphaMode:"premultiplied"})}};function De(t,{metadata:e=null,diagnosticColorLimit:r=256,limits:n=J}={}){ee(t.width,t.height,n),(!Number.isSafeInteger(r)||r<16)&&S("preparation","invalidDiagnosticColorLimit",{limit:r});let i=qe(t),o=ae.get(i),s;try{s=An(o.rgba,{stoppingAfter:r})}catch(p){throw p.code==="noPixels"&&S("preparation","noVisiblePixels"),p.code==="partiallyTransparentPixel"&&S("preparation",p.code,p.details),p}s.exceededLimit&&S("preparation","tooManyColors",{count:Object.freeze({kind:"exceeds",value:r}),maximum:16}),s.colors.length>16&&S("preparation","tooManyColors",{count:Object.freeze({kind:"exact",value:s.colors.length}),maximum:16}),e!==null&&!Cr(e)&&S("preparation","invalidPNGMetadata");let a=e,c=On(s.colors,a),l=c.every(p=>Tr.has(P(p))),u=l?null:Ir(c,a)??xt(c,yt),f=Object.freeze({kind:l?"canonical":u?"known":"inferred",isRecognized:l||u!==null,paletteIDs:Object.freeze(u?[...u.paletteIDs]:[])}),g=l?Le(c.map(p=>({sourceColor:p,targetIndex:Tr.get(P(p))}))):u?Le(c.map((p,h)=>({sourceColor:p,targetIndex:u.targets[h]}))):Rr(c),d=new Uint8Array(o.width*o.height);for(let p=0;p<d.length;p++)d[p]=o.rgba[p*4+3]===0?1:0;return new Gt({sourceImage:i,metadata:a,colors:c,mappings:g,mask:d,status:l?"alreadyCanonical":"needsMapping",recognition:f})}function zr(t){let e=ae.get(qe(t));if(e.width<3)return null;let r=0,n=0,i=0,o=0;for(let s=0;s<e.height;s++)for(let a=0;a<e.width-1;a++){let c=(s*e.width+a)*4,l=c+4,u=[0,1,2,3].every(f=>e.rgba[c+f]===e.rgba[l+f]);a%2===0?(n++,u&&r++):(o++,u&&i++)}return r/n-i/o}function Lr(t,e){let r=qe(t),n=qe(e);if(r.width!==n.width||r.height!==n.height||r.colorSpace!==n.colorSpace||r.alphaMode!==n.alphaMode)return null;let i=zr(r),o=zr(n);return i===null||o===null||Math.abs(i-o)<.02?null:i>o?0:1}function In({evenColumns:t,oddColumns:e,limits:r=J}){let n=ae.get(qe(t)),i=ae.get(qe(e));(n.width!==i.width||n.height!==i.height)&&S("relatedPhase","mismatchedDimensions"),(n.colorSpace!==i.colorSpace||n.alphaMode!==i.alphaMode)&&S("relatedPhase","incompatiblePixelFormat"),ee(n.width,n.height,r);let o=new Uint8Array(n.rgba);for(let s=0;s<n.height;s++)for(let a=1;a<n.width;a+=2){let c=(s*n.width+a)*4;o.set(i.rgba.subarray(c,c+4),c)}return Pe({width:n.width,height:n.height,rgba:o,colorSpace:n.colorSpace,alphaMode:n.alphaMode})}var Wt=class{constructor(e){je.set(this,e),ne.set(this,"relatedPrepared"),Object.freeze(this)}get phaseA(){return je.get(this).phaseA}get phaseB(){return je.get(this).phaseB}get intent(){return je.get(this).intent}get evenColumnPhase(){return je.get(this).evenColumnPhase}get phaseOnlyColors(){return je.get(this).phaseOnlyColors}accept(e=this.intent.makeMappingState()){re.has(e)||S("mapping","invalidMappingState");let r=this.intent.accept(e),n=Array.from(r.unusedCanonicalIndices),i=new Set(this.phaseOnlyColors.map(P)),o=je.get(this).matchingPaletteMappings?.filter(f=>i.has(P(f.sourceColor))),s=o?.every(f=>n.includes(f.targetIndex))?o:Rr(this.phaseOnlyColors,n),a=Le([...r.acceptedMappings,...s]),c=new Map(a.map(f=>[P(f.sourceColor),f.targetIndex])),l=f=>f.accept(f.sourceColors.map(g=>({sourceColor:g,targetIndex:c.get(P(g))}))),u=Object.freeze({intent:r,phaseA:l(this.phaseA),phaseB:l(this.phaseB),evenColumnPhase:this.evenColumnPhase,sharedMappings:a,phaseOnlyMappings:s});return ne.set(u,"relatedAccepted"),u}};function Pr({phaseA:t,phaseB:e,evenColumnPhase:r="phaseB",limits:n=J}){(!se.has(t)||!se.has(e))&&S("relatedPhase","invalidPreparedImport"),["phaseA","phaseB"].includes(r)||S("relatedPhase","invalidPhaseRole");let i=r==="phaseA"?t:e,o=r==="phaseA"?e:t,s=In({evenColumns:i.sourceImage,oddColumns:o.sourceImage,limits:n}),a=new Map([...t.sourceColors,...e.sourceColors].map(f=>[P(f),f]));a.size>16&&S("relatedPhase","tooManySourceColors",{count:a.size,maximum:16});let c=De(s,{limits:n}),l=new Set(c.sourceColors.map(P)),u=Ht([...a.values()].filter(f=>!l.has(P(f))).sort((f,g)=>f.r-g.r||f.g-g.g||f.b-g.b));return new Wt({phaseA:t,phaseB:e,intent:c,evenColumnPhase:r,phaseOnlyColors:u})}var Ne=t=>{throw new F("pngExport",t)},ot=t=>{t?.aborted&&Ne("aborted")},st=t=>Uint8Array.of(t>>>24&255,t>>>16&255,t>>>8&255,t&255),En=Uint32Array.from({length:256},(t,e)=>{let r=e;for(let n=0;n<8;n++)r=r&1?3988292384^r>>>1:r>>>1;return r>>>0});function Cn(t){let e=4294967295;for(let r of t)e=En[(e^r)&255]^e>>>8;return(e^4294967295)>>>0}function $e(t){let e=new Uint8Array(t.reduce((n,i)=>n+i.length,0)),r=0;for(let n of t)e.set(n,r),r+=n.length;return e}function Ke(t,e){let r=Uint8Array.from(t,i=>i.charCodeAt(0)),n=$e([r,e]);return $e([st(e.length),n,st(Cn(n))])}function vt(t){let e=1,r=0;for(let i of t)e=(e+i)%65521,r=(r+e)%65521;let n=[Uint8Array.of(120,1)];for(let i=0;i<t.length;){let o=Math.min(65535,t.length-i),s=i+o===t.length,a=~o&65535;n.push(Uint8Array.of(s?1:0,o&255,o>>>8,a&255,a>>>8),t.subarray(i,i+o)),i+=o}return n.push(st((r<<16|e)>>>0)),$e(n)}async function Mn(t,e){if(ot(e),typeof CompressionStream>"u")return vt(t);let r;try{r=new CompressionStream("deflate")}catch{return vt(t)}let n=new Blob([t]).stream().pipeThrough(r),i=n.getReader(),o=[],s;try{let a=new Promise((l,u)=>{s=()=>{i.cancel().catch(()=>{}),u(new F("pngExport","aborted"))},e?.addEventListener("abort",s,{once:!0}),e?.aborted&&s()});for(;;){let l=await Promise.race([i.read(),a]);if(l.done)break;o.push(l.value)}ot(e);let c=$e(o);return c.length<t.length+6+5*Math.ceil(t.length/65535)?c:vt(t)}catch(a){if(a instanceof F)throw a;return vt(t)}finally{e?.removeEventListener("abort",s),i.releaseLock()}}function Sn(t,e,r,n){return $e([st(t),st(e),Uint8Array.of(r,n,0,0,0)])}async function Dr(t,e,r,n,i,o,s){let a=await Mn(i,s);return ot(s),$e([Uint8Array.of(137,80,78,71,13,10,26,10),Ke("IHDR",Sn(t,e,r,n)),...o,Ke("IDAT",a),Ke("IEND",new Uint8Array)])}async function Nr(t,{transparentPixels:e,signal:r,limits:n=J}={}){ot(r);let i=t.indexedImage??t,o=i.width,s=i.height;ee(o,s,n);let a=new Uint8Array(Ee(i.indices));a.length!==o*s&&Ne("invalidIndexCount"),a.some(h=>h>15)&&Ne("invalidColorIndex");let c=e??t.transparentPixelMask,l;if(c===void 0)l=new Uint8Array(a.length);else{(!Array.isArray(c)&&!(c instanceof Uint8Array)||c.length!==a.length)&&Ne("invalidMask");for(let h of c)h!==0&&h!==1&&h!==!1&&h!==!0&&Ne("invalidMask");l=Uint8Array.from(c,Number)}let u=l.includes(1),f=u?o:Math.ceil(o/2),g=new Uint8Array(s*(f+1));for(let h=0;h<s;h++)for(let x=0;x<o;x++){let y=h*o+x,m=h*(f+1)+1;u?g[m+x]=l[y]?16:a[y]:x%2===0?g[m+(x>>1)]=a[y]<<4:g[m+(x>>1)]|=a[y]}let d=Uint8Array.from(Ie.flatMap(h=>[h.r,h.g,h.b]).concat(u?[0,0,0]:[])),p=[Ke("PLTE",d)];return u&&p.push(Ke("tRNS",Uint8Array.from([...new Array(16).fill(255),0]))),Dr(o,s,u?8:4,3,g,p,r)}async function qt(t,e={}){return new Blob([await Nr(t,e)],{type:"image/png"})}async function Kt(t,{signal:e,limits:r=J}={}){ot(e);let{width:n,height:i}=t,o=ee(n,i,r),s=new Uint8Array(Ee(t.rgba));s.length!==o&&Ne("invalidRGBACount");let a=n*3,c=new Uint8Array(i*(a+1));for(let l=0;l<i;l++)for(let u=0;u<n;u++){let f=(l*n+u)*4,g=l*(a+1)+1+u*3;s[f+3]!==255&&Ne("nonOpaqueRenderedPixel"),c[g]=s[f],c[g+1]=s[f+1],c[g+2]=s[f+2]}return new Blob([await Dr(n,i,8,2,c,[Ke("sRGB",Uint8Array.of(0))],e)],{type:"image/png"})}var at=new WeakMap;function Ce(t){if(t?.aborted)throw new F("pngAdapter","aborted")}function $t(t,e,r=()=>{}){if(!e)return t;let n,i=new Promise((o,s)=>{n=()=>{r(),s(new F("pngAdapter","aborted"))},e.addEventListener("abort",n,{once:!0}),e.aborted&&n()});return Promise.race([t,i]).finally(()=>e.removeEventListener("abort",n))}var Xt=class{constructor(e,r){at.set(this,{bytes:e,metadata:r}),Object.freeze(this)}get metadata(){return at.get(this).metadata}get bytes(){return new Uint8Array(at.get(this).bytes)}};async function Tn(t,{signal:e,limits:r=J}={}){if(Ce(e),at.has(t))return ee(t.metadata.width,t.metadata.height,r),t;let n;if(typeof Blob<"u"&&t instanceof Blob){let o=new Uint8Array(await $t(t.slice(0,33).arrayBuffer(),e));Ce(e);let s=Mr(o);ee(s.width,s.height,r),n=new Uint8Array(await $t(t.arrayBuffer(),e))}else if(t instanceof ArrayBuffer)n=new Uint8Array(t.slice(0));else if(t instanceof Uint8Array)n=new Uint8Array(t);else throw new F("pngAdapter","invalidPNGInput");Ce(e);let i=Bt(n);return ee(i.width,i.height,r),new Xt(n,i)}async function zn(t,{signal:e,limits:r=J}={}){let n=await Tn(t,{signal:e,limits:r});if(Ce(e),typeof document>"u"||typeof Image>"u")throw new F("pngAdapter","browserUnavailable");let i=new Image,o=URL.createObjectURL(new Blob([at.get(n).bytes],{type:"image/png"})),s;try{i.src=o;try{await $t(i.decode(),e,()=>{i.src=""})}catch(f){throw f instanceof F?f:new F("pngAdapter","unreadableImage")}Ce(e);let a=i.naturalWidth,c=i.naturalHeight;ee(a,c,r),s=document.createElement("canvas"),s.width=a,s.height=c;let l=s.getContext("2d",{willReadFrequently:!0,colorSpace:"srgb"});if(!l)throw new F("pngAdapter","imageConversionFailed");l.imageSmoothingEnabled=!1,l.drawImage(i,0,0);let u=Pe({width:a,height:c,rgba:l.getImageData(0,0,a,c).data,colorSpace:"sRGB",alphaMode:"straight"});return Ce(e),Object.freeze({image:u,metadata:n.metadata})}finally{i.src="",URL.revokeObjectURL(o),s&&(s.width=0,s.height=0)}}async function ct(t,{signal:e,limits:r=J,diagnosticColorLimit:n=256}={}){if(Ce(e),!Number.isSafeInteger(n)||n<16)throw new F("preparation","invalidDiagnosticColorLimit",{limit:n});let i=await zn(t,{signal:e,limits:r});Ce(e);let o=De(i.image,{metadata:i.metadata,limits:r,diagnosticColorLimit:n});return Ce(e),o}function B(t,e={},r){let n=new F("controller",t,e);return r!==void 0&&(n.cause=r),n}function ve(t,e){try{return e()}catch(r){throw r instanceof F?r:B(t,{},r)}}function Fr(t,e){if(!t||typeof t!="object"||Array.isArray(t))throw B("invalidOptions");for(let r of Object.keys(t))if(!e.includes(r))throw B("invalidOptions",{key:r})}function kr(t){return ve("invalidOutput",()=>Be(t))}function Yt(t){return yr(tt(t,t.chipRevision))}function Ur(t){if(!["pixels","display"].includes(t))throw B("invalidMode");return t}function _r(t){if(typeof t!="boolean")throw B("invalidAspectCorrection");return t}function Qr(t){if(!Number.isSafeInteger(t)||t<1)throw B("invalidDeviceScale");return t}function Br(t){if(typeof t!="number"||!Number.isFinite(t)||t<1)throw B("invalidPhaseDuration");return t}function Rn(t){if(t!==void 0){if(ne.get(t)==="mapping"&&(t=t.mappings),!Array.isArray(t))throw B("invalidMapping");return ve("invalidMapping",()=>t.map(e=>({sourceColor:pe(e.sourceColor),targetIndex:e.targetIndex})))}}function jn(t){Fr(t,["mapping","signal","limits","diagnosticColorLimit"]);let{signal:e,diagnosticColorLimit:r=256}=t;if(e!==void 0&&(!e||typeof e.aborted!="boolean"||typeof e.addEventListener!="function"||typeof e.removeEventListener!="function"))throw B("invalidSignal");if(e?.aborted)throw B("aborted");if(ee(1,1,t.limits),!Number.isSafeInteger(r)||r<16)throw B("invalidOptions",{key:"diagnosticColorLimit"});return{signal:e,mapping:Rn(t.mapping),limits:t.limits===void 0?void 0:{...t.limits},diagnosticColorLimit:r}}async function Ln(t,{mapping:e,limits:r,diagnosticColorLimit:n},i){let o=ne.get(t),s,a=!1;if(o==="accepted"||o==="relatedAccepted"){if(e!==void 0)throw B("invalidMapping",{reason:"acceptedInputAlreadyMapped"});s=t,a=o==="relatedAccepted"}else if(o==="relatedPrepared"){let u=e===void 0?void 0:jr({sourceColors:t.intent.sourceColors,mappings:e});s=t.accept(u),a=!0}else{let u;if(o==="prepared")u=t;else if(o==="decoded"||t&&typeof t=="object"&&"rgba"in t)u=ve("invalidInput",()=>De(t,{limits:r,diagnosticColorLimit:n}));else if(typeof Blob<"u"&&t instanceof Blob||t instanceof Uint8Array||t instanceof ArrayBuffer)u=await ct(t,{signal:i,limits:r,diagnosticColorLimit:n});else throw B("invalidInput");s=u.accept(e)}let c=a?{intent:s.intent,phaseA:s.phaseA,phaseB:s.phaseB}:{intent:s},l={};for(let[u,f]of Object.entries(c)){let g=f.indexedImage;ee(g.width,g.height,r),l[u]=g}return{kind:a?"related":"still",values:c,images:l,frameKey:null,displayFrames:{}}}function Gr(t={}){Fr(t,["canvas","settings","output","mode","aspectCorrection","playing","phaseDurationMilliseconds","deviceScale","webgl"]);let e=ve("invalidSettings",()=>ze(t.settings)),r=kr(t.output===void 0?ft:t.output),n=Ur(t.mode===void 0?"display":t.mode),i=_r(t.aspectCorrection===void 0?!0:t.aspectCorrection),o=t.playing===void 0?!0:t.playing;if(typeof o!="boolean")throw B("invalidPlaying");let s=Br(t.phaseDurationMilliseconds===void 0?20:t.phaseDurationMilliseconds),a=Qr(t.deviceScale===void 0?1:t.deviceScale),c=t.webgl===void 0?!0:t.webgl;if(typeof c!="boolean")throw B("invalidOptions",{key:"webgl"});if(typeof document>"u"||!document.createElement)throw B("browserUnavailable");let l=t.canvas===void 0?document.createElement("canvas"):t.canvas,u=l?.ownerDocument?.defaultView?.HTMLCanvasElement;if(!u||!(l instanceof u))throw B("invalidCanvas");let f=ve("contextUnavailable",()=>l.getContext("2d",{willReadFrequently:!1}));if(!f)throw B("contextUnavailable");let g=l.ownerDocument.defaultView;if(!g?.requestAnimationFrame||!g.cancelAnimationFrame)throw B("browserUnavailable");let d=new EventTarget,p=null,h=null,x=!1,y="phaseA",m=!1,A=0,v=null,C=null,M=0,E=()=>{if(m)throw B("disposed")},k=()=>p?.kind==="related"&&n==="display"?y:"intent",z=()=>!m&&p?.kind==="related"&&n==="display"&&o,j=()=>Object.freeze({hasImage:p!==null,sourceKind:p?.kind??null,settings:e,output:r,mode:n,aspectCorrection:i,playing:o,phase:p?.kind==="related"&&n==="display"?y:null,phaseDurationMilliseconds:s,loading:v!==null,animating:C!==null,accelerated:x,disposed:m});function R(w,I={}){d.dispatchEvent(new CustomEvent(w,{detail:Object.freeze({...I,state:j()})}))}function N(){C!==null&&g.cancelAnimationFrame(C),C=null}function U(){z()&&C===null&&(C=g.requestAnimationFrame(Ze))}function Y(){N(),M=g.performance.now(),U()}let H=()=>({settings:e,output:r,mode:n,aspectCorrection:i,deviceScale:a});function W(w,I){if(I.deviceScale===1)return 1;let{width:T,height:q}=_t(I.output,w,I.aspectCorrection),G=J,Se=T*I.deviceScale,Oe=q*I.deviceScale;return Se<=G.maximumDimension&&Oe<=G.maximumDimension&&Se*Oe<=G.maximumPixelCount?I.deviceScale:1}function V(w,I){let T=_t(I.output,w,I.aspectCorrection);return St(T.width,T.height),T}function D(w,I){let T=w.images.intent,q=V(T,I);return ir(T,{palette:Yt(I.settings),...q,transparentPixels:w.values.intent.transparentPixelMask})}function $(w,I){V(w,I);let T={settings:I.settings,chipRevision:I.settings.chipRevision,output:I.output,aspectCorrection:I.aspectCorrection,deviceScale:W(w,I)};return c&&xr(w,T)||wr(w,T)}function ce(w){return JSON.stringify([w.settings,w.deviceScale,w.output,w.aspectCorrection])}function le(w,I,T){let q=w.kind==="related"&&I.mode==="display"?T:"intent";if(I.mode==="pixels")return ve("renderFailed",()=>D(w,I));let G=ce(I);if(w.frameKey===G&&w.displayFrames[q])return w.displayFrames[q];let Se=ve("renderFailed",()=>$(w.images[q],I));return w.frameKey!==G&&(w.frameKey=G,w.displayFrames={}),w.displayFrames[q]=Se,Se}function ue(w){let I=w.device??w,T=null;I.draw||(T=f.createImageData(I.width,I.height),T.data.set(I.rgba)),l.width=I.width,l.height=I.height,T?(f.putImageData(T,0,0),x=!1):x=I.draw(f),h=w}function Ze(w){if(C=null,!!z())try{let I=Math.max(0,w-M),T=Math.floor(I/s);if(T>0&&(M+=T*s),T%2===1){let q=y==="phaseA"?"phaseB":"phaseA",G=le(p,H(),q);ue(G),y=q,U(),R("render",{reason:"phase"})}else U()}catch(I){o=!1,N(),R("statechange"),R("error",{error:I instanceof F?I:B("renderFailed",{},I)})}}function _e(w){if(E(),w.id!==A)throw B("superseded");if(w.abort.signal.aborted)throw B("aborted")}async function ut(w,I={}){E();let T=jn(I),q=v,G={id:++A,abort:new AbortController};v=G,q?.abort.abort();let Se=()=>G.abort.abort();T.signal?.addEventListener("abort",Se,{once:!0}),R("statechange");try{_e(G);let Oe=await Ln(w,T,G.abort.signal);_e(G);let en=le(Oe,H(),"phaseA");return _e(G),ue(en),p=Oe,y="phaseA",v=null,Y(),R("render",{reason:"source"}),R("statechange"),l}catch(Oe){throw m?B("disposed"):G.id!==A?B("superseded"):G.abort.signal.aborted?B("aborted"):Oe instanceof F?Oe:B("renderFailed",{},Oe)}finally{T.signal?.removeEventListener("abort",Se),v===G&&(v=null,R("statechange"))}}let Ct=(w,I)=>Object.keys(w).every(T=>w[T]===I[T]);function fe(w){return w.output!==r||w.mode!==n||w.aspectCorrection!==i||!Ct(e,w.settings)||w.mode==="display"&&w.deviceScale!==a}function me(w,I){E();let T={...H(),...w};if(!fe(T)&&T.deviceScale===a)return l;let q=p&&fe(T)?le(p,T,y):null;q&&ve("renderFailed",()=>ue(q));let G=n!==T.mode;return{settings:e,output:r,mode:n,aspectCorrection:i,deviceScale:a}=T,G&&Y(),q&&R("render",{reason:I}),R("statechange"),l}function Je(w){if(!w||typeof w!="object"||Array.isArray(w))throw B("invalidSettings");return w}function et(w){E(),Je(w);let I=ve("invalidSettings",()=>ze({...e,...w}));return me({settings:I},"settings")}function Mt(w={}){E(),Je(w);let I=ve("invalidSettings",()=>ze(w));return me({settings:I},"settings")}function O(){return E(),me({settings:ze()},"settings")}function L(w){return E(),me({output:kr(w)},"output")}function te(w){return E(),me({mode:Ur(w)},"mode")}function Ae(w){return E(),me({deviceScale:Qr(w)},"devicePixelRatio")}function Me(w){return E(),me({aspectCorrection:_r(w)},"aspectCorrection")}function ge(){E(),o||(o=!0,Y(),R("statechange"))}function de(){E(),o&&(o=!1,N(),R("statechange"))}function be(w){E(),s=Br(w),Y(),R("statechange")}function xe(){if(E(),!h)throw B("noImage");return{width:h.width,height:h.height,rgba:new Uint8ClampedArray(h.rgba)}}function we(w={}){if(E(),!p)throw B("noImage");return qt(p.values[k()],w)}function Qe(w={}){return Kt(xe(),w)}function he(){m||(m=!0,o=!1,A++,v?.abort.abort(),v=null,N(),p=null,h=null,R("statechange"))}return Object.freeze({get canvas(){return l},get state(){return j()},get frameSize(){return h?{width:h.width,height:h.height}:null},get sourceSize(){let w=p?.images.intent;return w?{width:w.width,height:w.height}:null},get sourcePalette(){if(!p)return null;let w=Array(16).fill(null);for(let I of Object.values(p.values))for(let{sourceColor:T,targetIndex:q}of I.acceptedMappings)w[q]??=Uint8ClampedArray.of(T.r,T.g,T.b);return w},setImage:ut,updateSettings:et,replaceSettings:Mt,resetSettings:O,setOutput:L,setMode:te,setAspectCorrection:Me,setDeviceScale:Ae,play:ge,pause:de,setPhaseDuration:be,readback:xe,exportIndexedPNG:we,exportRenderedPNG:Qe,dispose:he,addEventListener:d.addEventListener.bind(d),removeEventListener:d.removeEventListener.bind(d)})}var Vr={brightness:'<svg viewBox="-177.003 -1377.001 1554.003 1554.001" aria-hidden="true"><path transform="scale(1 -1)" d=" M 1347 550 L 1174.857 550 Q 1159.2843 368.575 1041.824 228.884 L 1163.562 107.147 Q 1169.29946 101.41003 1171.34067 93.672 Q 1173.38188 85.93397 1171.34067 78.1957 Q 1169.29946 70.45743 1163.562 64.72 L 1135.279 36.437 Q 1126.528 27.68675 1114.0652 27.68675 Q 1101.6025 27.68675 1092.853 36.437 L 971.113 158.174 Q 831.422 40.718 649.998 25.145 L 649.998 -147 Q 649.998 -159.375 641.1855 -168.1875 Q 632.373 -177 619.998 -177 L 579.998 -177 Q 567.623 -177 558.8105 -168.1875 Q 549.998 -159.375 549.998 -147 L 549.998 25.145 Q 368.575 40.7177 228.884 158.176 L 107.144 36.436 Q 98.39375 27.68575 85.9309 27.68575 Q 73.468 27.68575 64.717 36.436 L 36.434 64.719 Q 27.68375 73.46925 27.68375 85.9321 Q 27.68375 98.395 36.434 107.146 L 158.174 228.887 Q 40.718 368.577 25.144 550 L -147.003 550 Q -159.378 550 -168.1905 558.8125 Q -177.003 567.625 -177.003 580 L -177.003 620 Q -177.003 632.375 -168.1905 641.1875 Q -159.378 650 -147.003 650 L 25.144 650 Q 40.717 831.425 158.174 971.115 L 36.432 1092.855 Q 27.68175 1101.606 27.68175 1114.0687 Q 27.68175 1126.5315 36.432 1135.281 L 64.716 1163.566 Q 68.15706 1167.00736 72.46622 1169.16664 Q 76.77538 1171.32592 81.35224 1171.96696 Q 85.9291 1172.608 90.50602 1171.96696 Q 95.08294 1171.325921 99.39228 1169.16664 Q 103.70162 1167.007359 107.14298 1163.566 L 228.88398 1041.824 Q 368.57298 1159.282 549.99798 1174.855 L 549.99798 1347.001 Q 549.99798 1359.376 558.81048 1368.1885 Q 567.62298 1377.001 579.99798 1377.001 L 619.99798 1377.001 Q 632.37298 1377.001 641.18548 1368.1885 Q 649.99798 1359.376 649.99798 1347.001 L 649.99798 1174.855 Q 831.42098 1159.2824 971.11498 1041.826 L 1092.85298 1163.566 Q 1097.1492 1167.86296 1102.76283 1170.10307 Q 1108.37645 1172.34318 1114.06523 1172.34318 Q 1119.75401 1172.34318 1125.36803 1170.10307 Q 1130.98204 1167.86296 1135.279 1163.566 L 1163.564 1135.281 Q 1167.86022 1130.98478 1170.09995 1125.37115 Q 1172.33968 1119.75753 1172.33968 1114.06875 Q 1172.33968 1108.37997 1170.09995 1102.76595 Q 1167.86022 1097.15194 1163.564 1092.85498 L 1041.824 971.11698 Q 1159.284 831.42698 1174.857 649.99998 L 1347 649.99998 Q 1359 649.99998 1368 640.99998 Q 1377 631.99998 1377 619.99998 L 1377 579.99998 Q 1377 567.99998 1368 558.99998 Q 1359 549.99998 1347 549.99998 Z M 600 1027 Q 513.1279 1027 434.053 993.1839 Q 354.9783 959.3678 297.804 902.1948 Q 240.6301 845.0218 206.8132 765.9468 Q 172.9963 686.8718 172.9963 599.9978 Q 172.9963 484.0058 230.1376 385.6428 Q 287.2789 287.2801 385.6426 230.1398 Q 484.0063 172.9995 599.9996 172.9996 Q 715.9926 172.9996 814.3556 230.1399 Q 912.7187 287.2802 969.8586 385.6429 Q 1026.9989 484.0055 1026.9989 599.9979 Q 1026.9989 715.9929 969.8585 814.3569 Q 912.7181 912.7209 814.3555 969.8599 Q 715.9927 1026.9998 599.9995 1026.9998 Z "/></svg>',contrast:'<svg viewBox="23 -1177 1154 1154" aria-hidden="true"><path transform="scale(1 -1)" d=" M 600 1177 Q 717 1177 824 1131.5 Q 931 1086 1008.5 1008.5 Q 1086 931 1131.5 824 Q 1177 717 1177 600 Q 1177 483 1131.5 376 Q 1086 269 1008.5 191.5 Q 931 114 824 68.5 Q 717 23 600 23 Q 483 23 376 68.5 Q 269 114 191.5 191.5 Q 114 269 68.5 376 Q 23 483 23 600 Q 23 717 68.5 824 Q 114 931 191.5 1008.5 Q 269 1086 376 1131.5 Q 483 1177 600 1177 Z M 600 173 L 600 1027 Q 484 1027 385.5 970 Q 287 913 230 814.5 Q 173 716 173 600 Q 173 484 230 385.5 Q 287 287 385.5 230 Q 484 173 600 173 Z "/></svg>',saturation:'<svg viewBox="22.999 -1177.001 1154.0018 1154.0006" aria-hidden="true"><path transform="scale(1 -1)" d=" M 1177 600 Q 1177 521.5411 1156.2682 446.732 Q 1135.5364 371.9227 1098.3432 308.657 Q 1061.15 245.3913 1007.8792 192.121 Q 954.6084 138.8507 891.3422 101.6573 Q 828.076 64.4639 753.2662 43.7323 Q 678.456 23.0004 599.9962 23.0004 Q 482.6072 23.0004 375.7552 68.6957 Q 268.9032 114.391 191.6462 191.6477 Q 114.3891 268.9049 68.6942 375.7577 Q 22.9993 482.6105 22.999 600.0007 Q 22.999 717.3907 68.6943 824.2437 Q 114.3896 931.0967 191.6463 1008.3537 Q 268.9034 1085.6109 375.7553 1131.3057 Q 482.6073 1177.001 599.9973 1177.001 Q 717.3883 1177.001 824.2413 1131.3056 Q 931.0943 1085.6102 1008.3523 1008.3526 Q 1085.6098 931.0952 1131.3053 824.2426 Q 1177.0008 717.39 1177.0006 600.0006 Z M 600 702 Q 646.5994 702 679.5497 734.9507 Q 712.5 767.9014 712.5 814.5 Q 712.5 861.099 679.5499 894.0491 Q 646.5998 926.9992 600 927 L 600 1027 Q 484.007 1027 385.643 969.8598 Q 287.2792 912.7196 230.138 814.3568 Q 172.9968 715.994 172.9967 600.0018 Q 172.9967 484.0068 230.1381 385.6428 Q 287.2795 287.2792 385.6431 230.1388 Q 484.0066 172.9989 600.0001 172.9989 L 600.0001 701.9989 Z M 839.232 562.134 Q 801.855 589.9627 755.748 583.2114 Q 709.641 576.4601 681.81 539.083 Q 663.5598 514.5713 660.1583 484.7951 Q 656.7568 455.0189 668.55266 427.4672 Q 680.34846 399.9155 704.86096 381.664 Q 742.23806 353.8354 788.34466 360.5864 Q 834.45126 367.3374 862.28086 404.713 Q 890.11046 442.0892 883.35966 488.1973 Q 876.60886 534.3054 839.23196 562.1341 Z M 599.998 927 Q 553.3998 927 520.4499 894.0495 Q 487.5 861.099 487.5 814.5 Q 487.5 767.901 520.4499 734.9505 Q 553.3998 702 599.998 702 L 600 702 L 600 927 L 599.998 927 Z M 518.186 539.085 Q 490.3578 576.4608 444.251 583.2114 Q 398.1442 589.962 360.767 562.132 Q 323.3907 534.3032 316.6395 488.1965 Q 309.8883 442.0898 337.717 404.715 Q 365.5454 367.337 411.6538 360.5859 Q 457.7622 353.8348 495.138 381.664 Q 532.5151 409.4935 539.2656 455.6004 Q 546.0161 501.7073 518.186 539.085 Z "/></svg>'};var Wr=`
.artwork, .inspector, .inspector *, .inspector *::before {
    box-sizing: border-box;
}

.artwork {
    display: block;
    width: 100%;
    padding: 0;
    border: 0;
    background: none;
}

.artwork:enabled {
    cursor: pointer;
}

.artwork:focus-visible {
    outline: 2px solid #d3d379;
    outline-offset: 3px;
}

.artwork[data-original] > canvas {
    display: none;
}

::slotted(img[slot="original"]) {
    display: block;
    width: 100%;
    height: auto;
    image-rendering: pixelated;
}

.palette {
    min-width: 0;
    padding-block: 0.75rem;
    border-block: 1px solid rgb(255 255 255 / 0.12);
}

.inspector[data-view="original"] .palette {
    padding-bottom: 0;
    border-bottom: 0;
}

.palette h2 {
    margin: 0;
    font-size: inherit;
    display: flex;
    justify-content: space-between;
    gap: 0.5rem;
    margin-bottom: 0.5rem;
    font-weight: inherit;
}

.palette h2 > :last-child {
    color: #d4d4d4;
}

.palette ul {
    display: grid;
    grid-template-columns: repeat(8, minmax(0, 1fr));
    gap: 0.25rem;
    list-style: none;
    margin: 0;
    padding: 0;
}

.palette li {
    display: flex;
}

.palette-swatch {
    width: 100%;
    aspect-ratio: 1;
    border-radius: 0.25rem;
}

.palette-unused {
    background-image: linear-gradient(to bottom right,
        transparent calc(50% - 1px), #a50f15 calc(50% - 1px),
        #a50f15 calc(50% + 1px), transparent calc(50% + 1px));
}

.inspector {
    display: grid;
    contain: inline-size;
    margin: 1rem auto 0;
    gap: 0.75rem;
    width: min(100%, 22rem);
    padding: 0.75rem;
    border-radius: 0.875rem;
    background: #262626;
    box-shadow: 0 0.75rem 2rem rgb(0 0 0 / 0.28);
    font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    font-size: 0.9375rem;
    line-height: 1.5;
    color: #f5f5f5;
}

.facts {
    display: grid;
    gap: 0.25rem;
    margin: 0;
}

.facts div {
    display: flex;
    justify-content: space-between;
    gap: 0.5rem;
}

.facts dd {
    margin: 0;
    color: #d4d4d4;
    font-variant-numeric: tabular-nums;
}

.inspector-controls {
    display: grid;
    gap: 0.375rem;
}

.inspector-control {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    column-gap: 0.5rem;
}

.inspector-control label {
    display: flex;
    align-items: center;
    gap: 0.375rem;
}

.inspector-control svg {
    width: 1rem;
    height: 1rem;
    flex: none;
    fill: #fff;
}

.inspector-control output {
    font-variant-numeric: tabular-nums;
    color: #a3a3a3;
}

.inspector-control input {
    grid-column: 1 / -1;
    width: 100%;
    min-height: 1.5rem;
    margin: 0;
    accent-color: #d3d379;
    cursor: pointer;
}

.inspector-buttons {
    display: flex;
    gap: 0.5rem;
}

.inspector-buttons button {
    display: flex;
    flex: 1;
    appearance: none;
    align-items: center;
    justify-content: center;
    min-height: 2rem;
    padding: 0.25rem 0.5rem;
    border: 0;
    border-radius: 0.5rem;
    background: #3a3a3a;
    color: inherit;
    font: inherit;
    white-space: nowrap;
}

.inspector-buttons button:hover {
    background: #474747;
}

.inspector :is(button, input, .inspector-filename):focus-visible {
    outline: 2px solid #d3d379;
    outline-offset: 2px;
}

.inspector-buttons button:disabled {
    display: none;
}

.inspector[data-view="original"] :is(.inspector-controls, .inspector-buttons) {
    display: none;
}

.inspector[hidden],
.inspector [hidden] {
    display: none;
}

.inspector-bar {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    align-items: center;
    position: relative;
}

.inspector-filename {
    margin: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font: inherit;
    font-family: "SF Mono", SFMono-Regular, ui-monospace, Menlo, Monaco, Consolas, monospace;
    font-weight: 600;
}

.inspector-close {
    position: absolute;
    top: 50%;
    right: 0;
    display: none;
    place-items: center;
    width: 1.5rem;
    height: 1.5rem;
    padding: 0;
    border: 0;
    border-radius: 9999px;
    background: rgb(255 255 255 / 0.1);
    color: #a3a3a3;
    cursor: pointer;
    translate: 50% -50%;
}

.inspector-close:hover {
    background: rgb(255 255 255 / 0.05);
    color: #fff;
}

.inspector-close svg {
    width: 1rem;
    height: 1rem;
}

@media (min-width: 48rem) and (min-height: 32rem) {
    .inspector {
        position: fixed;
        inset: auto;
        margin: 0;
        border: 0;
        z-index: 20;
        width: 15.5rem;
        max-height: calc(100vh - 1rem);
        overflow-y: auto;
        padding: 0 1.5rem 1.5rem;
        gap: 1rem;
        background: rgb(38 38 38 / 0.72);
        -webkit-backdrop-filter: blur(20px) saturate(1.5);
        backdrop-filter: blur(20px) saturate(1.5);
        box-shadow: 0 0.75rem 2rem rgb(0 0 0 / 0.35);
        cursor: grab;
        touch-action: none;
    }

    .inspector[data-dragging] {
        cursor: grabbing;
    }

    .inspector :is(.inspector-buttons button, label) {
        cursor: pointer;
    }

    .inspector-bar {
        height: 3rem;
        padding-inline-end: 1.25rem;
    }

    .inspector-close {
        display: grid;
    }

    .palette {
        padding-block: 1rem;
    }
}

`;var At=new WeakMap,Pn="(min-width: 48rem) and (min-height: 32rem)",Dn="(prefers-reduced-motion: reduce)",Nn=16,Hr=8,Zt=.5,qr=["Black","White","Red","Cyan","Purple","Green","Blue","Yellow","Orange","Brown","Light red","Dark gray","Gray","Light green","Light blue","Light gray"],kn=[["brightness","Brightness"],["contrast","Contrast"],["saturation","Saturation"]],Un=([t,e])=>`
  <div class="inspector-control">
    <label for="${t}">${Vr[t]} ${e}</label>
    <output for="${t}" aria-hidden="true"></output>
    <input type="range" id="${t}" name="vice${e}" min="0" max="200" step="1">
  </div>`,_n=`
  <div class="inspector-bar">
    <h2 class="inspector-filename" aria-keyshortcuts="ArrowUp ArrowDown ArrowLeft ArrowRight Home"></h2>
    <button type="button" class="inspector-close" aria-label="Close inspector" title="Close">
      <svg viewBox="0 0 16 16" aria-hidden="true">
        <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
      </svg>
    </button>
  </div>
  <dl class="facts">
    <div><dt>Aspect</dt><dd id="inspector-aspect"></dd></div>
    <div id="inspector-original-row"><dt>Original</dt><dd id="inspector-original"></dd></div>
    <div><dt>Rendered</dt><dd id="inspector-rendered"></dd></div>
  </dl>
  <section class="palette" aria-labelledby="inspector-palette-heading">
    <h2 id="inspector-palette-heading"><span>Palette</span><span id="inspector-palette-kind"></span></h2>
    <ul class="palette-colors" role="list"></ul>
  </section>
  <div class="inspector-controls">${kn.map(Un).join("")}</div>
  <div class="inspector-buttons">
    <button type="button" id="inspector-crt">Turn off CRT</button>
    <button type="button" id="inspector-reset">Reset</button>
  </div>`,Kr=t=>t?`${t.width}\xD7${t.height}`:"",Qn=([t,e,r])=>`#${(t<<16|e<<8|r).toString(16).padStart(6,"0").toUpperCase()}`;function $r(t,e,r){return Math.round(Math.max(Hr,Math.min(t,r-e-Hr)))}function Bn(t,e){if(!t)return"";let r;try{r=new URL(t,e)}catch{return""}if(["blob:","data:"].includes(r.protocol))return"";let n=r.pathname.split("/").at(-1);try{return decodeURIComponent(n)}catch{return n}}function Xr(t,e,{sourceSize:r,localFileName:n}){let i=t.ownerDocument,o=i.defaultView,s=t.shadowRoot,a=o.matchMedia(Pn),c=o.matchMedia(Dn),l=i.createElement("style");l.textContent=Wr;let u=i.createElement("button");u.className="artwork",u.type="button",u.setAttribute("part","artwork"),u.setAttribute("aria-controls","display-inspector"),u.setAttribute("aria-expanded","false");let f=i.createElement("slot");f.name="original";let g=i.createElement("slot");g.name="caption";let d=i.createElement("aside");d.className="inspector",d.id="display-inspector",d.hidden=!0,d.setAttribute("part","inspector"),d.setAttribute("aria-label","Artwork inspector"),d.innerHTML=_n,e.before(u),u.append(e,f),s.append(l,g,d);let p=O=>d.querySelector(`#${O}`),h=d.querySelector(".inspector-filename"),x=d.querySelector(".inspector-close"),y=p("inspector-crt"),m=p("inspector-aspect"),A=p("inspector-original-row"),v=p("inspector-original"),C=p("inspector-rendered"),M=p("inspector-palette-kind"),E=[...d.querySelectorAll(".inspector-control")].map(O=>({input:O.querySelector("input"),output:O.querySelector("output")})),k=t.settings,z=qr.map(()=>{let O=i.createElement("li"),L=i.createElement("span");return L.setAttribute("role","img"),O.append(L),L});d.querySelector(".palette-colors").append(...z.map(O=>O.parentElement));let j=!1,R=!1,N=null,U=null,Y=null,H={x:0,y:0},W=null;function V(){let O=f.assignedElements().find(he=>he.localName==="img"),L=!!(O&&t.hasAttribute("original-view")),te=L&&O.alt||t.alt||"C64 artwork";if(u.title=L?"Click for image details":"Click to adjust display",u.setAttribute("aria-label",`Inspect ${te}`),u.toggleAttribute("data-original",L),f.hidden=!L,u.disabled=t.state.status!=="ready",u.disabled&&j&&fe(!0),!j)return;let Ae=L?O.currentSrc||O.src:t.src||t.srcA,Me=Bn(Ae,i.baseURI)||n()||te;h.textContent!==Me&&(h.textContent=Me,h.title=Me);let ge=L||!t.aspectCorrection;d.dataset.view=L?"original":"display",m.textContent=ge?"1:1":"True",m.title=ge?"Square pixels":"True Aspect (PAL C64 pixels)";let de=O?.naturalWidth?{width:O.naturalWidth,height:O.naturalHeight}:r();A.hidden=!de,v.textContent=Kr(de);let be=Number.parseInt(t.output,10);C.textContent=Kr(L&&de?{width:de.width*be,height:de.height*be}:t.frameSize);let xe=t.sourcePalette,we=L&&xe,Qe=we?xe:t.displayPalette;M.textContent=we?"Source":"Normalized";for(let[he,w]of z.entries()){let I=Qe[he],T=I&&(!xe||xe[he]!==null),q=T?Qn(I):"#000000",G=`${qr[he]}, ${T?q:"not used"}`;w.className=T?"palette-swatch":"palette-swatch palette-unused",w.style.backgroundColor=q,w.title!==G&&(w.title=G,w.setAttribute("aria-label",G))}y.disabled=c.matches&&t.state.display?.sourceKind==="related",y.textContent=t.mode==="pixels"?"Turn on CRT":"Turn off CRT";for(let{input:he,output:w}of E){let I=t.settings[he.name];he.valueAsNumber=I,he.setAttribute("aria-valuetext",`${I}%`),w.textContent=`${I}%`}D()}function D(){if(!j||d.hidden||d.inert||!a.matches)return;let O=u.getBoundingClientRect(),L=Y??{x:O.right+Nn,y:O.top};H={x:$r(L.x,d.offsetWidth,i.documentElement.clientWidth),y:$r(L.y,d.offsetHeight,o.innerHeight)},d.style.left=`${H.x}px`,d.style.top=`${H.y}px`}function $(){d.hidden=!0,d.inert=!1,d.removeAttribute("popover"),W=null,delete d.dataset.dragging}function ce(){if(j){if(h.tabIndex=a.matches?0:-1,a.matches&&!R){if(d.hidden||d.inert)return;let O=Ze({opacity:o.getComputedStyle(d).opacity},{opacity:0});O?(d.inert=!0,O.onfinish=$):$();return}d.inert&&(N?.cancel(),d.inert=!1),d.hidden=!1,a.matches&&typeof d.showPopover=="function"?d.hasAttribute("popover")||(d.setAttribute("popover","manual"),d.showPopover()):d.removeAttribute("popover"),D()}}function le(O){Y=O,D(),Y=H}function ue(){Y=null,D()}function Ze(O,L){return N?.cancel(),N=c.matches||typeof d.animate!="function"?null:d.animate([O,L],{duration:180,easing:"cubic-bezier(0.2, 0.8, 0.2, 1)"}),N}let _e={opacity:0,transform:"translateY(0.5rem) scale(0.98)"},ut={opacity:1,transform:"none"};function Ct(){if(j||u.disabled)return;let O=At.get(i);O&&O!==fe&&O(!0,!1),At.set(i,fe),j=!0,Y=null;let L=u.getBoundingClientRect(),te=Math.min(L.right,i.documentElement.clientWidth)-Math.max(L.left,0),Ae=Math.min(L.bottom,o.innerHeight)-Math.max(L.top,0);R=te>0&&Ae>0&&te*Ae>=L.width*L.height*Zt,u.setAttribute("aria-expanded","true"),ce(),V(),!d.hidden&&!d.inert&&Ze(_e,ut);let Me=new o.AbortController,{signal:ge}=Me;i.addEventListener("keydown",we=>{we.key==="Escape"&&!we.defaultPrevented&&(we.preventDefault(),fe())},{signal:ge}),a.addEventListener("change",ce,{signal:ge});let de=new o.ResizeObserver(D);de.observe(u),de.observe(d);let be=new o.IntersectionObserver(we=>{if(ge.aborted)return;let Qe=we.at(-1).intersectionRatio>=Zt;Qe!==R&&(R=Qe,ce())},{threshold:Zt});be.observe(u);let xe=()=>{a.matches&&(be.takeRecords(),be.unobserve(u),be.observe(u),D())};o.addEventListener("resize",xe,{signal:ge}),o.addEventListener("scroll",xe,{capture:!0,passive:!0,signal:ge}),U=()=>{Me.abort(),de.disconnect(),be.disconnect()}}function fe(O=!1,L=!0){if(!j&&d.hidden)return;j=!1,U?.(),U=null,u.setAttribute("aria-expanded","false"),L&&d.contains(s.activeElement)&&u.focus({preventScroll:!0});let te=()=>{$(),At.get(i)===fe&&At.delete(i)};if(O||d.hidden||d.inert)N?.cancel(),te();else{let Ae=Ze(ut,_e);Ae?Ae.onfinish=te:te()}}let me=new o.AbortController,{signal:Je}=me;u.addEventListener("click",()=>j?fe():Ct()),x.addEventListener("click",()=>fe()),f.addEventListener("slotchange",V),t.addEventListener("load",V,{capture:!0,signal:Je}),c.addEventListener("change",V,{signal:Je});for(let{input:O}of E)O.addEventListener("input",()=>{t[O.name]=O.valueAsNumber,V()});p("inspector-reset").addEventListener("click",()=>{let O={...t.settings};for(let{input:L}of E)O[L.name]=k[L.name];t.settings=O,V()}),y.addEventListener("click",()=>{t.mode=t.mode==="pixels"?"display":"pixels",V()}),d.addEventListener("pointerdown",O=>{!j||!a.matches||O.button!==0||O.target.closest("input, button, a, label")||(N?.cancel(),W={pointer:O.pointerId,x:O.clientX-H.x,y:O.clientY-H.y},d.setPointerCapture(O.pointerId),d.dataset.dragging="",O.preventDefault())}),d.addEventListener("pointermove",O=>{!j||W?.pointer!==O.pointerId||le({x:O.clientX-W.x,y:O.clientY-W.y})});let et=O=>{W?.pointer===O.pointerId&&(W=null,delete d.dataset.dragging)};d.addEventListener("pointerup",et),d.addEventListener("pointercancel",et),d.addEventListener("lostpointercapture",et);let Mt={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};return h.addEventListener("keydown",O=>{let L=Mt[O.key];if(!j||!a.matches||!L&&O.key!=="Home")return;if(O.preventDefault(),!L){ue();return}let te=O.shiftKey?40:8;le({x:H.x+L[0]*te,y:H.y+L[1]*te})}),h.addEventListener("dblclick",ue),V(),{update:V,disconnect(){fe(!0,!1),me.abort(),u.before(e),u.remove(),l.remove(),g.remove(),d.remove()}}}var Fn=t=>t[0].toUpperCase()+t.slice(1),Ot=Object.freeze(Object.fromEntries(Object.keys(zt).map(t=>[t==="chipRevision"?t:`vice${Fn(t)}`,t]))),Yr=Object.freeze(Object.fromEntries(Object.entries(Ot).map(([t,e])=>[t,zt[e]])));function Xe(t){return Object.fromEntries(Object.entries(t).map(([e,r])=>[Ot[e],r]))}function Ye(t={}){if(t===null||typeof t!="object"||Array.isArray(t))throw new TypeError("settings must be an object");for(let e of Object.keys(t))if(!Object.hasOwn(Ot,e))throw new TypeError(`unknown setting: ${e}`);return Zr(ze(Xe(t)))}function Zr(t){return Object.freeze(Object.fromEntries(Object.entries(Ot).map(([e,r])=>[e,t[r]])))}function It(t){return Object.freeze({...t,settings:Zr(t.settings)})}var ke=Object.freeze({"chip-revision":"chipRevision","vice-brightness":"viceBrightness","vice-contrast":"viceContrast","vice-saturation":"viceSaturation","vice-tint":"viceTint","vice-gamma":"viceGamma","vice-blur":"viceBlur","vice-scanline-shade":"viceScanlineShade","vice-odd-line-offset":"viceOddLineOffset","vice-u-only-delay-line":"viceUOnlyDelayLine"}),Gn=Object.freeze({output:"output",mode:"mode","aspect-correction":"aspectCorrection",playing:"playing","phase-duration":"phaseDurationMilliseconds"}),Jt=Object.freeze({output:ft,mode:"display",aspectCorrection:!0,playing:!0,phaseDurationMilliseconds:20}),Ue=Object.freeze({...ke,...Gn});function K(t,e={},r){let n=new F("component",t,e);return r!==void 0&&(n.cause=r),n}function Vn(t){let e=t.trim().toLowerCase();if(e===""||e==="true")return!0;if(e==="false")return!1;throw K("invalidAttribute")}function Et(t,e){let r=Ue[t];if(!r)throw K("invalidAttribute",{attribute:t});let n=ke[t]?Yr[r]:Jt[r];if(e===null)return n;try{let i=e;if(typeof n=="boolean"&&(i=Vn(e)),typeof n=="number"){if(!e.trim())throw Error("empty numeric value");i=Number(e)}if(ke[t])Ye({[r]:i});else if(r==="output")Be(i);else{if(r==="mode"&&!["pixels","display"].includes(i))throw Error("invalid mode");if(r==="phaseDurationMilliseconds"&&(!Number.isFinite(i)||i<1))throw Error("invalid phase duration")}return i}catch(i){throw K("invalidAttribute",{attribute:t,value:e},i)}}var er="crt-display",rr=Symbol.for("CRTDisplayKit.crt-display.contract"),Wn="0.3.0";function Jr(){let t,e,r=new Promise((n,i)=>{t=n,e=i});return r.catch(()=>{}),{promise:r,resolve:t,reject:e,started:!1,settled:!1}}function tr(t){if(typeof Blob<"u"){let e=!1;try{Object.getOwnPropertyDescriptor(Blob.prototype,"size").get.call(t),e=!0}catch{}if(e)return t instanceof Blob?t:new Blob([t],{type:t.type})}return t instanceof Uint8Array?new Uint8Array(t):t instanceof ArrayBuffer?t.slice(0):ne.has(t)?t:t&&typeof t=="object"&&"rgba"in t?(ee(t.width,t.height),Pe(t)):t}var lt=class extends(globalThis.HTMLElement??class{}){static[rr]=2;static version=Wn;static observedAttributes=["src","src-a","src-b","even-column-phase","alt","inspector","original-view",...Object.keys(Ue)];#t;#E;#C;#e=null;#n=!1;#M=!1;#r={...Jt,settings:Ye()};#i=null;#h=null;#u=null;#p=0;#o=Jr();#m="idle";#f=null;#s=!1;#w=!1;#y="auto";#v;#b=null;#a=null;constructor(){super();let e=this.attachShadow({mode:"open"});e.innerHTML=`<style>
      :host { display:inline-block; max-width:100%; vertical-align:top; }
      :host([hidden]) { display:none; }
      canvas { display:block; width:100%; height:auto; background:var(--crt-display-background,transparent); image-rendering:var(--crt-display-image-rendering,auto); }
      :host([mode="pixels"]) canvas { image-rendering:var(--crt-display-image-rendering,pixelated); }
      [hidden] { display:none; }
      .status { color:var(--crt-display-status-color,inherit); font:inherit; padding:0.5em 0; }
    </style><style></style><canvas part="canvas" hidden role="img"></canvas>
    <div class="status" part="status" role="status" aria-live="polite"><slot name="fallback"><span></span></slot></div>`,this.#t=e.querySelector("canvas"),this.#v=e.querySelectorAll("style")[1],this.#E=e.querySelector(".status"),this.#C=e.querySelector("span")}connectedCallback(){if(!this.#n){if(!this.#M){this.#M=!0;for(let e of["settings",...Object.values(Ue),"alt","src","srcA","srcB","evenColumnPhase","image"])if(Object.hasOwn(this,e)){let r=this[e];delete this[e],this[e]=r}}this.#n=!0,this.#z(),this.#S(),this.#A(),this.#k(),this.#i?(this.#o.settled&&this.#U(),this.#Q(this.#p)):this.#l("idle")}}disconnectedCallback(){this.#P()}adoptedCallback(){this.#P();let e=this.ownerDocument.createElement("canvas");if(e.setAttribute("part","canvas"),e.setAttribute("role","img"),this.#s)try{let r=this.#t.getContext("2d").getImageData(0,0,this.#t.width,this.#t.height);e.width=r.width,e.height=r.height,e.getContext("2d").putImageData(r,0,0)}catch{this.#s=!1}e.hidden=!this.#s,this.#t.replaceWith(e),this.#t=e,this.#A(),this.isConnected&&this.connectedCallback()}#S(){if(this.#e)return;let{settings:e,...r}=this.#r;this.#e=Gr({canvas:this.#t,...r,settings:Xe(e),deviceScale:this.#T()}),this.#e.addEventListener("render",this.#D),this.#e.addEventListener("error",this.#N)}#T(){let e=this.ownerDocument.defaultView?.devicePixelRatio;return Number.isFinite(e)&&e>1?Math.round(e):1}#z(){this.#R();let e=this.ownerDocument.defaultView;typeof e?.matchMedia=="function"&&Number.isFinite(e.devicePixelRatio)&&(this.#b=e.matchMedia(`(resolution: ${e.devicePixelRatio}dppx)`),this.#b.addEventListener("change",this.#j))}#R(){this.#b?.removeEventListener("change",this.#j),this.#b=null}#j=()=>{if(this.#n){this.#z();try{this.#e?.setDeviceScale(this.#T())}catch(e){this.#c(e)}}};#L(){let e=this.#s?this.#e?.frameSize:null,r=e&&this.#t.width!==e.width?`:host { contain: inline-size; contain-intrinsic-inline-size: ${e.width}px; }`:"";this.#v.textContent!==r&&(this.#v.textContent=r)}#P(){this.#n=!1,this.#a?.disconnect(),this.#a=null,this.#R(),this.#p++,this.#u?.abort(),this.#u=null,this.#e&&(this.#e.removeEventListener("render",this.#D),this.#e.removeEventListener("error",this.#N),this.#e.dispose(),this.#e=null),this.#o.started&&!this.#o.settled&&this.#g(!1,K("disconnected")),this.#l("disconnected")}#D=e=>{this.#n&&(this.#s=!0,this.#t.hidden=!1,this.#L(),e.detail.reason!=="phase"&&this.#a?.update(),this.#x("render",{reason:e.detail.reason,canvas:this.#t,state:It(e.detail.state)}))};#N=e=>{this.#r={...this.#r,playing:!1},this.#d("playing","false"),this.#c(e.detail.error)};#x(e,r={}){this.dispatchEvent(new CustomEvent(e,{bubbles:!0,composed:!0,detail:Object.freeze({...r,status:this.#m})}))}#A(){let e=this.getAttribute("alt");e===""?(this.#t.setAttribute("aria-hidden","true"),this.#t.removeAttribute("aria-label")):(this.#t.removeAttribute("aria-hidden"),this.#t.setAttribute("aria-label",e??"C64 artwork")),this.#a?.update()}#k(){!this.#n||!this.ownerDocument.defaultView||(this.hasAttribute("inspector")?this.#a??=Xr(this,this.#t,{sourceSize:()=>this.#e?.sourceSize,localFileName:()=>this.#i?.kind==="image"?this.#i.value?.name:""}):(this.#a?.disconnect(),this.#a=null))}#l(e){this.#m=e,this.setAttribute("aria-busy",e==="loading"?"true":"false");let r={idle:"Choose an image to display.",loading:"Loading image...",error:"Unable to display this image.",disconnected:""};this.#C.textContent=r[e]??"",this.#E.hidden=e==="ready"||e==="disconnected",this.#t.hidden=!this.#s,this.#a?.update()}#c(e){this.#f=e instanceof F?e:K("displayFailed",{},e),this.#l("error"),this.#x("error",{error:this.#f})}#U(){this.#p++,this.#u?.abort(),this.#u=null,this.#o.started&&!this.#o.settled&&this.#g(!1,K("superseded")),(this.#o.started||this.#o.settled)&&(this.#o=Jr()),this.#o.started=!0}#g(e,r){let n=this.#o;n.settled||(n.settled=!0,(e?n.resolve:n.reject)(r))}async#V(e,r){if(e.error)throw e.error;let n=e.value,i=null,o;if(e.kind==="urls"&&e.value.some(c=>!c?.trim()))throw K("incompletePhasePair");if(e.kind==="url"||e.kind==="urls")try{e.kind==="urls"?(o=e.value.map(c=>new URL(c,this.ownerDocument.baseURI).href),i=JSON.stringify(o)):i=new URL(e.value,this.ownerDocument.baseURI).href}catch(c){throw K("invalidSourceURL",{},c)}if(this.#h?.source===e&&this.#h.url===i)return{prepared:this.#h.prepared,url:i};if(o){let[c,l]=await Promise.all(o.map(async g=>ct(await this.#_(g,r),{signal:r}))),u=e.role==="auto"?Lr(c.sourceImage,l.sourceImage):e.role==="phaseA"?0:1,f=Pr({phaseA:c,phaseB:l,evenColumnPhase:u===0?"phaseA":"phaseB"});if(u===null)throw K("inconclusivePhaseAlignment");return{prepared:f,url:i}}i!==null&&(n=await this.#_(i,r));let s=ne.get(n),a;if(["prepared","accepted","relatedPrepared","relatedAccepted"].includes(s))a=n;else if(s==="decoded"||n&&typeof n=="object"&&"rgba"in n)a=De(n);else if(typeof Blob<"u"&&n instanceof Blob||n instanceof Uint8Array||n instanceof ArrayBuffer)a=await ct(n,{signal:r});else throw K("invalidInput");return{prepared:a,url:i}}async#_(e,r){let n;try{n=await this.ownerDocument.defaultView.fetch(e,{signal:r})}catch(i){throw K("sourceLoadFailed",{url:e},i)}if(!n.ok)throw K("httpError",{url:e,status:n.status});return tr(await n.blob())}async#Q(e){if(!this.#n||!this.#i)return;let r=new AbortController,n=this.#i,i=this.#e;this.#u=r,this.#f=null,this.#l("loading"),this.#x("loading");let o=()=>this.#n&&e===this.#p&&!r.signal.aborted;try{if(!o())return;let s=await this.#V(n,r.signal);if(!o())return;let a=s.prepared;if(await i.setImage(a,{signal:r.signal}),!o())return;this.#h={source:n,url:s.url,prepared:a},this.#u=null,this.#f=null,this.#l("ready"),this.#g(!0,this.#t),this.#x("ready",{canvas:this.#t,state:It(i.state)})}catch(s){if(!o())return;let a=s instanceof F?s:K("displayFailed",{},s);r.abort(),this.#u=null,this.#g(!1,a),this.#c(a)}}#O(e){this.#U(),this.#i=e,e?this.#n&&this.#Q(this.#p):(this.#h=null,this.#e&&(this.#e.dispose(),this.#e=null),this.#t.width=this.#t.height=0,this.#s=!1,this.#L(),this.#g(!1,K("noSource")),this.#l(this.#n?"idle":"disconnected"),this.#n&&this.#S())}#B(){let e=this.getAttribute("src-a"),r=this.getAttribute("src-b"),n=this.getAttribute("src"),i=n?.trim()?{kind:"url",value:n}:e?.trim()||r?.trim()?{kind:"urls",value:[e,r],role:this.#y}:null;i&&this.#i?.kind===i.kind&&JSON.stringify(this.#i)===JSON.stringify(i)||this.#O(i)}#d(e,r){this.#w=!0;try{r===null?this.removeAttribute(e):this.setAttribute(e,r)}finally{this.#w=!1}}#F(e,r){let n=this.#r;Object.values(ke).includes(e)?this.#r={...n,settings:Ye({...n.settings,[e]:r})}:this.#r={...n,[e]:r};try{this.#e&&(Object.values(ke).includes(e)?this.#e.updateSettings(Xe({[e]:r})):e==="output"?this.#e.setOutput(r):e==="mode"?this.#e.setMode(r):e==="aspectCorrection"?this.#e.setAspectCorrection(r):e==="playing"?this.#e[r?"play":"pause"]():this.#e.setPhaseDuration(r))}catch(i){throw this.#r=n,i}this.#f=null,this.#m==="error"&&this.#s&&this.#l("ready")}attributeChangedCallback(e,r,n){if(!(this.#w||r===n)){if(e==="alt"){this.#A();return}if(e==="inspector"){this.#k();return}if(e==="original-view"){this.#a?.update();return}if(["src","src-a","src-b"].includes(e)){if(n?.trim())for(let i of e==="src"?["src-a","src-b"]:["src"])this.#d(i,null);this.#B();return}if(e==="even-column-phase"){let i=n??"auto";if(!["auto","phaseA","phaseB"].includes(i)){this.#c(K("invalidAttribute",{attribute:e,value:n}));return}this.#y=i,this.#i?.kind==="urls"&&this.#B();return}try{this.#F(Ue[e],Et(e,n))}catch(i){this.#c(i)}}}get canvas(){return this.#t}get ready(){return this.#o.promise}get state(){return Object.freeze({status:this.#m,error:this.#f,display:this.#e?It(this.#e.state):null})}get image(){return this.#i?.kind==="image"?tr(this.#i.value):null}set image(e){for(let n of["src","src-a","src-b"])this.#d(n,null);let r=null;if(e!=null)try{r={kind:"image",value:tr(e)}}catch(n){r={kind:"image",error:n}}this.#O(r)}get src(){return this.getAttribute("src")??""}set src(e){for(let r of["src-a","src-b"])this.#d(r,null);e==null?this.hasAttribute("src")?this.removeAttribute("src"):this.#O(null):this.setAttribute("src",String(e))}get srcA(){return this.getAttribute("src-a")??""}set srcA(e){this.#G("src-a",e)}get srcB(){return this.getAttribute("src-b")??""}set srcB(e){this.#G("src-b",e)}#G(e,r){r==null?this.removeAttribute(e):this.setAttribute(e,String(r))}get evenColumnPhase(){return this.#y}set evenColumnPhase(e){if(e!=null&&!["auto","phaseA","phaseB"].includes(e)){let r=K("invalidAttribute",{attribute:"even-column-phase",value:e});throw this.#c(r),r}e==null?this.removeAttribute("even-column-phase"):this.setAttribute("even-column-phase",e)}get alt(){return this.getAttribute("alt")??""}set alt(e){e==null?this.removeAttribute("alt"):this.setAttribute("alt",String(e))}get settings(){return this.#r.settings}set settings(e){let r;try{r=Ye(e)}catch(i){let o=K("invalidSettings",{},i);throw this.#c(o),o}let n=this.#r;this.#r={...n,settings:r};try{this.#e?.replaceSettings(Xe(r))}catch(i){throw this.#r=n,this.#c(i),i}for(let[i,o]of Object.entries(ke))this.#d(i,String(r[o]));this.#f=null,this.#m==="error"&&this.#s&&this.#l("ready")}get displayPalette(){return Yt(Xe(this.#r.settings))}get frameSize(){let e=this.#s?this.#e?.frameSize:null;return e?Object.freeze({width:e.width,height:e.height}):null}get sourcePalette(){return this.#s?this.#e?.sourcePalette??null:null}#I(){if(!this.#e)throw K("disconnected");return this.#e}play(){this.playing=!0}pause(){this.playing=!1}readback(){return this.#I().readback()}exportIndexedPNG(e){return this.#I().exportIndexedPNG(e)}exportRenderedPNG(e){return this.#I().exportRenderedPNG(e)}#W(e){return Object.hasOwn(this.#r.settings,e)?this.#r.settings[e]:this.#r[e]}#H(e,r){let n;try{let i=Et(e,null);if(r!=null&&typeof r!=typeof i)throw K("invalidAttribute",{attribute:e});n=Et(e,r==null?null:String(r)),this.#F(Ue[e],n)}catch(i){throw this.#c(i),i}this.#d(e,r==null?null:String(n))}static{for(let[e,r]of Object.entries(Ue))Object.defineProperty(this.prototype,r,{configurable:!0,get(){return this.#W(r)},set(n){this.#H(e,n)}})}};function Hn(){if(!globalThis.customElements||!globalThis.HTMLElement)throw K("browserUnavailable");let t=customElements.get(er);if(t){if(t[rr]!==lt[rr])throw K("registrationConflict",{name:er});return t}return customElements.define(er,lt),lt}var ao=globalThis.customElements&&globalThis.HTMLElement?Hn():null;})();
