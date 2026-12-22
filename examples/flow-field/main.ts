// A full-screen flow field on the GPU: particles ride a moving vector field and leave
// colored trails.
// The panel drives every part of it, and uses every kind of control vippa has.

import { oklch as toOklch } from 'culori';
import {
  AudioLines,
  Captions,
  Gauge,
  Palette,
  Route,
  Settings,
  SlidersHorizontal,
  Sparkles,
  Spline,
  Wind,
  Zap,
} from 'lucide';
import { fileSource, sound } from '../../src/audio.ts';
import { color, oklch } from '../../src/color.ts';
import { icon } from '../../src/icon.ts';
import {
  actions,
  button,
  checkbox,
  divider,
  folder,
  fps,
  number,
  panel,
  persist,
  preset,
  readout,
  search,
  select,
  text,
} from '../../src/index.ts';
import { type Journey, live, type Scene } from '../../src/live.ts';
import { DRAW_SIZE, FADE, PARTICLES, SHOW, SIDE, UPDATE, UPDATE_SIZE } from './shaders.ts';
import { SOUNDS } from './sounds.ts';

/** Field shapes, by the number the update shader expects. */
const SHAPES = { flow: 0, orbit: 1, vortex: 2, smoke: 3 };
type Shape = keyof typeof SHAPES;
const SHAPE_NAMES = Object.keys(SHAPES) as Shape[];
type Blend = 'glow' | 'screen' | 'paint' | 'subtract';

const PALETTES = {
  Rainbow: ['#ff2d55', '#ff9500', '#ffd60a', '#30d158', '#0af', '#5e5ce6', '#bf5af2', '#ff2d55'],
  Sunset: ['#ff006e', '#fb5607', '#ffbe0b', '#ff006e'],
  Lagoon: ['#00f5d4', '#00bbf9', '#9b5de5', '#00f5d4'],
  Neon: ['#f0f', '#0ff', '#ff0', '#f0f'],
  Grayscale: ['#3a3a3a', '#a8a8a8', '#ffffff', '#3a3a3a'],
} as const;
const PALETTE_NAMES = Object.keys(PALETTES) as (keyof typeof PALETTES)[];
/** The background each palette brings, in linear sRGB; Custom keeps the current one. */
const BACKGROUNDS: Record<keyof typeof PALETTES, { r: number; g: number; b: number }> = {
  Rainbow: { r: 0.003, g: 0.003, b: 0.005 },
  Sunset: { r: 0.008, g: 0.002, b: 0.003 },
  Lagoon: { r: 0, g: 0.008, b: 0.03 },
  Neon: { r: 0, g: 0, b: 0 },
  Grayscale: { r: 0.006, g: 0.006, b: 0.006 },
};
/** `#0af` → `#00aaff`. */
const long = (hex: string): string =>
  hex.length === 4 ? `#${[...hex.slice(1)].map((c) => c + c).join('')}` : hex;
type PaletteName = keyof typeof PALETTES;
/**
 * A palette's first, middle and last colors, each in its control's own notation (an
 * `oklch()` string, a 0xRRGGBB number and a hex string), as the from, via and to values.
 */
const stopsOf = (name: PaletteName): { from: string; via: number; to: string } => {
  const stops = PALETTES[name].slice(0, -1).map(long);
  const [first = '#000000', mid = '#000000', last = '#000000'] = [
    stops[0],
    stops[Math.floor(stops.length / 2)],
    stops.at(-1),
  ];
  const o = toOklch(first);
  const from = o ? `oklch(${o.l.toFixed(3)} ${o.c.toFixed(3)} ${(o.h ?? 0).toFixed(1)})` : first;
  return { from, via: Number.parseInt(mid.slice(1), 16), to: last };
};
/** Every Color value a palette sets, for scenes. */
const paletteValues = (name: PaletteName): Record<string, unknown> => {
  const { from, via, to } = stopsOf(name);
  return {
    'Color/palette': name,
    'Color/from': from,
    'Color/via': via,
    'Color/to': to,
    'Color/background': BACKGROUNDS[name],
  };
};
/**
 * Shows the chosen palette in the from, via and to controls, and sets the background that
 * goes with it. Custom keeps them all, so picking Custom starts from the palette you were on.
 */
const applyPalette = (): void => {
  if (state.palette === 'Custom') return;
  Object.assign(state, stopsOf(state.palette));
  Object.assign(state.background, BACKGROUNDS[state.palette]);
};

const round = (v: number): number => Math.round(v * 100) / 100;

/** The most particles the slider allows; their state buffers are this long. */
const MAX = 250000;

const state = {
  particles: 150000,
  speed: 1.6,
  seed: 7,
  paused: false,
  shape: 'flow' as Shape,
  // Caption
  showCaption: true,
  title: 'Inspiration',
  credit: "Tyler Hobbs's Flow Fields",
  // Field
  detail: 4,
  twist: 6,
  morph: 0.56,
  /** How fast the pattern drifts, and which way (0° is right, 90° is up). */
  wind: 0.015,
  heading: 30,
  // Color: one value in each notation the color control accepts
  palette: 'Rainbow' as keyof typeof PALETTES | 'Custom',
  from: 'oklch(0.72 0.26 350)',
  via: 0xffcc00,
  to: '#00e5ff',
  background: { r: 0.003, g: 0.003, b: 0.005 }, // Rainbow's
  cycle: 0.08,
  blend: 'glow' as Blend,
  // Trails: the style preset shows which of its styles fade and width match
  trail: '',
  fade: 0.3,
  width: 1,
  dots: true,
  reseed() {
    state.seed = Math.floor(Math.random() * 1000);
    p.refresh();
    spawn();
  },
  burst() {
    reset = 2;
  },
  shuffle() {
    state.detail = round(0.5 + Math.random() * 5);
    state.twist = round(0.3 + Math.random() * 7);
    state.speed = round(0.5 + Math.random() * 3);
    state.shape = pick(SHAPE_NAMES);
    state.palette = pick(PALETTE_NAMES);
    applyPalette();
    p.refresh();
  },
};
const pick = <T>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)] as T;

// --- Panel ---------------------------------------------------------------
applyPalette(); // the starting palette's colors are the controls' starting values
// ?particles=5000 starts with fewer particles, for slow machines and the page test.
const asked = Number(new URLSearchParams(location.search).get('particles'));
if (asked > 0) state.particles = Math.min(Math.max(Math.round(asked / 1000) * 1000, 1000), MAX);
const p = panel({ title: 'Controls', icon: icon(SlidersHorizontal) });
search(p);
const general = folder(p, 'General', { open: false, icon: icon(Settings) });
number(general, state, 'particles', { min: 1000, max: MAX, step: 1000, compact: true });
number(general, state, 'speed', { min: 0, max: 5, step: 0.01 });
checkbox(general, state, 'paused').listen(); // Space toggles it too
// What the frame draws, read-only: a journey or a sound can move it away from the sliders.
const drawn = { particles: 0, time: 0 };
divider(general);
readout(general, drawn, 'particles', { label: 'drawing' }).listen();
readout(general, drawn, 'time', { format: (s) => `${s.toFixed(1)} s` }).listen();

const field = folder(p, 'Field', { open: false, icon: icon(Wind) });
select(field, state, 'shape', { options: SHAPE_NAMES });
number(field, state, 'seed').onFinishChange(() => spawn()); // no range: drag sideways or type
number(field, state, 'detail', { min: 0.2, max: 8, step: 0.01 });
number(field, state, 'twist', { min: 0, max: 8, step: 0.01 });
number(field, state, 'morph', { min: 0, max: 1, step: 0.01 });
number(field, state, 'wind', { min: 0, max: 0.2, step: 0.005 });
number(field, state, 'heading', { min: 0, max: 360, step: 1, unit: '°' });

const look = folder(p, 'Color', { open: false, icon: icon(Palette) });
const palette = select(look, state, 'palette', {
  options: [...PALETTE_NAMES, 'Custom'],
});
// The three stops and the background show the chosen palette's. Editing one turns the
// palette into Custom.
const custom = {
  from: color(look, state, 'from', { spaces: [oklch] }), // oklch() string
  via: color(look, state, 'via'), // 0xRRGGBB number
  to: color(look, state, 'to'), // hex string
};
const bgControl = color(look, state, 'background'); // { r, g, b } object in linear sRGB
palette.onChange(() => {
  applyPalette();
  p.refresh();
});
/** Whether the colors still are the palette's: reset and scenes set them too. */
const isPalette = (name: PaletteName): boolean => {
  const stops = stopsOf(name);
  const bg = BACKGROUNDS[name];
  return (
    state.from === stops.from &&
    state.via === stops.via &&
    state.to === stops.to &&
    (['r', 'g', 'b'] as const).every((c) => Math.abs(state.background[c] - bg[c]) < 1e-4)
  );
};
for (const control of [custom.from, custom.via, custom.to, bgControl]) {
  control.onChange(() => {
    if (state.palette !== 'Custom' && !isPalette(state.palette)) palette.set('Custom');
  });
}
number(look, state, 'cycle', { min: -0.5, max: 0.5, step: 0.01 });
select(look, state, 'blend', {
  options: { Glow: 'glow', Screen: 'screen', Paint: 'paint', Subtract: 'subtract' },
});

const trails = folder(p, 'Trails', { open: false, icon: icon(Spline) });
// Sets fade and width at once, as edits: persist saves them, Reset puts them back. The menu
// shows the style they match, or Custom.
preset(trails, state, 'trail', {
  label: 'style',
  options: {
    Short: { fade: 0.2, width: 0.8 },
    Default: { fade: 0.3, width: 1 },
    Long: { fade: 0.02, width: 1.6 },
  },
});
number(trails, state, 'fade', { min: 0.01, max: 0.5, step: 0.005 });
number(trails, state, 'width', { min: 0.3, max: 4, step: 0.1 });
checkbox(trails, state, 'dots');

const words = folder(p, 'Caption', { open: false, icon: icon(Captions) });
checkbox(words, state, 'showCaption', { label: 'show' });
text(words, state, 'title');
text(words, state, 'credit', { multiline: true });

const go = folder(p, 'Actions', { open: false, icon: icon(Zap) });
button(go, state, 'burst', { label: 'Center burst', shortcut: 'b' });
button(go, state, 'reseed', { label: 'Reseed', shortcut: 'n' });
button(go, state, 'shuffle', { label: 'Shuffle all', shortcut: 'r' });

const canvas = document.querySelector('#stage') as HTMLCanvasElement;
// The device asks for timestamp queries where the GPU has them, so the monitor can time passes.
const adapter = await navigator.gpu?.requestAdapter();
const device = await adapter?.requestDevice({
  requiredFeatures: adapter.features.has('timestamp-query') ? ['timestamp-query'] : [],
});
// Each scene sets the paths it names; paths only other scenes name go back to their defaults.
const SCENES: Record<string, Scene> = {
  'Neon contours': {
    description: 'Glowing rainbow lines that gather into contours and glide. Heavier on the GPU.',
    values: {
      'General/particles': 150000,
      'Field/detail': 4,
      'Field/twist': 6,
      'Field/wind': 0.015,
      'Field/heading': 30,
      ...paletteValues('Rainbow'),
      'Trails/fade': 0.3,
      'Trails/dots': true,
    },
  },
  Tide: {
    description: 'Wide currents in blue and violet, flowing slowly left.',
    values: {
      'General/speed': 1.1,
      'Field/detail': 1.1,
      'Field/twist': 2.4,
      'Field/morph': 0.25,
      'Field/wind': 0.04,
      'Field/heading': 180,
      ...paletteValues('Lagoon'),
      'Trails/fade': 0.04,
    },
  },
  Smoke: {
    description: 'Gray swirls that billow and slowly rise, like smoke.',
    values: {
      'General/particles': 80000,
      'General/speed': 1.3,
      'Field/shape': 'smoke',
      'Field/detail': 1.4,
      'Field/twist': 2,
      'Field/morph': 0.35,
      'Field/wind': 0.03,
      'Field/heading': 90,
      ...paletteValues('Grayscale'),
      'Color/blend': 'screen',
      'Trails/fade': 0.025,
      'Trails/width': 0.8,
    },
  },
};
// Sounds: a source, and the modifiers that push controls as it plays. Two sounds can share
// one source and react differently.
const drums = fileSource(SOUNDS.Drums?.() ?? new ArrayBuffer(0), 'Drums');
const SOUND_DEFS = {
  Pulse: sound(fileSource(SOUNDS.Pulse?.() ?? new ArrayBuffer(0), 'Pulse'), {
    modifiers: [{ target: 'Trails/width', follows: 'level', mode: 'add', amount: 2 }],
  }),
  Drums: sound(drums, {
    modifiers: [
      { target: 'Field/twist', follows: 'onset', mode: 'add', amount: 3, release: 0.35 },
      { target: 'General/speed', follows: 'bass', mode: 'times', amount: 1.5, release: 0.1 },
    ],
  }),
  'Drums bright': sound(drums, {
    modifiers: [
      { target: 'Color/cycle', follows: 'onset', mode: 'add', amount: 0.3, release: 0.3 },
      { target: 'Trails/fade', follows: 'treble', mode: 'add', amount: 0.1 },
    ],
  }),
  Drone: sound(fileSource(SOUNDS.Drone?.() ?? new ArrayBuffer(0), 'Drone'), {
    modifiers: [{ target: 'Field/detail', follows: 'level', mode: 'add', amount: 2, release: 0.5 }],
  }),
};
// Journeys: timelines from scene to scene, with sounds along the way. A sound's strength fades
// it in and out.
const JOURNEYS: Record<string, Journey> = {
  'Smoke clears to tide': {
    description: 'Gray swirls thin out into slow blue currents, and the wind picks up.',
    seconds: 24,
    keyframes: [
      { at: 0, scene: 'Smoke', values: { 'Sounds/Drums/strength': 0 } },
      { at: 10, scene: 'Tide', values: { 'Sounds/Drums/strength': 1 }, fade: 8 },
      {
        at: 20,
        scene: 'Tide',
        values: { 'Field/wind': 0.09, 'Sounds/Drums/strength': 0 },
        fade: 4,
      },
    ],
    sounds: [{ sound: 'Pulse' }, { sound: 'Drums', from: 6, to: 20 }],
    cut: ['General/particles'],
  },
  'Tide turns neon': {
    description: 'The currents twist and turn, then light up as rainbow contours.',
    seconds: 20,
    keyframes: [
      { at: 0, scene: 'Tide', values: { 'Sounds/Drone/strength': 1 } },
      { at: 6, scene: 'Tide', values: { 'Field/twist': 5, 'Field/heading': 0 }, fade: 5 },
      { at: 13, scene: 'Neon contours', values: { 'Sounds/Drone/strength': 0 }, fade: 6 },
    ],
    sounds: [
      { sound: 'Drone', to: 13 },
      { sound: 'Drums bright', from: 10 },
    ],
    cut: ['General/particles'],
  },
  'Neon burns to smoke': {
    description: 'The contours race and tangle, then dissolve into smoke.',
    seconds: 18,
    keyframes: [
      { at: 0, scene: 'Neon contours' },
      { at: 5, scene: 'Neon contours', values: { 'General/speed': 3, 'Field/twist': 8 }, fade: 4 },
      { at: 11, scene: 'Smoke', fade: 5 },
    ],
    sounds: [
      { sound: 'Drums', to: 11 },
      { sound: 'Drone', from: 9 },
    ],
    cut: ['General/particles'],
  },
};
const l = live(
  p,
  { scenes: SCENES, sounds: SOUND_DEFS, journeys: JOURNEYS },
  {
    key: 'vippa-flow-field-preset',
    icons: { scenes: icon(Sparkles), journeys: icon(Route), sounds: icon(AudioLines) },
  },
);
// After live(), so the sound settings are restored too.
persist(p, { key: 'vippa-flow-field' });
// With a named palette, the colors are that palette's, whatever was saved.
applyPalette();
p.refresh();
// With the device, the monitor times the GPU passes too: the particle step as compute, the
// drawing as render. The frame loop reports its CPU time with begin() and end().
const monitor = fps(p, { open: false, icon: icon(Gauge), device });
actions(p);

// --- Field ---------------------------------------------------------------
/** A small seeded random generator, so a seed always gives the same field. */
function rng(seed: number): () => number {
  let s = Math.floor(seed) >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

let phases = [0, 0, 0, 0];
let vortices: number[] = [];
/** 0: nothing, 1: respawn every particle, 2: burst from the center. Applied on the next step. */
let reset = 0;
function spawn(): void {
  const r = rng(state.seed);
  phases = [r(), r(), r(), r()].map((v) => v * Math.PI * 2);
  vortices = Array.from({ length: 5 }, () => [r(), r(), r() < 0.5 ? -1 : 1]).flat();
  reset = 1;
}

// --- Caption -------------------------------------------------------------
const caption = document.querySelector('#caption') as HTMLElement;
const [captionTitle, captionCredit] = caption.children as unknown as [HTMLElement, HTMLElement];
/** Copies the caption settings into the box, touching the page only when they changed. */
function showCaption(): void {
  if (captionTitle.textContent !== v.title) captionTitle.textContent = v.title;
  if (captionCredit.textContent !== v.credit) captionCredit.textContent = v.credit;
  const hide = !v.showCaption || !(v.title + v.credit).trim();
  if (caption.hidden !== hide) caption.hidden = hide;
}

/** The values drawn this frame. */
let v: typeof state = state;

// --- Space pauses. vippa keeps typing inside the panel from reaching this. --
window.addEventListener('keydown', (e) => {
  if (e.key !== ' ') return;
  state.paused = !state.paused;
  e.preventDefault();
});

// For the end-to-end test.
Object.assign(window, { demo: state });
spawn();

if (device) draw(device);
else {
  // Without WebGPU the panel still works; only the picture is missing.
  const note = document.createElement('p');
  note.id = 'no-gpu';
  note.textContent = 'This demo draws with WebGPU, which this browser doesn’t offer.';
  document.body.append(note);
  let last = performance.now();
  const idle = (now: number): void => {
    v = l.frame(Math.min(0.05, (now - last) / 1000)).of(state);
    last = now;
    showCaption();
    requestAnimationFrame(idle);
  };
  requestAnimationFrame(idle);
}

// --- GPU -----------------------------------------------------------------
function draw(device: GPUDevice): void {
  const gpu = canvas.getContext('webgpu') as GPUCanvasContext;
  const format = navigator.gpu.getPreferredCanvasFormat();
  // The picture builds up in its own texture: each frame dims it toward the background (which
  // is what makes trails) and draws on top, then draws it to the canvas, whose texture is new
  // every frame.
  gpu.configure({ device, format, alphaMode: 'opaque' });

  const buffer = (size: number, usage: number): GPUBuffer =>
    device.createBuffer({ size, usage: usage | GPUBufferUsage.COPY_DST });
  // Two state buffers, swapped every frame: the step reads one and writes the other.
  const seedData = new Float32Array(MAX * 4);
  for (let i = 0; i < MAX; i++) {
    seedData[i * 4] = Math.random();
    seedData[i * 4 + 1] = Math.random();
    seedData[i * 4 + 2] = Math.random() * 4;
    seedData[i * 4 + 3] = 1;
  }
  const particles = [0, 1].map(() => {
    const b = buffer(seedData.byteLength, GPUBufferUsage.STORAGE);
    device.queue.writeBuffer(b, 0, seedData);
    return b;
  }) as [GPUBuffer, GPUBuffer];
  const stepData = new ArrayBuffer(UPDATE_SIZE);
  const stepF = new Float32Array(stepData);
  const stepU = new Uint32Array(stepData);
  const stepBuffer = buffer(UPDATE_SIZE, GPUBufferUsage.UNIFORM);
  const drawData = new ArrayBuffer(DRAW_SIZE);
  const drawF = new Float32Array(drawData);
  const drawU = new Uint32Array(drawData);
  const drawBuffer = buffer(DRAW_SIZE, GPUBufferUsage.UNIFORM);
  const fadeData = new Float32Array(4);
  const fadeBuffer = buffer(16, GPUBufferUsage.UNIFORM);

  // --- Color ---------------------------------------------------------------
  const STRIP = 256;
  const strip = document.createElement('canvas');
  strip.width = STRIP;
  strip.height = 1;
  const sg = strip.getContext('2d') as CanvasRenderingContext2D;
  const paletteTex = device.createTexture({
    size: [STRIP, 1],
    format: 'rgba8unorm',
    usage:
      GPUTextureUsage.TEXTURE_BINDING |
      GPUTextureUsage.COPY_DST |
      GPUTextureUsage.RENDER_ATTACHMENT,
  });
  let lastPalette: unknown[] = [];
  const hex = (n: number): string => `#${n.toString(16).padStart(6, '0')}`;
  const toSrgb = (c: number): number =>
    c <= 0.0031308 ? c * 12.92 : 1.055 * Math.max(0, c) ** (1 / 2.4) - 0.055;

  /** Paints the palette into a strip and uploads it as a texture, when it has changed. */
  function updatePalette(): void {
    const { palette, from, via, to } = v;
    if (
      palette === lastPalette[0] &&
      from === lastPalette[1] &&
      via === lastPalette[2] &&
      to === lastPalette[3]
    )
      return;
    lastPalette = [palette, from, via, to];
    const list =
      v.palette === 'Custom' ? [v.from, hex(v.via), v.to, v.from] : [...PALETTES[v.palette]];
    const grad = sg.createLinearGradient(0, 0, STRIP, 0);
    list.forEach((c, i) => {
      grad.addColorStop(i / (list.length - 1), c);
    });
    sg.fillStyle = grad;
    sg.fillRect(0, 0, STRIP, 1);
    device.queue.copyExternalImageToTexture({ source: strip }, { texture: paletteTex }, [STRIP, 1]);
  }

  // --- Pipelines -------------------------------------------------------------
  const step = device.createComputePipeline({
    layout: 'auto',
    compute: { module: device.createShaderModule({ code: UPDATE }), entryPoint: 'main' },
  });
  const stepGroups = [0, 1].map((i) =>
    device.createBindGroup({
      layout: step.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: stepBuffer } },
        { binding: 1, resource: { buffer: particles[i as 0 | 1] } },
        { binding: 2, resource: { buffer: particles[(1 - i) as 0 | 1] } },
      ],
    }),
  );

  const blend = (operation: GPUBlendOperation, dstFactor: GPUBlendFactor): GPUBlendState => {
    const c: GPUBlendComponent = { operation, srcFactor: 'one', dstFactor };
    return { color: c, alpha: c };
  };
  const BLENDS: Record<Blend, GPUBlendState> = {
    glow: blend('add', 'one'),
    screen: blend('add', 'one-minus-src'),
    paint: blend('add', 'one-minus-src-alpha'),
    subtract: blend('reverse-subtract', 'one'),
  };
  const particleModule = device.createShaderModule({ code: PARTICLES });
  const fadeModule = device.createShaderModule({ code: FADE });
  // One layout for every blend's pipeline, so they share bind groups.
  const particleLayout = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: GPUShaderStage.VERTEX, buffer: {} },
      { binding: 1, visibility: GPUShaderStage.VERTEX, buffer: { type: 'read-only-storage' } },
      { binding: 2, visibility: GPUShaderStage.VERTEX, buffer: { type: 'read-only-storage' } },
      { binding: 3, visibility: GPUShaderStage.VERTEX, texture: {} },
      { binding: 4, visibility: GPUShaderStage.VERTEX, sampler: {} },
    ],
  });
  const particlePipelines = new Map<Blend, GPURenderPipeline>();
  const particlePipeline = (b: Blend): GPURenderPipeline => {
    let pipeline = particlePipelines.get(b);
    if (!pipeline) {
      pipeline = device.createRenderPipeline({
        layout: device.createPipelineLayout({ bindGroupLayouts: [particleLayout] }),
        vertex: { module: particleModule, entryPoint: 'vs' },
        fragment: {
          module: particleModule,
          entryPoint: 'fs',
          targets: [{ format, blend: BLENDS[b] }],
        },
      });
      particlePipelines.set(b, pipeline);
    }
    return pipeline;
  };
  const sampler = device.createSampler({
    magFilter: 'linear',
    minFilter: 'linear',
    addressModeU: 'repeat',
  });
  // Drawing reads the state before the step and after it.
  const particleGroups = [0, 1].map((i) =>
    device.createBindGroup({
      layout: particleLayout,
      entries: [
        { binding: 0, resource: { buffer: drawBuffer } },
        { binding: 1, resource: { buffer: particles[i as 0 | 1] } },
        { binding: 2, resource: { buffer: particles[(1 - i) as 0 | 1] } },
        { binding: 3, resource: paletteTex.createView() },
        { binding: 4, resource: sampler },
      ],
    }),
  );
  const fade = device.createRenderPipeline({
    layout: 'auto',
    vertex: { module: fadeModule, entryPoint: 'vs' },
    fragment: {
      module: fadeModule,
      entryPoint: 'fs',
      targets: [{ format, blend: BLENDS.paint }],
    },
  });
  const fadeGroup = device.createBindGroup({
    layout: fade.getBindGroupLayout(0),
    entries: [{ binding: 0, resource: { buffer: fadeBuffer } }],
  });
  const showModule = device.createShaderModule({ code: SHOW });
  const show = device.createRenderPipeline({
    layout: 'auto',
    vertex: { module: showModule, entryPoint: 'vs' },
    fragment: { module: showModule, entryPoint: 'fs', targets: [{ format }] },
  });
  let showGroup: GPUBindGroup | undefined;

  // --- Frame ---------------------------------------------------------------
  const dpr = (): number => Math.min(devicePixelRatio, 2);
  let picture: GPUTexture | undefined;
  /** The background in the canvas's sRGB, at `alpha`. */
  const background = (alpha: number): GPUColor => {
    const { r, g, b } = v.background;
    return { r: toSrgb(r), g: toSrgb(g), b: toSrgb(b), a: alpha };
  };
  /** Draws the picture to the canvas. */
  const present = (encoder: GPUCommandEncoder): void => {
    const pass = encoder.beginRenderPass({
      colorAttachments: [
        { view: gpu.getCurrentTexture().createView(), loadOp: 'clear', storeOp: 'store' },
      ],
    });
    pass.setPipeline(show);
    pass.setBindGroup(0, showGroup as GPUBindGroup);
    pass.draw(3);
    pass.end();
  };
  function resize(): void {
    canvas.width = Math.round(innerWidth * dpr());
    canvas.height = Math.round(innerHeight * dpr());
    picture?.destroy();
    picture = device.createTexture({
      size: [canvas.width, canvas.height],
      format,
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
    });
    showGroup = device.createBindGroup({
      layout: show.getBindGroupLayout(0),
      entries: [{ binding: 0, resource: picture.createView() }],
    });
    // Start from the background, and show it while paused.
    const encoder = device.createCommandEncoder();
    encoder
      .beginRenderPass({
        colorAttachments: [
          {
            view: picture.createView(),
            loadOp: 'clear',
            clearValue: background(1),
            storeOp: 'store',
          },
        ],
      })
      .end();
    present(encoder);
    device.queue.submit([encoder.finish()]);
  }

  let current = 0;
  let last = performance.now();
  let time = 0;
  let offset = 0;
  function frame(now: number): void {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    requestAnimationFrame(frame);
    // What to draw: the panel's values, with a playing journey's and the sounds' on top.
    v = l.frame(dt).of(state);
    showCaption();
    if (state.paused) return;
    monitor.begin();
    updatePalette();
    time += dt;
    offset = (((offset + v.cycle * dt) % 1) + 1) % 1;
    const w = canvas.width;
    const h = canvas.height;
    const count = Math.min(v.particles, MAX);
    drawn.particles = count;
    drawn.time = time;

    // 1. Step every shown particle into the other state buffer.
    stepF.set(phases, 0);
    for (let i = 0; i < 5; i++) stepF.set(vortices.slice(i * 3, i * 3 + 3), 4 + i * 4);
    const rad = (v.heading * Math.PI) / 180;
    // Screen y grows downward in the field, so "up" is negative y.
    stepF.set(
      [
        Math.cos(rad) * v.wind,
        -Math.sin(rad) * v.wind,
        time,
        dt,
        v.speed,
        v.detail,
        v.twist,
        v.morph,
        w / h,
      ],
      24,
    );
    stepU.set([SHAPES[v.shape], reset, count], 33);
    device.queue.writeBuffer(stepBuffer, 0, stepData);
    reset = 0;
    const encoder = device.createCommandEncoder();
    const sim = encoder.beginComputePass({ timestampWrites: monitor.timestampWrites('compute') });
    sim.setPipeline(step);
    sim.setBindGroup(0, stepGroups[current] as GPUBindGroup);
    sim.dispatchWorkgroups(Math.ceil(count / 64));
    sim.end();

    // 2. Dim the picture toward the background, then draw each particle's step on top.
    fadeData.set(Object.values(background(v.fade)) as number[]);
    device.queue.writeBuffer(fadeBuffer, 0, fadeData);
    // More particles overlap more, so each one is dimmer: the picture keeps the same brightness.
    drawF.set([w, h, Math.max(1, v.width * dpr()), offset, Math.min(1, 5000 / count) ** 0.6]);
    drawU[5] = v.dots ? 1 : 0;
    device.queue.writeBuffer(drawBuffer, 0, drawData);
    const pass = encoder.beginRenderPass({
      colorAttachments: [
        { view: (picture as GPUTexture).createView(), loadOp: 'load', storeOp: 'store' },
      ],
      timestampWrites: monitor.timestampWrites('render'),
    });
    pass.setPipeline(fade);
    pass.setBindGroup(0, fadeGroup);
    pass.draw(3);
    pass.setPipeline(particlePipeline(v.blend));
    pass.setBindGroup(0, particleGroups[current] as GPUBindGroup);
    pass.draw(count * 6);
    pass.end();
    present(encoder);
    device.queue.submit([encoder.finish()]);

    current = 1 - current;
    monitor.end();
  }

  window.addEventListener('resize', resize);
  resize();
  requestAnimationFrame(frame);
}
