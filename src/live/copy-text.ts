import { same, walk } from '../controls/state.js';
import type { ContainerInternals } from '../core/types.js';
import { type Compiled, isNum } from './compile.js';
import type { SceneSection } from './scenes.js';
import type { SoundView } from './sounds.js';

const fmt = (v: unknown): string =>
  isNum(v) ? String(Math.round(v * 1e4) / 1e4) : JSON.stringify(v);

/** A paused journey, with the values tried on it. */
interface Paused {
  readonly name: string;
  readonly c: Compiled;
  readonly t: number;
  readonly trial: ReadonlyMap<string, unknown>;
}

/** The controls that differ from the scene they match or were last set to, or from their start. */
function valuesText(section: ContainerInternals, scenes: SceneSection): string {
  const matching = scenes.matching();
  const scene = matching ?? scenes.chosen;
  const lines: string[] = [];
  for (const [path, e] of walk(section)) {
    if (path.startsWith('Sounds/')) continue;
    const ref = scene ? scenes.target(scene, path, e) : e.start;
    if (!same(e, ref)) lines.push(`  ${path}: ${fmt(e.read())}`);
  }
  let head = 'values';
  if (scene) head = matching && !lines.length ? `scene ${scene}` : `custom over scene ${scene}`;
  return `${head} (saved):\n${lines.join('\n') || '  (no changes)'}`;
}

/** What was tweaked in a sound: its strength and its modifiers' settings. */
function soundLines(view: SoundView): string[] {
  const lines: string[] = [];
  if (view.level.strength !== 1) lines.push(`  strength: ${fmt(view.level.strength)}`);
  view.mods.forEach((m, i) => {
    const d = view.defs[i];
    if (!d) return;
    const diffs = (['follows', 'mode', 'amount', 'attack', 'release'] as const)
      .filter((k) => m[k] !== d[k])
      .map((k) => `${k} ${fmt(d[k])} → ${fmt(m[k])}`);
    if (diffs.length) lines.push(`  → ${d.target}: ${diffs.join(', ')}`);
  });
  return lines;
}

/** The values tried on a paused journey, and the keyframe they come after. */
function trialText({ name, c, t, trial }: Paused): string {
  const mark = c.marks.findLast((m) => m.at <= t) ?? c.marks[0];
  const near = mark
    ? `, after the keyframe at ${fmt(mark.at)} s${mark.scene ? ` (${mark.scene})` : ''}`
    : '';
  const lines = [...trial].map(([path, v]) => `  ${path} ${fmt(c.value(path, t))} → ${fmt(v)}`);
  return `journey '${name}' at ${t.toFixed(1)} s${near} (trial):\n${lines.join('\n')}`;
}

/** What the panel's Copy puts on the clipboard: changed values, grouped by where they belong. */
export function copyText(
  section: ContainerInternals,
  scenes: SceneSection,
  sounds: ReadonlyMap<string, SoundView>,
  paused: Paused | null,
): string {
  const blocks = [valuesText(section, scenes)];
  for (const [name, view] of sounds) {
    const lines = soundLines(view);
    if (lines.length) blocks.push(`sound '${name}' (saved):\n${lines.join('\n')}`);
  }
  if (paused?.trial.size) blocks.push(trialText(paused));
  return blocks.join('\n');
}
