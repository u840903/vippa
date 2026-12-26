// Size and tree-shake check: bundles each fixture with culori included and measures gzip size.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { build, type Rolldown } from 'vite';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MARKERS = [
  'number',
  'text',
  'checkbox',
  'button',
  'select',
  'folder',
  'color',
  'fps',
  'search',
  'note',
  'pad',
  'scenes',
  'journeys',
];

interface Measure {
  raw: number;
  gzip: number;
  code: string;
}

async function measure(name: string): Promise<Measure> {
  const result = await build({
    configFile: false,
    logLevel: 'silent',
    root,
    build: {
      write: false,
      minify: true,
      modulePreload: false,
      rolldownOptions: {
        input: path.join(root, 'test/fixtures', `${name}.ts`),
        preserveEntrySignatures: 'exports-only',
      },
    },
  });
  const outputs = (Array.isArray(result) ? result : [result]) as Rolldown.RolldownOutput[];
  let raw = 0;
  let gzip = 0;
  let code = '';
  for (const out of outputs) {
    for (const chunk of out.output) {
      if (chunk.type !== 'chunk') continue;
      const buf = Buffer.from(chunk.code);
      raw += buf.length;
      gzip += gzipSync(buf, { level: 9 }).length;
      code += chunk.code;
    }
  }
  return { raw, gzip, code };
}

const names = [
  'empty',
  'panel-only',
  'panel-number',
  'basic',
  'color-all',
  'extras',
  'actions',
  'search',
  'live',
  'live-audio',
  'audio',
];
const results = new Map<string, Measure>();
for (const name of names) results.set(name, await measure(name));
const get = (name: string): Measure => results.get(name) as Measure;
/** Gzip bytes `name` adds over `base`. */
const over = (name: string, base: string): number => get(name).gzip - get(base).gzip;

console.table(names.map((name) => ({ fixture: name, bytes: get(name).raw, gzip: get(name).gzip })));

const failures: string[] = [];
/** Fails when the bundle `name` contains one of `words`, a sign that `what` came along. */
const forbid = (name: string, what: string, words: string[]): void => {
  for (const word of words) {
    if (get(name).code.includes(word)) failures.push(`${name} contains ${what} (${word})`);
  }
};
const CULORI = ['oklab', 'lrgb'];

if (get('empty').raw >= 100) failures.push(`empty is ${get('empty').raw} bytes, expected < 100`);

if (!get('panel-number').code.includes('/*rg:number*/'))
  failures.push('panel-number lacks the /*rg:number*/ marker');
for (const kind of MARKERS) {
  if (kind !== 'number') forbid('panel-number', `the ${kind} code`, [`/*rg:${kind}*/`]);
}
forbid('panel-number', 'the state functions', ['share the path']);
forbid('panel-number', 'culori code', CULORI);
forbid('panel-number', 'live()', ['which no control has']);
forbid('panel-number', 'the audio code', ['decodeAudioData']);
// A piece with journeys but no sound bundles no audio code. mix() renders through an
// OfflineAudioContext, which the browser provides; a live AudioContext or decoding means the audio
// code came along.
forbid('live', 'the audio code', ['decodeAudioData', 'new AudioContext']);
forbid('live', 'culori code', CULORI);
// fps() alone carries neither GPU timer.
forbid('extras', 'a GPU timer', ['timestamp-query', 'EXT_disjoint_timer_query']);

const extrasCost = over('extras', 'panel-number');
console.log(`fps and state cost over panel-number: ${extrasCost} B gzip (budget 4096)`);
console.log(
  `actions cost over panel-number: ${over('actions', 'panel-number')} B gzip (no budget)`,
);
console.log(`search cost over panel-number: ${over('search', 'panel-number')} B gzip (no budget)`);
// Guidelines only: printed, never failing the run.
const liveCost = over('live', 'panel-number');
console.log(`live() over panel-number: ${liveCost} B gzip (guideline 8704)`);
console.log(`sound() over live(): ${over('live-audio', 'live')} B gzip (guideline 3072)`);
console.log(`loadAudio core: ${over('audio', 'empty')} B gzip (guideline 2048)`);
if (extrasCost > 4096) failures.push(`fps and state add ${extrasCost} B gzip, budget 4096`);
const BASIC_BUDGET = 7168;
if (get('basic').gzip > BASIC_BUDGET)
  failures.push(`basic is ${get('basic').gzip} B gzip, budget ${BASIC_BUDGET}`);
const colorCost = over('color-all', 'panel-only');
const COLOR_BUDGET = 14080;
console.log(`color cost over panel: ${colorCost} B gzip (budget ${COLOR_BUDGET})`);
if (colorCost > COLOR_BUDGET)
  failures.push(`color adds ${colorCost} B gzip, budget ${COLOR_BUDGET}`);

if (failures.length > 0) {
  for (const f of failures) console.error(`FAIL: ${f}`);
  process.exit(1);
}
console.log('size: ok');
