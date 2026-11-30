/**
 * GLSL ES 3.00 shader source for the story scene, copied verbatim from the prototype's story.js.
 * Do not edit for style: the look depends on every constant here.
 */

export const COMMON = `
uniform float uSolid, uInv, uYmin, uYmax;
float hash(vec3 p){ p = fract(p*0.3183099 + 0.1); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float noise(vec3 x){ vec3 i = floor(x), f = fract(x); f = f*f*(3.0-2.0*f);
  return mix(mix(mix(hash(i), hash(i+vec3(1,0,0)), f.x), mix(hash(i+vec3(0,1,0)), hash(i+vec3(1,1,0)), f.x), f.y),
             mix(mix(hash(i+vec3(0,0,1)), hash(i+vec3(1,0,1)), f.x), mix(hash(i+vec3(0,1,1)), hash(i+vec3(1,1,1)), f.x), f.y), f.z); }
float reveal(vec3 p){ float h = clamp((p.y - uYmin) / (uYmax - uYmin), 0.0, 1.0); h = mix(h, 1.0 - h, uInv);
  return uSolid*1.5 - 0.25 - (h*0.72 + noise(p*4.0)*0.28); }`;

export const DUST_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aDrift; layout(location=1) in vec4 aR; layout(location=2) in vec3 aT; layout(location=3) in vec3 aN;
uniform mat4 uVP; uniform mat3 uRot; uniform vec3 uOff, uPtr, uCentre; uniform vec2 uHalf; uniform float uT, uForm, uD, uPx, uFade;
out float vA; out float vAcc;
${COMMON}
float ease(float t){ return t*t*(3.0-2.0*t); }
void main(){
  vec3 d = aDrift + uCentre;
  d.x = uCentre.x + mod(aDrift.x + uT*0.04*(0.4+aR.x) + uHalf.x, 2.0*uHalf.x) - uHalf.x;
  d.y += sin(uT*(0.18+aR.y*0.3) + aR.z*6.283)*0.12; d.z += cos(uT*(0.15+aR.x*0.25) + aR.w*6.283)*0.16;
  float bound = step(aR.w, 0.86);
  float f = bound * ease(clamp(uForm*1.7 - aR.y*0.7, 0.0, 1.0));
  float v = reveal(aT), made = smoothstep(-0.03, 0.05, v);
  float hover = (0.012 + 0.03*aR.z + 0.012*sin(uT*1.7 + aR.x*6.283)) * (1.0 - made);
  vec3 p = mix(d, uOff + uRot*(aT + aN*hover), f);
  float arc = sin(f*3.14159);
  p += arc * (vec3(aR.y-0.5, aR.z-0.5, aR.w-0.3)*vec3(1.8,1.3,2.8) + 0.3*vec3(sin(p.y*2.1+uT*0.7+aR.x*6.0), cos(p.x*1.7+uT*0.6), sin(p.x*1.3+p.y*1.1+uT*0.5)));
  vec2 dv = p.xy - uPtr.xy; float push = smoothstep(0.5, 0.0, length(dv)) * uPtr.z * (1.0 - made*f);
  p.xy += normalize(dv + 1e-5)*push*0.2; p.z += push*0.4;
  gl_Position = uVP * vec4(p, 1.0);
  float dist = gl_Position.w, blur = abs(dist - uD), gone = made*f;
  float size = uPx * mix(1.1 + aR.w*1.8, 1.3, f) * (1.0 + blur*0.9) * (uD / max(dist, 0.25)) * (1.0 - gone);
  gl_PointSize = min(size, uPx*46.0);
  vec2 ndc = gl_Position.xy / dist; float beam = exp(-pow((ndc.x + ndc.y*0.53 - 0.38)/0.36, 2.0));
  float flare = f * smoothstep(-0.10, -0.01, v) * (1.0 - made);
  vA = (mix(0.09 + 0.5*beam, 0.5, f) + flare*0.9) / (1.0 + blur*blur*1.1) * (1.0 - gone) * smoothstep(0.2, 0.7, dist) * mix(1.0, uFade, bound);
  vAcc = max(step(0.9, aR.w)*(1.0 - f), flare);
}`;
export const DUST_FS = `#version 300 es
precision mediump float; in float vA; in float vAcc; out vec4 o;
void main(){ float d = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.12, d) * vA;
  o = vec4(mix(vec3(0.80,0.88,1.0), vec3(1.0,0.77,0.42), vAcc)*a, a); }`;

export const STONE_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec2 aUV;
uniform mat4 uVP; uniform mat3 uRot; uniform vec3 uOff;
out vec3 vLocal; out vec3 vN; out vec3 vW; out vec2 vUV;
void main(){ vLocal = aP; vN = uRot*aN; vW = uOff + uRot*aP; vUV = aUV; gl_Position = uVP * vec4(vW, 1.0); }`;
export const STONE_FS = `#version 300 es
precision highp float;
in vec3 vLocal; in vec3 vN; in vec3 vW; in vec2 vUV;
uniform vec3 uEye, uTint, uKey; uniform float uFog; uniform float uCut, uAlpha, uRough, uGlow, uHasMap, uHasAlbedo, uRim, uMason, uDetail; uniform mat3 uRot; uniform sampler2D uNormalMap, uAOMap, uAlbedoMap; out vec4 o;
${COMMON}
// tangent frame from screen-space derivatives, so the mesh needs no stored tangents
mat3 frame(vec3 N, vec3 p, vec2 uv){ vec3 dp1 = dFdx(p), dp2 = dFdy(p); vec2 du1 = dFdx(uv), du2 = dFdy(uv);
  vec3 dp2p = cross(dp2, N), dp1p = cross(N, dp1); vec3 T = dp2p*du1.x + dp1p*du2.x, B = dp2p*du1.y + dp1p*du2.y;
  float inv = inversesqrt(max(max(dot(T,T), dot(B,B)), 1e-12)); return mat3(T*inv, B*inv, N); }
void main(){
  float v = reveal(vLocal); float edge = mix(v, -v, uCut); if (edge < 0.0) discard;
  vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n;
  float ao = 1.0;
  if (uHasMap > 0.5) { vec3 m = texture(uNormalMap, vUV).xyz*2.0 - 1.0; m.xy *= 1.35; n = normalize(frame(n, vW, vUV) * normalize(m)); ao = mix(1.0, texture(uAOMap, vUV).r, 0.9); ao *= ao; }
  vec3 V = normalize(uEye - vW);
  float vein = noise(vLocal*2.2 + noise(vLocal*1.3)*2.5);
  vec3 base = mix(vec3(0.80,0.83,0.90), vec3(0.93,0.95,1.0), noise(vLocal*7.0));
  base = mix(base, vec3(0.42,0.47,0.58), smoothstep(0.035, 0.0, abs(vein - 0.5))*0.5*(1.0 - 0.7*uRough));
  // the scan's own surface colour, cooled slightly toward the scene's light
  if (uHasAlbedo > 0.5) { vec3 a = pow(texture(uAlbedoMap, vUV).rgb, vec3(2.2)); base = mix(a, vec3(dot(a, vec3(0.3,0.6,0.1))), 0.35) * vec3(1.02,1.08,1.2) * 1.25; }
  float sparkle = 1.0;
  if (uDetail > 0.5) { // Carrara marble: the weathered scan is lifted toward clean white stone, then veined
    float lum = dot(base, vec3(0.3, 0.6, 0.1));
    base = mix(base, vec3(0.90, 0.92, 0.97)*(0.5 + 0.62*lum), 0.6);
    float g = 0.5*noise(vLocal*95.0) + 0.3*noise(vLocal*230.0) + 0.2*noise(vLocal*540.0);
    base *= 0.88 + 0.24*g;                                                             // crystalline grain
    vec3 wp = vLocal + 0.38*vec3(noise(vLocal*1.9), noise(vLocal*1.9 + 7.0), noise(vLocal*1.9 + 13.0));   // veins wander: the pattern is warped before it is read
    base *= 0.86 + 0.26*noise(wp*1.3);                                                 // soft clouding through the block
    float v1 = abs(noise(wp*2.6) - 0.5), v2 = abs(noise(wp*6.1 + 3.0) - 0.5), v3 = abs(noise(wp*14.0 + 9.0) - 0.5);
    float vein = smoothstep(0.034, 0.0, v1)*0.8 + smoothstep(0.02, 0.0, v2)*0.5 + smoothstep(0.012, 0.0, v3)*0.28;
    vein *= smoothstep(0.35, 0.6, noise(vLocal*1.1 + 30.0)) * (1.0 - 0.6*smoothstep(0.85, 1.0, vLocal.y));   // veins come and go rather than closing into rings, and stay light on the face
    base = mix(base, vec3(0.27, 0.33, 0.48), clamp(vein, 0.0, 1.0)*0.62);              // grey-blue veins at three scales
    vec3 gp = vLocal*260.0; float e = 0.4, h0 = noise(gp);
    n = normalize(n - uRot*vec3(noise(gp + vec3(e,0,0)) - h0, noise(gp + vec3(0,e,0)) - h0, noise(gp + vec3(0,0,e)) - h0)*0.2);
    sparkle = 0.5 + 1.1*noise(vLocal*420.0); }
  // rough faces read as cut stone: a fine, low-contrast grain rather than coarse blotches
  base *= mix(1.0, 0.9 + 0.2*(0.6*noise(vLocal*64.0) + 0.4*noise(vLocal*150.0)), uRough) * uTint;
  if (uMason > 0.5) { // coursed masonry: a joint every course, and upright joints staggered from course to course
    float row = floor(vLocal.y/0.46), jy = abs(fract(vLocal.y/0.46) - 0.5), jx = abs(fract((vLocal.x + vLocal.z)/0.92 + row*0.5) - 0.5);
    float joint = max(smoothstep(0.47, 0.495, jy), smoothstep(0.485, 0.498, jx));
    base *= (0.86 + 0.28*hash(vec3(row, floor((vLocal.x + vLocal.z)/0.92 + row*0.5), 1.0))) * (1.0 - 0.45*joint); }
  vec3 L1 = normalize(uKey), L2 = normalize(vec3(-0.85, 0.1, -0.2));
  float d1 = max((dot(n, L1) + 0.2)/1.2, 0.0), d2 = max((dot(n, L2) + 0.4)/1.4, 0.0);
  vec3 H = normalize(L1 + V);
  vec3 col = base * (vec3(0.86,0.93,1.0)*d1*1.15 + vec3(0.05,0.14,0.46)*d2*0.34 + vec3(0.010,0.016,0.04)) * ao;
  col += vec3(0.85,0.93,1.0) * pow(max(dot(n, H), 0.0), 56.0) * 0.3 * sparkle * d1 * (1.0 - uRough) * ao;
  if (uDetail > 0.5) { // marble lets light in: a broad polished sheen, and a glow where light passes through thin edges
    col += vec3(0.80,0.90,1.0) * pow(max(dot(n, H), 0.0), 12.0) * 0.10 * d1 * ao;
    col += base * vec3(0.45,0.68,1.0) * pow(clamp(dot(V, -L1), 0.0, 1.0), 2.5) * pow(1.0 - abs(dot(n, V)), 1.5) * 0.9; }
  col += vec3(0.16,0.42,1.0) * pow(1.0 - max(dot(n, V), 0.0), 2.6) * uRim;
  col += vec3(1.0,0.77,0.42) * smoothstep(0.032, 0.0, edge) * 1.25 * uGlow * step(0.002, uSolid) * step(uSolid, 0.998);
  col = mix(col, vec3(0.02,0.05,0.16), smoothstep(9.0 * uFog, 30.0 * uFog, distance(uEye, vW)));
  o = vec4(col*uAlpha, uAlpha);
}`;

// lines (the measure), chips (the carving), light shafts and the floor share one small "effects" program each
export const LINE_VS = `#version 300 es
precision highp float; layout(location=0) in vec4 aPT; uniform mat4 uVP; uniform mat3 uRot; uniform vec3 uOff; uniform float uDraw, uScan, uPulse; out float vA;
void main(){ gl_Position = uVP * vec4(uOff + uRot*aPT.xyz, 1.0); vA = smoothstep(0.0, 0.06, uDraw*1.25 - aPT.w) * smoothstep(0.0, 0.15, uDraw);
  float dq = (aPT.w - uScan)/0.07; vA *= mix(1.0, 0.62 + 1.5*exp(-dq*dq), uPulse); }`;
export const LINE_FS = `#version 300 es
precision mediump float; in float vA; uniform vec3 uCol; out vec4 o; void main(){ o = vec4(uCol*vA*0.85, vA*0.85); }`;

export const CHIP_VS = `#version 300 es
precision highp float; layout(location=0) in vec4 aC; uniform mat4 uVP; uniform mat3 uRot; uniform vec3 uOff, uSize; uniform float uCarve, uT, uPx, uYmin, uYmax; out float vA;
void main(){ float age = (uCarve*1.12 - aC.x) * 7.0; float ang = aC.y*6.2832; vec3 dir = vec3(cos(ang), 0.0, sin(ang));
  vec3 p0 = vec3(dir.x*uSize.x, mix(uYmax, uYmin, aC.x), dir.z*uSize.z);
  vec3 p = p0 + (dir*(0.7 + aC.z*1.3) + vec3(0.0, 0.5 + aC.w, 0.0))*age - vec3(0.0, 1.5, 0.0)*age*age;
  p += 0.04*vec3(sin(uT*3.0 + aC.y*40.0), 0.0, cos(uT*2.6 + aC.z*40.0))*age;
  gl_Position = uVP * vec4(uOff + uRot*p, 1.0);
  float live = step(0.0, age) * (1.0 - smoothstep(0.9, 1.5, age)) * step(0.001, uCarve) * step(uCarve, 0.999);
  gl_PointSize = uPx * (1.0 + aC.w*2.6) * (3.6 / max(gl_Position.w, 0.3)) * live; vA = live * (0.3 + aC.z*0.4); }`;
export const CHIP_FS = `#version 300 es
precision mediump float; in float vA; out vec4 o;
void main(){ vec2 q = abs(gl_PointCoord - 0.5); float a = step(q.x + q.y, 0.5) * vA; o = vec4(vec3(0.85,0.92,1.0)*a, a); }`;

export const WIRE_VS = `#version 300 es
precision highp float; layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; uniform mat4 uVP; uniform mat3 uRot; uniform vec3 uOff; uniform float uBand, uWidth, uAmt, uBase; out float vA;
void main(){ gl_Position = uVP * vec4(uOff + uRot*(aP + aN*0.004), 1.0); float d = (aP.y - uBand)/uWidth; vA = (exp(-d*d) + uBase) * uAmt; }`;
export const WIRE_FS = `#version 300 es
precision mediump float; in float vA; out vec4 o; void main(){ o = vec4(vec3(0.32,0.60,1.0)*vA, 0.0); }`;

export const FX_VS = `#version 300 es
precision highp float; layout(location=0) in vec3 aP; layout(location=1) in vec2 aUV; uniform mat4 uVP; out vec2 vUV; out vec3 vW;
void main(){ vUV = aUV; vW = aP; gl_Position = uVP * vec4(aP, 1.0); }`;
export const FX_FS = `#version 300 es
precision highp float; in vec2 vUV; in vec3 vW; uniform float uMode, uT, uAmt; uniform vec3 uFig; out vec4 o;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n2(vec2 x){ vec2 i = floor(x), f = fract(x); f = f*f*(3.0-2.0*f); return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
void main(){
  if (uMode < 0.5) { // a shaft of light: soft across, streaked along, fading toward the floor
    float across = smoothstep(0.0, 0.35, vUV.x) * smoothstep(1.0, 0.65, vUV.x);
    float streak = 0.55 + 0.45*n2(vec2(vUV.x*9.0, vUV.y*1.5 - uT*0.05));
    float a = across * streak * smoothstep(1.0, 0.1, vUV.y) * smoothstep(0.0, 0.12, vUV.y) * 0.14 * uAmt;
    o = vec4(vec3(0.30,0.55,1.0)*a, 0.0);
  } else {           // the floor: a pool of blue light, and the figure's shadow
    float r = length(vW.xz - uFig.xz);
    float pool = exp(-r*r/5.0) * 0.22 * uAmt, shadow = smoothstep(1.25, 0.15, r) * 0.6 * uAmt;
    // a survey grid drawn on the floor, one line per unit
    vec2 fw = fwidth(vW.xz); vec2 gq = smoothstep(fw*1.6, vec2(0.0), abs(fract(vW.xz - 0.5) - 0.5));
    float grid = max(gq.x, gq.y) * exp(-r*r/16.0) * 0.20 * uAmt;
    o = vec4((vec3(0.10,0.28,0.85)*pool + vec3(0.22,0.48,1.0)*grid)*(1.0 - shadow), shadow*0.75);
  }
}`;
