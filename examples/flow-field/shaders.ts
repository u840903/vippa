// WGSL shaders for the demo. Particle state lives in storage buffers, one vec4 per particle:
// x and y (0..1 across the screen), seconds of life left, and 1 if it was just respawned (so no
// trail segment is drawn from its old position). Two buffers swap every frame: the step reads
// one and writes the other, and drawing reads both, for each particle's last step.

/** The step's settings. Laid out to match `UPDATE_SIZE` and the writes in main.ts. */
const STEP = /* wgsl */ `
struct Step {
  phase: vec4f,
  vortex: array<vec4f, 5>, // x, y, spin; the vortex shape's centers
  wind: vec2f,             // the pattern's drift: direction times strength, in screen heights per second
  time: f32,
  dt: f32,
  speed: f32,
  detail: f32,
  twist: f32,
  morph: f32,
  aspect: f32,
  shape: u32,              // 0 flow, 1 orbit, 2 vortex, 3 smoke
  reset: u32,              // 0 none, 1 respawn everywhere, 2 burst from the center
  count: u32,
}`;
/** Bytes in `Step`. */
export const UPDATE_SIZE = 144;

/** Particles are numbered across rows of this many, for their random seeds. */
export const SIDE = 512;

/** Moves every particle one step along the field, or respawns it. */
export const UPDATE = /* wgsl */ `${STEP}
@group(0) @binding(0) var<uniform> u: Step;
@group(0) @binding(1) var<storage, read> src: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> dst: array<vec4f>;

fn hash(p: vec2f) -> f32 {
  var p3 = fract(p.xyx * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

// Smooth value noise and three octaves of it, for the smoke shape.
fn vnoise(x: vec2f) -> f32 {
  let i = floor(x);
  let f = fract(x);
  let w = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2f(1, 0)), w.x), mix(hash(i + vec2f(0, 1)), hash(i + 1.0), w.x), w.y);
}
fn fbm(x: vec2f) -> f32 {
  return vnoise(x) * 0.55 + vnoise(x * 2.03 + 17.0) * 0.3 + vnoise(x * 4.01 + 41.0) * 0.15;
}

fn angle(q: vec2f) -> f32 {
  let s = u.detail;
  let t = u.time;
  // Wind slides the waves and the smoke across the screen. Orbit's center and the vortex
  // points stay put; only the waves on top of them drift.
  let w = q - vec2f(u.wind.x / u.aspect, u.wind.y) * t;
  let wave = sin(w.x * s * 3.0 + u.phase.x + t * u.morph)
           + sin(w.y * s * 2.3 + u.phase.y - t * u.morph * 0.7)
           + sin((w.x + w.y) * s * 1.7 + u.phase.z) * 0.6
           + cos((w.x - w.y) * s * 2.9 + u.phase.w + t * u.morph * 0.4) * 0.4;
  if (u.shape == 0u) { return wave * u.twist; }
  if (u.shape == 1u) { return atan2(q.y - 0.5, (q.x - 0.5) * u.aspect) + 1.5707963 + wave * u.twist * 0.35; }
  if (u.shape == 3u) {
    // Curl noise: the field turns around the noise's contours, with no sources or sinks.
    // Morph churns it in place, by summing two layers that slide in opposite directions, so
    // their motion cancels out.
    let n = vec2f(w.x * u.aspect, w.y) * s * 2.0 + u.phase.xy * 3.0;
    let m = vec2f(t * u.morph * 0.15);
    let e = 0.01;
    let a = n + m;
    let b = n - m + 37.0;
    let c = vec2f(
      fbm(a + vec2f(0, e)) - fbm(a - vec2f(0, e)) + fbm(b + vec2f(0, e)) - fbm(b - vec2f(0, e)),
      fbm(a - vec2f(e, 0)) - fbm(a + vec2f(e, 0)) + fbm(b - vec2f(e, 0)) - fbm(b + vec2f(e, 0)));
    return atan2(c.y, c.x) + wave * u.twist * 0.1;
  }
  var v = vec2f(0.0);
  for (var i = 0; i < 5; i++) {
    let d = vec2f((q.x - u.vortex[i].x) * u.aspect, q.y - u.vortex[i].y);
    v += vec2f(-d.y, d.x) * u.vortex[i].z / (dot(d, d) + 0.01);
  }
  return atan2(v.y, v.x) + wave * u.twist * 0.25;
}

@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  if (i >= u.count) { return; }
  let id = vec2f(f32(i % ${SIDE}u), f32(i / ${SIDE}u));
  var p = src[i];
  let seed = id + fract(u.time * 0.618) * 997.0;
  let r1 = hash(seed);
  let r2 = hash(seed + 17.0);
  let r3 = hash(seed + 41.0);
  let life = 0.6 + r3 * 3.4;
  if (u.reset == 2u) {
    let a = r1 * 6.2831853;
    let d = sqrt(r2) * 0.06;
    dst[i] = vec4f(0.5 + cos(a) * d / u.aspect, 0.5 + sin(a) * d, life, 1.0);
    return;
  }
  if (u.reset == 1u) { dst[i] = vec4f(r1, r2, life, 1.0); return; }
  let a = angle(p.xy);
  p = vec4f(p.xy + vec2f(cos(a) / u.aspect, sin(a)) * u.speed * 0.1 * u.dt, p.z - u.dt, p.w);
  if (u.shape == 2u) {
    var near = 1.0;
    for (var k = 0; k < 5; k++) {
      near = min(near, length(vec2f((p.x - u.vortex[k].x) * u.aspect, p.y - u.vortex[k].y)));
    }
    p.z -= u.dt * 12.0 * max(0.0, 1.0 - near / 0.1);
  }
  if (p.z < 0.0 || any(p.xy < vec2f(0.0)) || any(p.xy > vec2f(1.0))) {
    dst[i] = vec4f(r1, r2, life, 1.0);
  } else {
    dst[i] = vec4f(p.xyz, 0.0);
  }
}`;

/** Bytes in the drawing's settings. */
export const DRAW_SIZE = 32;

/** Six vertices per particle: a quad along its last step (a line), or around it (a dot). */
export const PARTICLES = /* wgsl */ `
struct Draw {
  res: vec2f,
  width: f32,
  offset: f32,
  gain: f32,
  dots: u32,
}
@group(0) @binding(0) var<uniform> u: Draw;
@group(0) @binding(1) var<storage, read> prev: array<vec4f>;
@group(0) @binding(2) var<storage, read> cur: array<vec4f>;
@group(0) @binding(3) var palette: texture_2d<f32>;
@group(0) @binding(4) var along: sampler;

struct Out {
  @builtin(position) pos: vec4f,
  @location(0) color: vec4f,
  @location(1) local: vec2f,
}

@vertex
fn vs(@builtin(vertex_index) v: u32) -> Out {
  let i = v / 6u;
  let c = cur[i];
  let b = c.xy * u.res;
  let a = select(prev[i].xy * u.res, b, c.w > 0.5);
  let quad = array(vec2f(0, -1), vec2f(1, -1), vec2f(1, 1), vec2f(0, -1), vec2f(1, 1), vec2f(0, 1));
  let q = quad[v % 6u];
  var o: Out;
  var pos: vec2f;
  if (u.dots == 1u) {
    o.local = vec2f(q.x * 2.0 - 1.0, q.y);
    pos = b + o.local * u.width;
  } else {
    let d = b - a;
    let len = length(d);
    let dir = select(vec2f(1.0, 0.0), d / len, len > 1e-4);
    let n = vec2f(-dir.y, dir.x);
    pos = mix(a - dir * u.width * 0.5, b + dir * u.width * 0.5, q.x) + n * q.y * u.width * 0.5;
    o.local = vec2f(0.0, q.y);
  }
  // Fade out over the last half second of life; color comes from position plus the cycle.
  let alpha = smoothstep(0.0, 0.5, c.z) * u.gain;
  let t = fract((c.x + c.y) * 0.5 + u.offset);
  o.color = vec4f(textureSampleLevel(palette, along, vec2f(t, 0.5), 0.0).rgb, alpha);
  o.pos = vec4f(pos.x / u.res.x * 2.0 - 1.0, 1.0 - pos.y / u.res.y * 2.0, 0.0, 1.0);
  return o;
}

@fragment
fn fs(f: Out) -> @location(0) vec4f {
  let r = length(f.local);
  if (r > 1.0) { discard; }
  let a = f.color.a * (1.0 - smoothstep(0.5, 1.0, r));
  return vec4f(f.color.rgb * a, a);
}`;

/** Pulls the whole picture toward the background color, which is what makes trails. */
export const FADE = /* wgsl */ `
@group(0) @binding(0) var<uniform> color: vec4f;

/** A triangle that covers the whole viewport, from the vertex index alone. */
@vertex
fn vs(@builtin(vertex_index) v: u32) -> @builtin(position) vec4f {
  let p = vec2f(f32((v << 1u) & 2u), f32(v & 2u));
  return vec4f(p * 2.0 - 1.0, 0.0, 1.0);
}

@fragment
fn fs() -> @location(0) vec4f {
  return vec4f(color.rgb * color.a, color.a);
}`;

/** Copies the picture to the canvas, texel for texel. */
export const SHOW = /* wgsl */ `
@group(0) @binding(0) var picture: texture_2d<f32>;

@vertex
fn vs(@builtin(vertex_index) v: u32) -> @builtin(position) vec4f {
  let p = vec2f(f32((v << 1u) & 2u), f32(v & 2u));
  return vec4f(p * 2.0 - 1.0, 0.0, 1.0);
}

@fragment
fn fs(@builtin(position) at: vec4f) -> @location(0) vec4f {
  return textureLoad(picture, vec2i(at.xy), 0);
}`;
