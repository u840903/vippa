import { button } from '../controls/button.js';
import { folder } from '../controls/folder.js';
import { note } from '../controls/note.js';
import { number } from '../controls/number.js';
import { select } from '../controls/select.js';
import type { Folder, Panel } from '../core/types.js';
import type { Follow, Mode, Modifier, Sound } from './types.js';

const FOLLOWS: Follow[] = ['level', 'bass', 'mid', 'treble', 'onset'];
const MODES: Mode[] = ['add', 'times', 'to'];

/** A modifier's tweakable settings, bound to its controls. */
export interface ModSettings {
  follows: Follow;
  mode: Mode;
  amount: number;
  attack: number;
  release: number;
}

export interface SoundView {
  /** Bound to `Sounds/<name>/strength`. */
  readonly level: { strength: number };
  readonly mods: ModSettings[];
  /** The modifiers as defined, for Copy. */
  readonly defs: readonly Required<Modifier>[];
  /** Shows modifier `i`'s push. */
  say(i: number, text: string): void;
  /** Shows whether it plays on its own. */
  playing(flag: boolean): void;
}

/** The folder key of modifier `i`: its number and target, `/` shown as `·`. */
export const modKey = (i: number, target: string): string =>
  `${i + 1} ${target.replaceAll('/', '·')}`;

/**
 * The Sounds section: one folder per sound, with a play/stop button (an action, never saved),
 * its strength, and one folder per modifier labelled with its target, holding the settings that
 * can be tweaked and a readout of its push.
 */
export function soundSection(
  panel: Panel,
  sounds: Record<string, Sound>,
  look: { icon?: Element; open?: boolean },
  toggle: (name: string) => void,
): { box: Folder | null; views: Map<string, SoundView> } {
  const views = new Map<string, SoundView>();
  const names = Object.keys(sounds);
  if (!names.length) return { box: null, views };
  const box = folder(panel, 'Sounds', look);
  for (const name of names) {
    const def = sounds[name] as Sound;
    const f: Folder = folder(box, name, { open: false });
    const act = { play: () => toggle(name) };
    const play = button(f, act, 'play', { label: 'Play' });
    const label = play.element.querySelector('.rg-btn')?.firstChild as Text | null;
    const level = { strength: 1 };
    number(f, level, 'strength', { min: 0, max: 1, step: 0.01 });
    const defs = def.modifiers.map((m) => ({ attack: 0.01, release: 0.3, ...m }));
    const mods: ModSettings[] = [];
    const notes = defs.map((m, i) => {
      const g = folder(f, modKey(i, m.target), { open: false });
      const s: ModSettings = {
        follows: m.follows,
        mode: m.mode,
        amount: m.amount,
        attack: m.attack,
        release: m.release,
      };
      mods.push(s);
      select(g, s, 'follows', { options: FOLLOWS });
      select(g, s, 'mode', { options: MODES });
      number(g, s, 'amount', { step: 0.01 });
      number(g, s, 'attack', { min: 0, max: 2, step: 0.01 });
      number(g, s, 'release', { min: 0, max: 4, step: 0.01 });
      return note(g, `→ ${m.target}`);
    });
    views.set(name, {
      level,
      mods,
      defs,
      say: (i, text) => notes[i]?.set(text),
      playing(flag) {
        if (label) label.data = flag ? 'Stop' : 'Play';
      },
    });
  }
  return { box, views };
}
