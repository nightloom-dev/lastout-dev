/**
 * GLSL for the Dazzle renderer.
 *
 * One idea runs through all of it: things appear and disappear by the thickness
 * of a stripe. boxStripe() is the exact area average of a stripe under a pixel,
 * so thinning to nothing never shimmers and never aliases.
 */
import { MAX_BANDS, MAX_CUTS, MAX_ZONES } from './pattern'

export const HEAD = /* glsl */ `#version 300 es
precision highp float;
precision highp int;
`

/** Ship space to clip space. Shared by every program that draws on the ship. */
const PROJECT = /* glsl */ `
uniform vec2 uCanvas;    // css px
uniform vec2 uBow;       // css px: stem foot at the waterline
uniform vec2 uScale;     // css px per unit at the bow
uniform float uTurn;     // perspective per unit: 0 = flat elevation
uniform float uDir;      // 1 bow to the right, -1 bow to the left
uniform float uSway;     // parallax px per depth
uniform float uTrim;     // radians
uniform float uFlip;     // 1 above water, -1 reflection
uniform float uShift;    // px, slice displacement

float depthAt(float x) { return max(1.0 + uTurn * (1000.0 - x), 0.05); }

vec2 toScreen(vec2 p, float depth) {
  float w = depthAt(p.x);
  vec2 s = vec2(-uScale.x * (1000.0 - p.x) / w, -uScale.y * p.y / w);
  s.x += uSway * depth;
  float c = cos(uTrim), n = sin(uTrim);
  s = vec2(c * s.x - n * s.y, n * s.x + c * s.y);
  s.x = s.x * uDir + uShift;
  s.y *= uFlip;
  return uBow + s;
}

vec4 toClip(vec2 screen, float w) {
  vec2 c = screen / uCanvas * 2.0 - 1.0;
  return vec4(vec2(c.x, -c.y) * w, 0.0, w);
}
`

export const STRIPES = /* glsl */ `
float boxStripe(float t, float w, float duty) {
  w = max(w, 1e-4);
  float a = t - 0.5 * w, b = t + 0.5 * w;
  float fa = floor(a) * duty + min(fract(a), duty);
  float fb = floor(b) * duty + min(fract(b), duty);
  return clamp((fb - fa) / w, 0.0, 1.0);
}
`

/** Night falls as shutters: slanted bands that thicken until they meet. */
const NIGHT = /* glsl */ `
uniform float uNight;    // 0 day .. 1 night
uniform float uDpr;
uniform vec2 uNightBox;  // css px, size of the area the shutters are measured in
float nightAt(vec2 css) {
  if (uNight <= 0.0) return 0.0;
  if (uNight >= 1.0) return 1.0;
  float along = css.x * 0.906 - css.y * 0.423;
  float period = max(uNightBox.x, 900.0) / 6.0;
  float t = along / period;
  float lead = clamp(uNight * 1.7 - 0.7 * css.x / uNightBox.x, 0.0, 1.0);
  return boxStripe(t, 1.0 / (period * uDpr), lead);
}
`

export const PATTERN = /* glsl */ `
uniform int uCutCount;
uniform int uBandCount;
uniform vec4 uCut[${MAX_CUTS}];    // at, slope, bend, wobble
uniform vec4 uZoneA[${MAX_ZONES}]; // field, angle, period, duty
uniform vec4 uZoneB[${MAX_ZONES}]; // paint a, paint b, drift, taper
uniform vec4 uZoneC[${MAX_ZONES}]; // ox, oy, e1, e2
uniform vec4 uBandA[${MAX_BANDS}]; // x, y, angle, half
uniform vec4 uBandB[${MAX_BANDS}]; // bend, shift, -, -
uniform vec3 uPaint[8];
uniform float uPhase;    // whole numbers land on the painted scheme
uniform float uFree;     // 1 open sea, 0 locked

struct Spot {
  float t;     // stripe pairs along
  float w;     // footprint of a pixel in t
  float duty;  // share of paint a
  int a;
  int b;
  bool swap;
};

Spot spotAt(vec2 p, vec2 dx, vec2 dy) {
  int zone = 0;
  float y = p.y - 90.0;
  for (int i = 0; i < uCutCount; i++) {
    vec4 c = uCut[i];
    float sway = 58.0 * uFree * (sin(6.28318 * uPhase + c.w) - sin(c.w));
    if (p.x > c.x + c.y * y + c.z * y * y + sway) zone++;
  }
  vec4 A = uZoneA[zone], B = uZoneB[zone], C = uZoneC[zone];
  vec2 d = p - C.xy;
  vec2 n = vec2(cos(A.y), sin(A.y));
  vec2 g;
  float t;
  int field = int(A.x + 0.5);
  if (field == 1) {
    float s = d.y < 0.0 ? -1.0 : 1.0;
    t = dot(vec2(d.x, abs(d.y)), n) / A.z;
    g = vec2(n.x, n.y * s) / A.z;
  } else if (field == 2) {
    float r = max(length(d), 1.0);
    t = r / A.z;
    g = d / r / A.z;
  } else if (field == 3) {
    float r2 = max(dot(d, d), 4.0);
    t = atan(d.y, d.x) / A.z;
    g = vec2(-d.y, d.x) / r2 / A.z;
  } else if (field == 4) {
    t = d.x / A.z + floor(d.y / C.z) * C.w;
    g = vec2(1.0 / A.z, 0.0);
  } else if (field == 5) {
    t = (d.y + C.z * sin(d.x / C.w)) / A.z;
    g = vec2(C.z / C.w * cos(d.x / C.w), 1.0) / A.z;
  } else {
    t = dot(d, n) / A.z;
    g = n / A.z;
  }
  Spot s;
  s.swap = false;
  for (int i = 0; i < uBandCount; i++) {
    vec4 a = uBandA[i];
    vec2 q = p - a.xy;
    vec2 m = vec2(cos(a.z), sin(a.z));
    float along = dot(q, vec2(-m.y, m.x));
    float off = dot(q, m) + uBandB[i].x * along * along;
    if (abs(off) < a.w) {
      t += uBandB[i].y;
      s.swap = !s.swap;
    }
  }
  s.t = t + B.z * uPhase;
  s.w = abs(dot(dx, g)) + abs(dot(dy, g));
  s.duty = clamp(A.w + B.w * (p.x - C.x), 0.12, A.w >= 1.0 ? 1.0 : 0.88);
  s.a = int(B.x + 0.5);
  s.b = int(B.y + 0.5);
  return s;
}

const vec2 GRID[4] = vec2[4](vec2(-0.375, -0.125), vec2(0.125, -0.375), vec2(0.375, 0.125), vec2(-0.125, 0.375));
`

const QUAD_VS = `${HEAD}
layout(location = 0) in vec2 aCorner;
void main() { gl_Position = vec4(aCorner * 2.0 - 1.0, 0.0, 1.0); }
`

/** A flat sheet of pattern: the open sea, list strips, virtual cards. */
export const FIELD_VS = QUAD_VS
export const FIELD_FS = `${HEAD}
uniform vec2 uCanvas;
uniform vec2 uBow;
uniform vec2 uScale;
uniform float uDir;
uniform float uOpen;      // 0 stripes cover everything, 1 thinned to nothing
uniform float uOpenFrom;  // css px: where the thinning starts
uniform float uSweep;     // ship units: the paint has run this far
uniform vec3 uHullNight;
${STRIPES}
${NIGHT}
${PATTERN}
out vec4 outColor;
void main() {
  vec2 css = vec2(gl_FragCoord.x, uCanvas.y * uDpr - gl_FragCoord.y) / uDpr;
  vec2 p = vec2(1000.0 - uDir * (uBow.x - css.x) / uScale.x, (uBow.y - css.y) / uScale.y);
  vec2 dx = vec2(uDir / uScale.x / uDpr, 0.0);
  vec2 dy = vec2(0.0, -1.0 / uScale.y / uDpr);
  float reach = clamp(uOpen * 1.6 - 0.6 * abs(css.x - uOpenFrom) / max(uCanvas.x, 1.0), 0.0, 1.0);
  float keep = 1.0 - reach;
  vec4 sum = vec4(0.0);
  for (int i = 0; i < 4; i++) {
    vec2 q = p + dx * GRID[i].x + dy * GRID[i].y;
    Spot s = spotAt(q, dx * 0.5, dy * 0.5);
    float painted = q.x + q.y * 0.8 < uSweep ? 1.0 : 0.0;
    float a = boxStripe(s.t, s.w, s.duty * keep);
    float b = s.duty >= 1.0 ? 0.0 : boxStripe(s.t - s.duty, s.w, (1.0 - s.duty) * keep);
    vec3 ca = mix(uPaint[0], uPaint[s.a], painted);
    vec3 cb = mix(uPaint[1], uPaint[s.b], painted);
    if (s.swap) { vec3 c = ca; ca = cb; cb = c; }
    sum += vec4(ca * a + cb * b, min(a + b, 1.0));
  }
  sum *= 0.25;
  float lum = dot(sum.rgb, vec3(0.3, 0.6, 0.1));
  sum.rgb = mix(sum.rgb, uHullNight * (0.86 + 0.9 * lum) * sum.a, nightAt(css));
  outColor = sum;
}
`

export const NIGHT_FS = `${HEAD}
uniform vec2 uCanvas;
uniform vec3 uNightColor;
${STRIPES}
${NIGHT}
out vec4 outColor;
void main() {
  vec2 css = vec2(gl_FragCoord.x, uCanvas.y * uDpr - gl_FragCoord.y) / uDpr;
  float n = nightAt(css);
  outColor = vec4(uNightColor * n, n);
}
`

export const MESH_VS = `${HEAD}
layout(location = 0) in vec4 aPart; // x, y, depth, paint
${PROJECT}
out vec2 vP;
flat out int vPaint;
void main() {
  vP = aPart.xy;
  vPaint = int(floor(aPart.w + 0.5));
  gl_Position = toClip(toScreen(aPart.xy, aPart.z), depthAt(aPart.x));
}
`

export const MESH_FS = `${HEAD}
uniform vec2 uCanvas;
uniform float uSweep;       // ship units: the paint has run this far from the stern
uniform float uBare;        // 1: home again, in black and white
uniform vec3 uHullNight;
uniform vec2 uSlice;        // css px from, to
uniform float uRipple;
in vec2 vP;
flat in int vPaint;
${STRIPES}
${NIGHT}
${PATTERN}
out vec4 outColor;
void main() {
  vec2 css = vec2(gl_FragCoord.x, uCanvas.y * uDpr - gl_FragCoord.y) / uDpr;
  float cut = clamp((css.y - uSlice.x) * uDpr + 0.5, 0.0, 1.0) * clamp((uSlice.y - css.y) * uDpr + 0.5, 0.0, 1.0);
  if (cut <= 0.0) discard;
  vec2 dx = dFdx(vP), dy = dFdy(vP);
  vec3 sum = vec3(0.0);
  for (int i = 0; i < 4; i++) {
    vec2 q = vP + dx * GRID[i].x + dy * GRID[i].y;
    q.x += uRipple;
    Spot s = spotAt(q, dx * 0.5, dy * 0.5);
    float a = boxStripe(s.t, s.w, s.duty);
    if (s.swap) a = 1.0 - a;
    vec3 raw = mix(uPaint[1], uPaint[0], a);
    vec3 done = vPaint >= 0 ? uPaint[vPaint] : uBare > 0.5 ? raw : mix(uPaint[s.b], uPaint[s.a], a);
    sum += q.x + q.y * 0.8 < uSweep ? done : raw;
  }
  vec3 col = sum * 0.25;
  float lum = dot(col, vec3(0.3, 0.6, 0.1));
  float n = nightAt(css);
  col = mix(col, uHullNight * (0.86 + 0.5 * lum), n);
  outColor = vec4(col, 1.0) * cut;
}
`

export const ROPE_VS = `${HEAD}
layout(location = 0) in vec4 aEnds;   // ax, ay, bx, by
layout(location = 1) in vec4 aSide;   // end 0/1, side -1/1, width px, depth
${PROJECT}
out float vRun;
void main() {
  vRun = mix(aEnds.x + aEnds.y * 0.8, aEnds.z + aEnds.w * 0.8, aSide.x);
  vec2 a = toScreen(aEnds.xy, aSide.w), b = toScreen(aEnds.zw, aSide.w);
  vec2 dir = normalize(b - a + 1e-5);
  float w = depthAt(mix(aEnds.x, aEnds.z, aSide.x));
  float px = max(aSide.z / (w * 0.6 + 0.4) * clamp(uScale.y, 0.25, 1.6), 0.55);
  vec2 at = mix(a, b, aSide.x) + vec2(-dir.y, dir.x) * aSide.y * px * 0.5;
  gl_Position = toClip(at, 1.0);
}
`

export const ROPE_FS = `${HEAD}
uniform vec2 uCanvas;
uniform vec3 uRope;
uniform vec3 uHullNight;
uniform float uSweep;
in float vRun;
${STRIPES}
${NIGHT}
out vec4 outColor;
void main() {
  vec2 css = vec2(gl_FragCoord.x, uCanvas.y * uDpr - gl_FragCoord.y) / uDpr;
  if (vRun > uSweep) discard;
  float n = nightAt(css);
  outColor = vec4(mix(uRope, uHullNight, n), 1.0);
}
`

export const LIGHT_VS = `${HEAD}
layout(location = 0) in vec2 aCorner;
layout(location = 1) in vec4 iPlace;  // x, y, depth, round
layout(location = 2) in vec4 iSize;   // half w, half h, grow, tone
layout(location = 3) in vec4 iState;  // lit, alpha, dx px, dy px
${PROJECT}
uniform float uDpr;
uniform float uSweep;
out vec2 vLocal;
flat out vec2 vHalf;
flat out vec4 vState;                 // round, tone, lit, alpha
void main() {
  float w = depthAt(iPlace.x);
  vec2 at = toScreen(iPlace.xy, iPlace.z) + iState.zw;
  vec2 unit = vec2(min(uScale.x / (w * w), 1.7 * uScale.y / w), uScale.y / w);
  if (iPlace.w > 0.5) unit = vec2(unit.y);
  vec2 half_ = max(iSize.xy * unit, vec2(0.75 / min(uDpr, 2.0) + 0.35)) * iSize.z;
  vLocal = (aCorner * 2.0 - 1.0) * (half_ + 2.0);
  vHalf = half_;
  vState = vec4(iPlace.w, iSize.w, iState.x, iState.y);
  gl_Position = toClip(at + vLocal, 1.0);
  bool boat = abs(iState.z) + abs(iState.w) > 0.01;
  if ((uFlip < 0.0 && boat) || (!boat && iPlace.x + iPlace.y * 0.8 > uSweep)) gl_Position = vec4(2.0, 2.0, 0.0, 1.0);
}
`

export const LIGHT_FS = `${HEAD}
uniform vec2 uCanvas;
uniform vec3 uLamp[4];     // lamp, captain, you, lamp dim
uniform vec3 uPaint[8];
uniform vec3 uHullNight;
uniform vec3 uGlass;       // unlit window at night
uniform vec2 uSlice;
in vec2 vLocal;
flat in vec2 vHalf;
flat in vec4 vState;
${STRIPES}
${NIGHT}
out vec4 outColor;
float shape(vec2 half_) {
  if (vState.x > 0.5) return clamp((half_.x - length(vLocal)) * uDpr + 0.5, 0.0, 1.0);
  vec2 d = clamp((half_ - abs(vLocal)) * uDpr + 0.5, 0.0, 1.0);
  return d.x * d.y;
}
void main() {
  vec2 css = vec2(gl_FragCoord.x, uCanvas.y * uDpr - gl_FragCoord.y) / uDpr;
  float cut = clamp((css.y - uSlice.x) * uDpr + 0.5, 0.0, 1.0) * clamp((uSlice.y - css.y) * uDpr + 0.5, 0.0, 1.0);
  float n = nightAt(css);
  float pane = shape(vHalf);
  float frame = shape(vHalf + clamp(vHalf.y * 0.36, 0.6, 1.6));
  vec3 lamp = uLamp[int(vState.y + 0.5)];
  float lit = vState.z;
  // By day a window is a dark hole with a hard frame; a taken place is filled.
  vec4 day = vec4(uPaint[0], 1.0) * frame;
  day = mix(day, vec4(lamp, 1.0), pane * lit);
  vec4 night = vec4(mix(uGlass, lamp, lit), 1.0) * pane;
  outColor = mix(day, night, n) * vState.w * cut;
}
`

/** Pennant number painted on the bow. */
export const MARK_VS = `${HEAD}
layout(location = 0) in vec2 aCorner;
uniform vec4 uMark;        // x0, y0, x1, y1 in ship space
${PROJECT}
out vec2 vUv;
out vec2 vP;
void main() {
  vec2 p = mix(uMark.xy, uMark.zw, aCorner);
  vP = p;
  vUv = vec2(uDir > 0.0 ? aCorner.x : 1.0 - aCorner.x, 1.0 - aCorner.y);
  gl_Position = toClip(toScreen(p, 0.0), depthAt(p.x));
}
`

export const MARK_FS = `${HEAD}
uniform vec2 uCanvas;
uniform sampler2D uText;
uniform vec3 uMarkFill;
uniform vec3 uMarkEdge;
uniform float uSweep;
uniform vec2 uSlice;
in vec2 vUv;
in vec2 vP;
${STRIPES}
${NIGHT}
out vec4 outColor;
void main() {
  vec2 css = vec2(gl_FragCoord.x, uCanvas.y * uDpr - gl_FragCoord.y) / uDpr;
  float cut = clamp((css.y - uSlice.x) * uDpr + 0.5, 0.0, 1.0) * clamp((uSlice.y - css.y) * uDpr + 0.5, 0.0, 1.0);
  vec4 tex = texture(uText, vUv); // r = fill, a = fill + edge
  if (vP.x + vP.y * 0.8 > uSweep) discard;
  float n = nightAt(css);
  vec4 col = vec4(mix(uMarkEdge, uMarkFill, tex.r), 1.0) * tex.a;
  outColor = col * (1.0 - n) * cut;
}
`
