**vippa** [ˈvɪpːa] *verb* (Swedish): to tip, rock or flip, as a seesaw or a switch does (*vippbrytare*: toggle switch).

<hr />

Tree-shakable panel for tweaking values live in the browser, isolated in Shadow DOM

[![CI](https://github.com/u840903/vippa/actions/workflows/ci.yml/badge.svg)](https://github.com/u840903/vippa/actions/workflows/ci.yml) [![npm](https://img.shields.io/npm/v/vippa)](https://www.npmjs.com/package/vippa)

[![The flow-field example with its vippa panel open](https://raw.githubusercontent.com/u840903/vippa/main/docs/screenshot.jpg)](https://github.com/u840903/vippa/tree/main/examples/flow-field)

```ts
import { panel, folder, number, text, checkbox, button } from 'vippa';
import { color, oklch } from 'vippa/color';

const params = { speed: 1, label: 'hi', visible: true, tint: 'oklch(0.7 0.15 200)', reset() { params.speed = 1; } };

const p = panel({ title: 'Scene' });
number(p, params, 'speed', { min: 0, max: 5 }).onChange((v) => console.log(v));
text(p, params, 'label');
checkbox(p, params, 'visible').listen();
button(p, params, 'reset');
color(folder(p, 'Style'), params, 'tint', { spaces: [oklch] });
```

A ground-up take on [dat.gui](https://github.com/dataarts/dat.gui) with a new API: every control is a free function bound to `obj[key]`, and TypeScript checks that the key holds the right type.

- **Only what you import ships.** A bundle with `panel` and `number` contains no code from the other controls or from culori, and the size budgets are checked on every run ([size check](https://github.com/u840903/vippa/blob/main/scripts/size.ts)).
- **The page can't restyle it or catch its keys.** Page CSS reaches the panel only through `--vippa-*` variables, and typing in a panel field doesn't trigger the page's key handlers ([isolation tests](https://github.com/u840903/vippa/blob/main/test/isolation.test.ts), [panel tests](https://github.com/u840903/vippa/blob/main/test/panel.test.ts)).
- **Colors keep their notation.** `oklch()`, `lab()`, `color(display-p3 …)`, hex, `rgb()` and more are written back in the notation they came in, and untouched values stay byte for byte ([format tests](https://github.com/u840903/vippa/blob/main/test/color-format.test.ts)).
- **Tested in Chromium, Firefox and WebKit** ([test config](https://github.com/u840903/vippa/blob/main/vitest.config.ts)).

## Install

```sh
pnpm add vippa
```

`vippa/color` is part of the same package; culori is installed with it.

## Usage

### Panels and folders

`panel(options?)` creates a panel fixed to the top right of the page, or inside `options.container`. Options: `title`, `icon` (see [Icons](#icons)), `container`, `width` (px, default 260), `labelWidth` (px or a CSS length such as `'50%'`, default `38%`), `open`, and `hidden` (builds the panel without showing it, for [renders](#scenes-sounds-and-journeys)). Labels too long for their column end in "…" and show the full name on hover. A fixed panel taller than the window scrolls, with its scrollbar just outside its right edge, while the title row (and the search field, if any) stays at the top. On a screen narrower than 600px a fixed panel is a drawer along the right edge instead, as tall as the window: tap its title bar to open and close it, or tap beside it to close it (that tap doesn't reach the page). While you drag a slider there, the panel is out of sight until you let go, so you see the piece change. On a touch screen (a coarse pointer, whatever its width) the panel is drawn 1.4 times larger, so text is 16px, which keeps Safari from zooming the page into a field, and rows and buttons are easier to hit. A slider has a line of its own there and is dragged from anywhere along it, while a swipe up or down scrolls. A mouse sees no change. Tooltips don't show on touch, so tapping a bar in the Performance section shows its details below the bars. `folder(parent, title, { open?, icon?, header?, key? })` nests a collapsible group. `key` is its name in [paths](#saving-resetting-and-copying), by default the title: with one, you can change the title and saved values, scenes and journeys still find the controls. With `header: false` it has no title bar and is always open, its controls in the same inset as an open folder's. Panels and folders have `open(flag?)`, `refresh()` and `dispose()`. Disposing a panel or folder removes everything inside it.

### Controls

| Function | Binds to | Notes |
| :--- | :--- | :--- |
| `number(parent, obj, key, { min?, max?, step?, label?, unit?, compact?, format?, parse? })` | `number` | A slider plus a number box you type into when both `min` and `max` are given; otherwise a box you can drag sideways (Shift ×10, Alt ×0.1) or type into. `unit` is shown after the value, such as `'px'` or `'%'`; typing it is optional. `compact` shows 49000 as `49k` and 1200000 as `1.2M`, and reads `30000`, `30k` and `0.03M` alike. `format` and `parse` show and read the box's text your own way, such as `21:37` for 21.61 hours; the value stays a number |
| `text(parent, obj, key, { label?, multiline? })` | `string` | `multiline` gives a textarea |
| `checkbox(parent, obj, key, { label? })` | `boolean` | |
| `button(parent, obj, key, { label?, shortcut? })` | function | Called with `obj` as `this`; disabled while a returned promise is pending. `shortcut` is a key that clicks it from anywhere on the page, except while typing in a field, and is shown on the button |
| `select(parent, obj, key, { options, label? })` | any | `options` is an array, or a record of label to value |
| `preset(parent, obj, key, { options, label? })` | `string` | A drop-down of named sets of values, such as palettes or places: `{ Rome: { lat: 41.9, lon: 12.5 } }`, by path relative to `parent`. Picking one sets each value as a user edit, so `persist` saves it and Reset puts it back. The menu shows the option the values match, however they got there, or Custom; `obj[key]` gets that name. `onChange` and `onFinishChange` get the name of an option you pick, once its values are set. An option can be a function of the current values, or async (compared with its last result), and `{ values, match }` compares only the paths in `match` |
| `note(parent, text)` | nothing | A line of muted text, such as a hint about keys; line breaks are kept |
| `divider(parent)` | nothing | A thin line between groups of rows, or of folders |
| `readout(parent, obj, key, { label?, format? })` | any | A tile with the label above the value, read-only, for data the piece works out, such as a date or a position. Numbers keep up to three decimals; `format` gives your own text. Readouts sit two to a line at the bottom of their section, whatever order you add them in. Call `listen()` to follow it. `persist`, Copy and Reset leave it out |
| `color(parent, obj, key, { spaces?, label? })` | color | From `vippa/color`; see below |

`note` returns `{ element, set(text), dispose() }`. It holds no value, so `persist` and `changes` skip it, and `search` hides it while a search is typed.

`button` returns `{ element, disable(flag?), dispose() }`, and `divider` returns `{ element, dispose() }`, and `readout` returns `{ element, get(), listen(flag?), refresh(), dispose() }`. Every other control returns a handle:

- `get()` and `set(value)`: read and write `obj[key]`. `set` updates the panel and fires no callbacks.
- `onChange(cb)` fires on every input, and `onFinishChange(cb)` once when an edit is committed. Both return an unsubscribe function, and both fire only for user input.
- `listen()` follows outside changes to `obj[key]` every animation frame, except while the user is typing in or dragging that control. `refresh()` does it once.
- `disable(flag?)` and `dispose()`.

A callback that throws is reported with `console.error` and doesn't stop the other callbacks.

### Saving, resetting and copying

These free functions work on a panel or a folder, and address each control by its path: the folders' keys (their titles, unless you give a `key`) and the property name, such as `Maze/width`.

```ts
import { actions, folder, number, onFinishChange, persist } from 'vippa';

const maze = folder(p, 'Maze');
number(maze, settings, 'width', { min: 4, max: 64, step: 1 });
number(maze, settings, 'height', { min: 4, max: 64, step: 1 });

persist(p, { key: 'my-app-tweaks' });   // restore saved values now, save after every edit
onFinishChange(maze, () => rebuildMaze());
actions(p);                             // copy and reset buttons in each header
```

- `actions(panel)` adds two small buttons to the header of the panel and of every section that holds values: **Copy** puts all of that section's values on the clipboard as JSON (the panel's keyed by full path, such as `Maze/width`; a section's by path within it), and **Reset** puts them back where they started, or to the chosen scene. Reset is disabled while nothing it covers has moved and no journey plays, and the panel's buttons are hidden while the panel is closed. Call `refresh()` on it after changing values from code.
- `persist(container, { key, storage? })` restores saved values into the bound objects without firing callbacks, then saves the controls you change, after each edit. Call it before or after adding the controls: one added later gets its saved value as it is added. It saves only the controls you have edited, so new defaults in your code apply to anything not tweaked, and values set from code, by a journey or by `set()` are never saved; picking a scene saves every value it sets. A stored value whose type changed, or that its control can't show, is skipped; one that no control has asked for is kept in storage. `storage` defaults to `localStorage`. It returns a function that stops saving.
- `changes(container)` returns the values that differ from the ones the controls were created with, by path, for example `{ "Maze/width": 24 }`. `values(container)` returns every value by path.
- `reset(container)` puts every control back to the value it was created with, or to the value the chosen scene gave it, firing `onChange` and `onFinishChange` as a user edit would.
- `onFinishChange(container, cb)` calls `cb(value, path)` once per committed edit to any control inside, with the path relative to that container. It returns an unsubscribe function.

Two controls on the same path (the same property in one folder, or two folders with the same key) make these functions throw.

### Scenes, sounds and journeys

`vippa/live` adds three things on top of the controls, each with its own section: Journeys and Scenes at the top of the panel, Sounds after your own controls. Your code defines them, and the panel plays and tweaks them:

- **Scenes:** named sets of values. Pick one, tweak it, and you're in custom.
- **Sounds:** audio files, each with modifiers that push controls up and down as it plays.
- **Journeys:** timelines from scene to scene, with sounds along the way.

```ts
import { live } from 'vippa/live';
import { fileSource, sound } from 'vippa/audio';

const l = live(p, {
  scenes: {
    Calm: { description: 'Slow and wide', values: { 'Field/speed': 0.4, 'Trails/width': 3 } },
    Storm: { values: { 'Field/speed': 3, 'Field/twist': 6 } },
  },
  sounds: {
    Drums: sound(fileSource('drums.mp3'), {
      modifiers: [{ target: 'Field/twist', follows: 'onset', mode: 'add', amount: 3, release: 0.3 }],
    }),
  },
  journeys: {
    'Calm to storm': {
      seconds: 20,
      keyframes: [{ at: 0, scene: 'Calm' }, { at: 15, scene: 'Storm', fade: 10 }],
      sounds: [{ sound: 'Drums', from: 5 }],
    },
  },
}, { key: 'my-app-scene' });
persist(p, { key: 'my-app-tweaks' }); // saves the sound settings too

function frame(dt: number) {
  const v = l.frame(dt).of(settings); // your values, with the journey and the sounds on top
  draw(v);
}
```

- **Your object holds what you set; what moves comes from `frame()`.** A playing journey and the sounds never write your object. `frame(dt)` works out what to draw (while a sound plays, time follows the audio clock, so `dt` is corrected toward it; for a fixed-step render use `at(t)`), and `of(obj)` gives it in the shape of `obj`, nested objects included, as a separate object that is reused each frame. Without journeys or sounds playing, it equals your object, so a piece that only uses scenes can skip `frame()`. `changed` lists the paths whose value moved since the last frame, and `time` is the journey's time.
- **Scenes.** Clicking a scene sets the controls it names and puts the controls that only other scenes name back, as user edits: `onFinishChange` fires and `persist` saves every value the scene sets. The scene the values match is checked. Controls no scene names are left alone. A color without alpha keeps the control's alpha. The rows are a radio group, so arrow keys pick the next scene. A picked scene is what Reset returns to; pass `key` (and optionally `storage`) to remember it across reloads. `setScene(name)` sets a scene from code quietly: nothing is saved, and Reset keeps its target. A scene that names a missing path, or a value its control rejects, throws when `live()` is called.
- **Journeys.** A journey lasts `seconds` and is made of keyframes, each with a scene, values, or both. `fade` is the seconds before `at` that a value starts moving (`'since'`: from the previous keyframe that names it). Numbers fade along a smoothstep; strings, booleans, colors and the paths in `cut` switch on arrival. A journey fades in from whatever is on screen over `enter` seconds (default 0.5). Start one by clicking its row, or with `play(name)`; `pause()`, `seek(t)` and `stop()` do what they say, and the bar at the top of the section scrubs.
- **Loops and speed.** With `loop: true` a journey starts over at its end instead of ending (the fade-in plays only the first time). `speed` plays it faster: `speed: 100` runs a 24-hour journey in 14.4 minutes, and `live().speed` gives the speed of the journey shown. A journey can't have both a `speed` and `sounds`, since its audio can't play faster. Times of an hour or more show hours (`24:00:00`).
- **While a journey plays, the controls it drives are locked** and show its values. Pause to tweak: a change to a driven control is then a trial, drawn and copied but never saved, and Play, seek or stop drops it.
- **A journey ends where it ended.** The values it drove stay as they were at its last moment, as unsaved values, and a scene is checked only if they match it. Picking a scene, Reset, another journey, `setScene()` or `stop()` count as an end at that moment.
- **Sounds.** `sound(source, { modifiers })` from `vippa/audio` makes one. Each has a folder under Sounds with a Play button, a `strength` (0–1, scaling its volume and its modifiers), and a folder per modifier. A modifier's `target` is fixed in code and must be a number control with a min and max; in the panel you tweak what it `follows` (`level`, `bass`, `mid`, `treble` or `onset`), its `mode` (`add` adds amount × signal, `times` multiplies by 1 + amount × signal, `to` moves toward the amount), `amount`, `attack` and `release`. Its readout shows its push as the sound plays. The slider keeps showing your value, which is what gets saved.
- **A sound plays on its own or in a journey.** Its Play button (or `playSound(name)`, until `stopSound(name)`) loops it over whatever is on screen. A journey plays the sounds it lists from `from` to `to` seconds, takes over one that was playing on its own, and leaves it stopped. A keyframe can set `Sounds/<name>/strength` to fade a sound in or out; it can't set anything else under Sounds, and a modifier can't target Sounds at all. Pause holds everything, sounds included.
- **One clock.** While sound plays, time follows the audio clock, so the picture keeps up with what you hear.
- **Renders.** For a frame-exact export, make the panel with `hidden: true` (it saves nothing), `cue(name)` the journey, call `at(i / fps)` for each frame, and `mix({ seconds, sampleRate? })` for the soundtrack: an `AudioBuffer` with every sound mixed in at its strength. `at()` starts exactly on the first keyframe, without the fade-in.
- **Analysis without a panel.** `loadAudio(source, { sampleRate? })` from `vippa/audio` loads and analyses a track without playing it. It resolves to its `buffer`, `duration`, `name` and `onsets`, and `at(t)` gives its `level`, `bass`, `mid` and `treble` at `t` seconds, each 0–1.
- **Copy.** While `live()` is in use, the panel's Copy groups the values by where they belong: the scene and your changes over it, each sound's changed settings, and a paused journey's trial values with the moment and keyframe they are near.
- **Sections.** `live(panel, def, { open: { journeys: false } })` starts a section closed; all start open by default. `live().sections` gives the Journeys, Scenes and Sounds sections it made as folders, to open, close or remove like your own.
- **Size.** A piece without sounds bundles no audio code: `vippa/live` never imports `vippa/audio`.

### Toolbar

`toolbar(panel, { pause?, fullscreen?, hide? })` adds a row of buttons under the panel title, above everything else, in a section with no heading. Each button shows only when its option is given:

- **Pause.** `pause: (paused) => …` is called with `true` to pause and `false` to play, since only your loop can stop itself. Space toggles it too, except while typing in a field. A journey that was playing pauses with it and resumes on Play.
- **Fullscreen.** `fullscreen: true` toggles fullscreen for the page. The button doesn't show where the browser has no fullscreen (iPhone Safari).
- **Hide.** `hide: true` hides the whole panel, title included, and turns into Show. Hovering where the title was shows the panel while the pointer stays; Show, or a click or tap on the title, brings it back. Remembered for the page.

It returns `{ element, paused, pause(flag?), dispose() }`.

### Pad

`pad(parent, obj, { title?, open?, icon?, key?, options? })` adds a section at the top of the panel, under the toolbar, with a square that moves two numbers at once, one across and one up and down, with the origin in the middle. Two menus pick which:

```ts
const settings = { speed: 1, twist: 3, pad: { x: 'Field/speed', y: 'Field/twist', mouse: false } };

const field = folder(p, 'Field');
number(field, settings, 'speed', { min: 0, max: 5 });
number(field, settings, 'twist', { min: -8, max: 8 });
pad(p, settings.pad);
```

- **The axes.** Each runs from its control's `min` to its `max`, so the origin is the middle of the range, and values land on the control's steps. The menus offer every `number` in `parent` with both a `min` and a `max`, also those added later, or only the paths in `options`. `obj.x` and `obj.y` hold the paths, relative to `parent`; `''` is none.
- **Moving it.** Drag in the square, with Shift to keep to one axis, or focus it and use the arrow keys (Shift ×10). Moving it counts as an edit of the two controls, so their callbacks fire and `persist` saves them, and the square follows when they change some other way.
- **Follow mouse.** With `obj.mouse` on (the button after the menus), the pointer's place in the window sets the two values, with the origin in the middle of the window. It holds still while the pointer is over a panel, so you can switch it off with the values you found, and a click anywhere on the page locks them too. Until then they are drawn but not saved.

It returns the section, a folder.

### Search

`search(panel)` adds a search field under the panel title, for panels with many controls. It filters rows by label, property name and the titles of the folders around them; every word must match, so "physics drag" finds `drag` in the Physics folder. Folders with matches open while you search and go back to how they were when you clear it. Escape clears the field.

### Icons

`panel` and `folder` take an `icon`: any element, shown before the title. `icon(node)` from `vippa/icon` draws a 14px one, in the muted text color, from the format of [Lucide](https://lucide.dev), so any of its icons works as it is, and your bundle holds only the icons you import:

```ts
import { folder } from 'vippa';
import { icon } from 'vippa/icon';
import { Sun, Waves } from 'lucide';

folder(p, 'Motion', { icon: icon(Waves) });
folder(p, 'Light', { icon: icon(Sun) });
```

An icon there is a list of `[tag, attributes]` pairs in a 24×24 box, drawn with a 2px stroke in the muted text color, so you can also write your own. Install `lucide` yourself; vippa doesn't depend on it. `icon()` returns one element, so passing the same one to two folders moves it to the second: call `icon()` once per folder.

### Frame rate

`fps(parent, { label?, open?, icon?, gpu?, memory?, target? })` adds its own collapsible section (titled "Performance" by default). It shows a graph against the display's frame budget (dashed; 8.33 ms at 120 Hz), drawn in the warning color where it goes above, over an FPS bar: the current rate, where a full bar is the display's rate, with lines at the lowest, average and highest rate of the last 30 seconds (the bar's tooltip gives them). The rate turns the warning color while frames are being dropped. In Chromium-based browsers a MEM bar shows the JavaScript heap: used, against what the browser has reserved, so it drops at each garbage collection (its tooltip gives the limit). Other browsers don't report it, and GPU memory (textures, buffers) isn't readable from WebGPU or WebGL. The heap doesn't count WebAssembly memory: pass yours as `memory` (a `WebAssembly.Memory`) and the bar adds it, in a lighter shade, in every browser. Until your app reports timings, the graph shows the slowest gap between frames, which sits on the budget line while frames come on time. It counts the browser's animation frames. If your app renders only some frames, call `tick()` on the returned monitor once per rendered frame, and it counts those instead. If it aims for fewer frames a second than the display shows, such as 60 on a 120 Hz screen, pass `target: () => 60`, and the budget and the full FPS bar are the target's. It is asked twice a second, so the target can change; `undefined` means the display's rate.

To see where a frame's time goes, report it to the monitor. The graph then shows the work per frame, the slower of CPU and GPU time, since the two run side by side; how far it stays below the budget line is your headroom. Bars show the CPU and GPU time per frame as a share of the budget, and the GPU bar's tooltip splits it into compute and render.

With WebGPU, make a timer for your device, pass it as `gpu`, and give each pass you want timed the timer's `timestampWrites`:

```js
import { fps, webgpuTimer } from 'vippa';

const adapter = await navigator.gpu.requestAdapter();
const device = await adapter.requestDevice({
  // Ask for timestamp queries where the GPU has them.
  requiredFeatures: adapter.features.has('timestamp-query') ? ['timestamp-query'] : [],
});
const timer = webgpuTimer(device);
const monitor = fps(p, { gpu: timer });

function frame() {
  monitor.begin(); // CPU time, until end()
  const encoder = device.createCommandEncoder();
  const sim = encoder.beginComputePass({ timestampWrites: timer.timestampWrites('compute') });
  // …
  sim.end();
  const draw = encoder.beginRenderPass({
    colorAttachments: [/* … */],
    timestampWrites: timer.timestampWrites('render'),
  });
  // …
  draw.end();
  device.queue.submit([encoder.finish()]);
  monitor.end();
  requestAnimationFrame(frame);
}
```

`timestampWrites(phase)` returns `undefined` when the device wasn't created with `timestamp-query` (Firefox doesn't offer it yet), which times nothing, so the same code runs everywhere. It times up to 8 passes a frame; passes of one phase add up. Submit the passes in the same animation frame: the monitor resolves the queries on its next frame and reads them back without stalling, so results arrive a frame or two late. Chrome rounds timestamps to 100 µs unless WebGPU Developer Features is on in `chrome://flags`.

With WebGL2, make a timer for your context and wrap the work in `time()`:

```js
const timer = webglTimer(gl); // gl: your WebGL2 context
const monitor = fps(p, { gpu: timer });
function frame() {
  monitor.begin();
  timer.time('compute', () => simulate()); // GPU time, split into compute…
  timer.time('render', () => draw()); // …and render
  monitor.end();
  requestAnimationFrame(frame);
}
```

WebGL timing needs the `EXT_disjoint_timer_query_webgl2` extension; without it, or without a context, `time()` only runs the work. The monitor disposes its timer, and a page that uses one kind of timer doesn't bundle the other. Results arrive a few frames late and are dropped when the GPU reports a disjoint event.

With anything else, such as a wasm engine (wgpu, Dawn, Emscripten) that runs its own timestamp queries, read the times yourself and report them in ms. Reports of a phase in a frame add up:

```js
monitor.report('compute', simMs);
monitor.report('render', drawMs);
```

For an app that is all or partly wasm: `begin()` and `end()` time wasm on the main thread like any other code, so wrap the calls into it, or pass `begin`, `end` and `report` to the module as imports when its own loop drives the frames. Work in workers (wasm threads included) isn't timed; if a worker renders, call `tick()` for each frame it finishes.

A GPU timer gives elapsed time, not cost: a GPU that slows its clock when lightly loaded reports longer times, and one that overlaps a frame with the next (Apple's do) can report more time than a frame lasts. So what the monitor shows is capped by the time between frames, and the GPU bar's tooltip gives the timer's own values. CPU time covers only the work between `begin()` and `end()`, not the browser's own compositing.

### Colors

`color` accepts hex, named colors, `rgb()`, `hsl()`, `hwb()`, `0xRRGGBB` numbers and `{ r, g, b, a? }` objects. Pass more spaces to accept more notations: `lab`, `lch`, `oklab`, `oklch` and `displayP3`, or `allSpaces`. A value in a notation you didn't enable throws an error that names the space to pass.

Edits are written back in the value's own notation, mapped into sRGB or P3 when that notation can't hold the color. Objects are changed in place with linear-sRGB channels, so a three.js `material.color` works as it is. The picker has a square of saturation by brightness at the current hue (OKHSV, so it covers sRGB; P3 colors can be typed and are kept), plus one slider per OKLCH channel: lightness, chroma, hue and, for colors with alpha, alpha.

### Keyboard and styling

Key events from panel controls don't reach the page's bubble-phase listeners, except Tab, Escape, and Ctrl or Meta combinations from controls that aren't text fields. For capture-phase listeners, check `isFromPanel(event)`.

The panel is dark by default; set `--vippa-scheme: light`, or `light dark` to follow the system setting. Theme it with CSS variables on `:root` or on the host element: `--vippa-scheme`, `--vippa-bg`, `--vippa-fg`, `--vippa-muted`, `--vippa-accent`, `--vippa-warn` (the Performance section's warning color), `--vippa-input-bg`, `--vippa-border`, `--vippa-header-bg`, `--vippa-inset` (the background of an open folder's contents), `--vippa-radius`, `--vippa-font`, `--vippa-row-height`, `--vippa-width` and `--vippa-label-width`.

## Examples

[`examples/flow-field`](https://github.com/u840903/vippa/tree/main/examples/flow-field) is a full-screen WebGPU flow field with up to 250,000 particles, stepped by a compute shader and timed pass by pass in the Performance section, driven by a panel that uses every control bound to a value, `pad`, `toolbar`, `search`, `actions`, `fps`, `persist` and button shortcuts, with scenes, sounds and journeys from `live()`. Run `pnpm examples` and open the printed address in a browser with WebGPU; elsewhere the panel works without the picture.

## Development

Requires Node 22.18 or later and pnpm.

```sh
pnpm install
pnpm exec playwright install chromium firefox webkit
pnpm lint
pnpm typecheck
pnpm test              # browser tests in Chromium, Firefox and WebKit
pnpm build
pnpm size              # size budgets and tree-shaking fixtures
pnpm check:boundaries
pnpm check:pack        # installs the packed tarball into a scratch project
pnpm e2e               # example page test
pnpm examples          # examples on a local dev server
pnpm screenshot        # retakes docs/screenshot.jpg, the README image
```

CI runs the same checks on every push and pull request ([workflow](https://github.com/u840903/vippa/blob/main/.github/workflows/ci.yml)). To release, bump `version` in package.json, then push a matching tag (`git tag v0.1.0 && git push origin v0.1.0`); the [release workflow](https://github.com/u840903/vippa/blob/main/.github/workflows/release.yml) runs the checks and publishes to npm with provenance. After a change to `src/` or `examples/` lands on main, the [screenshot workflow](https://github.com/u840903/vippa/blob/main/.github/workflows/screenshot.yml) retakes the README image and commits it if it changed.

The design (written while the project was called reglage) is in [docs/designs](https://github.com/u840903/vippa/blob/main/docs/designs/time-to-create-a-new-project-this-is-a.md). Report issues on [GitHub](https://github.com/u840903/vippa/issues).

## Credits

Based on the idea of [dat.gui](https://github.com/dataarts/dat.gui) by Google Data Arts Team; no code is copied. Color conversion uses [culori](https://culorijs.org). The scenes' check icon is from [Lucide](https://lucide.dev) (ISC license). The flow-field example is inspired by Tyler Hobbs's essay [Flow Fields](https://www.tylerxhobbs.com/words/flow-fields).

## License

MIT. See [LICENSE](https://github.com/u840903/vippa/blob/main/LICENSE).
