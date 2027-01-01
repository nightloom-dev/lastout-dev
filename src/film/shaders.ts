/**
 * GLSL for the landing. The pattern, the stripes and the night are the engine's
 * own; what is new is a camera that can walk around, and a searchlight.
 */
import { HEAD, PATTERN, STRIPES } from '../engine/shaders'

/** Ship space to the screen. The same arithmetic as see() in film/lens.ts. */
const CAMERA = /* glsl */ `
uniform vec2 uCanvas;   // css px
uniform vec3 uEye;
uniform vec2 uAim;      // forward, x and z
uniform float uFocal;   // css px per unit at a distance of one unit
uniform vec2 uCentre;   // css px: middle of the view, horizon
uniform float uFlip;    // 1 above water, -1 reflection
uniform float uLift;    // the hull rides the swell
uniform float uTime;
const float NEAR = 2.0;
const float FAR = 6000.0;
/** near: ship units towards us along the line of sight. It moves nothing on the screen and wins ties in depth. */
vec4 lookAt(vec3 p, float near) {
  p.y = (p.y + uLift) * uFlip;
  vec3 d = p - uEye;
  d *= 1.0 - near / max(length(d), near + 1.0);
  float depth = d.x * uAim.x + d.z * uAim.y;
  vec2 s = uCentre * depth + uFocal * vec2(-uAim.y * d.x + uAim.x * d.z, -d.y);
  if (uFlip < 0.0) {
    float down = s.y / max(depth, 1.0) - uCentre.y;
    s.x += depth * (1.0 + down * 0.035) * sin(down * 0.11 - uTime * 1.5);
  }
  return vec4(
    s.x / uCanvas.x * 2.0 - depth,
    depth - s.y / uCanvas.y * 2.0,
    depth * (FAR + NEAR) / (FAR - NEAR) - 2.0 * FAR * NEAR / (FAR - NEAR),
    depth
  );
}
vec4 lookAt(vec3 p) { return lookAt(p, 0.0); }
`

/**
 * Night runs out of the horn in rings: close together at the funnel, broad at the
 * edges of the screen, each of them thickening until they meet. Day comes back
 * the same way, out of a window. A searchlight is a round piece of daylight with
 * a hard edge.
 */
const NIGHT = /* glsl */ `
uniform float uNight;   // 0 day .. 1 night
uniform float uDpr;
uniform vec2 uBox;      // css px: the screen
uniform vec3 uSpot;     // css px: x, y, radius
uniform vec3 uWave;     // css px: where the change comes from. z: 1 it is night, -1 it is day
uniform float uRun;     // how many rings have left that place
const float RINGS = 9.0;
const float CORE = 46.0;
float lightAt(vec2 css) {
  return uSpot.z <= 0.0 ? 0.0 : clamp((uSpot.z - length(css - uSpot.xy)) * uDpr + 0.5, 0.0, 1.0);
}
float nightAt(vec2 css) {
  if (uNight <= 0.0) return 0.0;
  float n = 1.0;
  if (uNight < 1.0) {
    float reach = log(1.0 + length(max(uWave.xy, uBox - uWave.xy)) / CORE);
    float r = length(css - uWave.xy);
    float far = log(1.0 + r / CORE) / reach;
    float lead = clamp(uNight * 1.9 - 0.9 * (uWave.z > 0.0 ? far : 1.0 - far), 0.0, 1.0);
    n = boxStripe(far * RINGS - uRun, RINGS / (reach * (CORE + r) * uDpr), lead);
  }
  return n * (1.0 - lightAt(css));
}
vec2 cssAt() { return vec2(gl_FragCoord.x, uBox.y * uDpr - gl_FragCoord.y) / uDpr; }
`

/** The reflection is cut into bands that thin out towards us. */
const MIRROR = /* glsl */ `
uniform float uMirror;  // css px, 0 when this is not a reflection
uniform float uFoot;    // css px: where it starts
float mirrorAt(float y) {
  if (uMirror <= 0.0) return 1.0;
  float k = max((y - uFoot) / uMirror, 0.0);
  float t = log(1.0 + 6.0 * k) * 5.2 + 0.24;
  float w = 5.2 * 6.0 / (1.0 + 6.0 * k) / uMirror / uDpr;
  return boxStripe(t, w, clamp(0.86 - 0.9 * k, 0.0, 1.0));
}
`

export const QUAD_VS = `${HEAD}
layout(location = 0) in vec2 aCorner;
void main() { gl_Position = vec4(aCorner * 2.0 - 1.0, 0.0, 1.0); }
`

/** What lies behind the ship: night, the beam of the searchlight, the horizon. */
export const BACK_FS = `${HEAD}
uniform vec3 uNightColor;
uniform vec3 uBeamColor;
uniform vec3 uInk;
uniform vec3 uHullNight;
uniform vec2 uLampAt;     // css px: where the searchlight stands
uniform float uHorizon;   // css px
uniform float uLine;      // css px, thickness of the horizon
uniform vec3 uSun;        // css px: x, y, radius
uniform vec3 uSunColor;
uniform float uGround;    // 0: the page behind is dark already, draw only what stands on it
${STRIPES}
${NIGHT}
out vec4 outColor;
float beamAt(vec2 css) {
  if (uSpot.z <= 0.0) return 0.0;
  vec2 axis = uSpot.xy - uLampAt;
  float reach = max(length(axis), uSpot.z + 1.0);
  vec2 d = axis / reach;
  vec2 q = css - uLampAt;
  float along = dot(q, d);
  float off = abs(q.x * d.y - q.y * d.x);
  // Two straight edges from the lamp that just touch the disc.
  float s = uSpot.z / reach;
  float c = sqrt(max(1.0 - s * s, 0.0));
  float inside = (along * s - off * c) * uDpr;
  float upTo = along < reach * c * c ? 1.0 : 0.0;
  return clamp(inside + 0.5, 0.0, 1.0) * upTo * (1.0 - lightAt(css));
}
void main() {
  vec2 css = cssAt();
  float n = nightAt(css);
  vec3 dark = mix(uNightColor, uBeamColor, beamAt(css));
  // The sun has the edge of a searchlight, and sets behind the horizon.
  float sun = clamp((uSun.z - length(css - uSun.xy)) * uDpr + 0.5, 0.0, 1.0);
  sun *= clamp((uHorizon - css.y) * uDpr + 0.5, 0.0, 1.0);
  vec4 col = vec4(uSunColor, 1.0) * sun;
  col = mix(col, vec4(dark, 1.0) * uGround, n);
  float line = clamp((0.5 * uLine - abs(css.y - uHorizon)) * uDpr + 0.5, 0.0, 1.0);
  col = mix(col, vec4(mix(uInk, uHullNight, n), 1.0), line);
  outColor = col;
}
`

export const SOLID_VS = `${HEAD}
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aSkin;   // plan x, plan y, paint
${CAMERA}
out vec2 vP;
flat out int vPaint;
void main() {
  vP = aSkin.xy;
  vPaint = int(floor(aSkin.z + 0.5));
  gl_Position = lookAt(aPos);
}
`

export const SOLID_FS = `${HEAD}
uniform float uSweep;     // ship units: the paint has run this far from the stern
uniform float uBare;      // 1: home again, in black and white
uniform vec3 uHullNight;
in vec2 vP;
flat in int vPaint;
${STRIPES}
${NIGHT}
${MIRROR}
${PATTERN}
out vec4 outColor;
void main() {
  vec2 css = cssAt();
  float cut = mirrorAt(css.y);
  if (cut <= 0.0) discard;
  vec2 dx = dFdx(vP), dy = dFdy(vP);
  vec3 sum = vec3(0.0);
  for (int i = 0; i < 4; i++) {
    vec2 q = vP + dx * GRID[i].x + dy * GRID[i].y;
    Spot s = spotAt(q, dx * 0.5, dy * 0.5);
    float a = boxStripe(s.t, s.w, s.duty);
    if (s.swap) a = 1.0 - a;
    vec3 raw = mix(uPaint[1], uPaint[0], a);
    vec3 done = vPaint >= 0 ? uPaint[vPaint] : uBare > 0.5 ? raw : mix(uPaint[s.b], uPaint[s.a], a);
    sum += q.x + q.y * 0.8 < uSweep ? done : raw;
  }
  vec3 col = sum * 0.25;
  float lum = dot(col, vec3(0.3, 0.6, 0.1));
  col = mix(col, uHullNight * (0.86 + 0.5 * lum), nightAt(css));
  outColor = vec4(col, 1.0) * cut;
}
`

export const LINE_VS = `${HEAD}
layout(location = 0) in vec3 aFrom;
layout(location = 1) in vec3 aTo;
layout(location = 2) in vec3 aSide;   // end 0/1, side -1/1, width
${CAMERA}
void main() {
  vec4 a = lookAt(aFrom), b = lookAt(aTo);
  vec4 at = aSide.x < 0.5 ? a : b;
  vec2 pa = a.xy / a.w * uCanvas, pb = b.xy / b.w * uCanvas;
  vec2 d = normalize(pb - pa + 1e-5);
  float px = clamp(aSide.z * uFocal / max(at.w, 1.0), 0.8, aSide.z * 5.0);
  at.xy += vec2(-d.y, d.x) * aSide.y * px / uCanvas * at.w;
  if (a.w < 1.0 || b.w < 1.0) at = vec4(2.0, 2.0, 0.0, 1.0);
  gl_Position = at;
}
`

export const LINE_FS = `${HEAD}
uniform vec3 uInk;
uniform vec3 uHullNight;
${STRIPES}
${NIGHT}
out vec4 outColor;
void main() { outColor = vec4(mix(uInk, uHullNight, nightAt(cssAt())), 1.0); }
`

export const PANE_VS = `${HEAD}
layout(location = 0) in vec2 aCorner;
layout(location = 1) in vec3 iAt;
layout(location = 2) in vec4 iShape;  // along x, along z, half w, half h
layout(location = 3) in vec4 iState;  // round, tone, lit, size
${CAMERA}
uniform float uDpr;
uniform float uSweep;                 // no windows where the paint has not been yet
out vec2 vPx;
flat out vec2 vHalf;
flat out vec4 vState;
vec2 px(vec4 clip) { return clip.xy / clip.w * uCanvas * 0.5; }
void main() {
  vec3 u = vec3(iShape.x, 0.0, iShape.y) * iShape.z * iState.w;
  vec3 v = vec3(0.0, iShape.w * iState.w, 0.0);
  vec4 at = lookAt(iAt);
  vec2 mid = px(at);
  vec2 half_ = vec2(length(px(lookAt(iAt + u)) - mid), length(px(lookAt(iAt + v)) - mid));
  vec2 shown = max(half_, vec2(0.8));
  vPx = (aCorner * 2.0 - 1.0) * (shown + 3.0);
  vHalf = shown;
  vState = iState;
  vec2 k = vPx / max(half_, vec2(0.05));
  vec4 clip = lookAt(iAt + u * k.x + v * k.y, 1.2);
  if (at.w < 4.0 || iAt.x + iAt.y * 0.8 > uSweep) clip = vec4(2.0, 2.0, 0.0, 1.0);
  gl_Position = clip;
}
`

export const PANE_FS = `${HEAD}
uniform vec3 uLamp[4];     // lamp, captain, you, a lamp on the water
uniform vec3 uInk;
uniform vec3 uGlass;       // an empty window at night
in vec2 vPx;
flat in vec2 vHalf;
flat in vec4 vState;
${STRIPES}
${NIGHT}
${MIRROR}
out vec4 outColor;
float shape(vec2 half_) {
  if (vState.x > 0.5) {
    // A porthole seen at an angle is an ellipse.
    vec2 q = vPx / half_;
    float r = length(q);
    return clamp((1.0 - r) * r / max(length(q / half_), 1e-4) * uDpr + 0.5, 0.0, 1.0);
  }
  vec2 d = clamp((half_ - abs(vPx)) * uDpr + 0.5, 0.0, 1.0);
  return d.x * d.y;
}
void main() {
  vec2 css = cssAt();
  float n = nightAt(css);
  float pane = shape(vHalf);
  float frame = shape(vHalf + clamp(min(vHalf.x, vHalf.y) * 0.34, 0.6, 2.4));
  vec3 lamp = uLamp[int(vState.y + 0.5)];
  // By day a window is a dark hole with a hard frame; a taken place is filled.
  vec4 day = vec4(uInk, 1.0) * frame;
  day = mix(day, vec4(lamp, 1.0), pane * vState.z);
  vec4 night = vec4(mix(uGlass, lamp, vState.z), 1.0) * pane;
  outColor = mix(day, night, n) * mirrorAt(css.y);
}
`

/**
 * Stripes over the whole screen: the curtain the page opens with, and the sheet
 * the card is cut from. The plan is folded at its ends, so it never runs out.
 */
export const SHEET_FS = `${HEAD}
uniform vec2 uBox;        // css px
uniform float uDpr;
uniform vec3 uMap;        // ship units at the left edge, at the bottom edge, and per css px
uniform float uOpen;      // 0 stripes cover everything, 1 thinned to nothing
uniform vec2 uFrom;       // css px: where the thinning starts
uniform vec4 uKeep;       // css px: x0, y0, x1, y1. Nothing thins inside
uniform float uPainted;   // 0 black and white, 1 in colour
${STRIPES}
${PATTERN}
out vec4 outColor;
void main() {
  vec2 css = vec2(gl_FragCoord.x, uBox.y * uDpr - gl_FragCoord.y) / uDpr;
  vec2 p = vec2(uMap.x + css.x * uMap.z, uMap.y + (uBox.y - css.y) * uMap.z);
  p.x = 1000.0 - abs(mod(p.x, 2000.0) - 1000.0);
  p.y = 420.0 - abs(mod(p.y + 30.0, 900.0) - 450.0);
  vec2 dx = vec2(uMap.z / uDpr, 0.0), dy = vec2(0.0, uMap.z / uDpr);
  bool kept = css.x > uKeep.x && css.y > uKeep.y && css.x < uKeep.z && css.y < uKeep.w;
  float far = length(css - uFrom) / length(uBox);
  float keep = kept ? 1.0 : 1.0 - clamp(uOpen * 1.6 - 0.6 * far, 0.0, 1.0);
  vec4 sum = vec4(0.0);
  for (int i = 0; i < 4; i++) {
    vec2 q = p + dx * GRID[i].x + dy * GRID[i].y;
    Spot s = spotAt(q, dx * 0.5, dy * 0.5);
    float a = boxStripe(s.t, s.w, s.duty * keep);
    float b = s.duty >= 1.0 ? 0.0 : boxStripe(s.t - s.duty, s.w, (1.0 - s.duty) * keep);
    vec3 ca = mix(uPaint[0], uPaint[s.a], uPainted);
    vec3 cb = mix(uPaint[1], uPaint[s.b], uPainted);
    if (s.swap) { vec3 c = ca; ca = cb; cb = c; }
    sum += vec4(ca * a + cb * b, min(a + b, 1.0));
  }
  outColor = sum * 0.25;
}
`

/** The name on the bow: a flat plate, because words never sit on the pattern. */
export const PLATE_VS = `${HEAD}
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec2 aUv;
${CAMERA}
out vec2 vUv;
out float vRun;
void main() {
  vUv = aUv;
  vRun = aPos.x + aPos.y * 0.8;
  gl_Position = lookAt(aPos, 1.2);
}
`

export const PLATE_FS = `${HEAD}
uniform sampler2D uText;   // red: letters, alpha: plate
uniform vec3 uInk;
uniform vec3 uWhite;
uniform float uSweep;
in vec2 vUv;
in float vRun;
${STRIPES}
${NIGHT}
out vec4 outColor;
void main() {
  if (vRun > uSweep) discard;
  vec4 tex = texture(uText, vUv);
  outColor = vec4(mix(uWhite, uInk, tex.r), 1.0) * tex.a * (1.0 - nightAt(cssAt()));
}
`
