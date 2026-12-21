# Controls, scenes, sounds and journeys: one model for vippa

*   **Author:** Jan K. Griffioen-Järfalk
*   **Status:** Implemented in 0.6.0 (see D54 in DECISIONS.md for what was decided while building)
*   **Brief:** [live-brief.md](live-brief.md)
*   **Date:** 2026-12-19

--------------------------------------------------------------------------------

## Overview

vippa is a panel for tweaking values live in the browser. It is built by one
author for their own generative pieces, and it has to make sense to anyone who
reads its README.

Over the last weeks it grew four overlapping ways to change values over time:
`sequence()` with `transport()`, `states()`, the playlist's timed tracks, and
the classic `audio()` section. The flow-field example added a fifth: journeys
that borrow a silent WAV file as their clock, plus sound layers with
modifiers. Each was added for one need, and none of them knows about the
others.

This design replaces all of them with four ideas:

*   **Controls** hold values.
*   **Scenes** are named sets of control values.
*   **Sounds** are named audio sources, each with modifiers that push controls
    as the sound plays.
*   **Journeys** are finite timelines that move from scene to scene and play
    sounds along the way.

Code (written with AI) decides which of these exist. The panel only changes
their values, and Copy carries changes back to code (D53).

## The Problem

**One word has several meanings.**

*   "Scene" means a set of values in `scenes()`, a timed audio track in
    `playlist()` (`{ source, before, after }`), and a voice line with its action
    in creation 062.
*   The things that play are called track, sound, source and layer.
*   The panel sections are called "Music", "Journeys" and "Audio". The
    example's "Audio" section is not `audio()`.

**There are three players for values over time, and none knows the others.**

*   `transport()` plays one sequence on the wall clock.
*   `states()` switches named sequences from code.
*   `playlist()` plus about 20 lines of glue per piece plays journeys on the
    audio clock. A journey with no sound still needs the audio code, because
    the silent WAV is its clock.

**Several writers fight over one control, and nothing decides who wins.**

*   The panel, a scene click, a journey's keyframes, sound modifiers and a
    state can all write `Field/twist`.
*   The order of calls in each piece's frame loop decides the result.
*   Clicking a scene during a journey is undefined.

**Saving is wrong as soon as a sound plays freely.**

*   Every control stores one value, `obj[key]`. Saving, Copy, Reset and the
    scene check marks all read it.
*   The prototype's modifiers write the pushed value into it and write the old
    value back at the next frame.
*   With a sound playing over a custom scene, saving would store pushed
    numbers, Copy would hand the author's AI pushed numbers, and the check
    marks would flicker.
*   A drag that lands between two frames is already lost today.

**Time is not one thing.**

*   There are three clocks today.
*   The prototype's modifiers fade by the time between frames.
*   So the same moment gives different numbers when played, scrubbed or
    rendered, which breaks the README's promise that they agree.
*   Renders have no sound.

**The proposed solution:**

*   Separate what you set (the base) from what is drawn (the output).
*   Give journeys sole ownership of time while they play.
*   Make sounds named things that can play on their own or inside a journey.
*   Delete the overlapping players.

The Technical Plan describes how.

## Goals

*   **One vocabulary.** README, code, types and panel use control, scene,
    sound, modifier and journey, each with one meaning. "Track", "layer" and
    "signal" leave the public API and docs. The README explains the model in
    one short table and a few sentences.
*   **Your object holds what you set.**
    *   The bound object (`obj[key]`) holds only values the user or code set.
    *   Saving, Copy, Reset, check marks, `listen()` and `onChange` read only
        it.
    *   A piece that uses sounds or journeys reads what to draw from
        `frame()`. vippa computes that every frame and never writes it back.
    *   A panel without sounds or journeys works exactly as today.
*   **A sound over a custom scene.**
    *   The author picks a scene, tweaks values, starts a sound, and keeps
        tweaking while the sound's modifiers push the picture.
    *   Each modifier shows its live push ("→ Field/twist +1.4").
    *   The slider keeps showing the value the author set.
*   **Journeys that can be watched and tuned.**
    *   A journey starts by fading in from the current picture, over `enter`
        seconds.
    *   While it plays, it locks the controls it drives.
    *   While paused, the author can try values. Copy takes them with their
        journey address, and Play drops them.
    *   It ends exactly where it ended. Nothing jumps and nothing is saved.
    *   An interruption counts as an end at that moment.
*   **One clock.**
    *   The same moment gives the same numbers, whether played, scrubbed or
        rendered.
    *   While sound plays, live time follows the audio clock.
    *   A render steps time and gets the journey's sound mixed into the video
        file.
*   **Saving only what the user changed.**
    *   Only controls the user clicked or dragged are saved.
    *   A scene click saves every value the scene sets.
    *   Values set by a journey, its end or code are never saved.
*   **Fewer APIs.** Delete these, and update the docs, examples and tests:
    *   `states()`, `stateButtons()` and `transport()`;
    *   the playlist's timed tracks;
    *   effects, triggers and generators;
    *   the classic `audio()` section;
    *   the deprecated `presets()`.
*   **Size stays checked.**
    *   A piece that uses only the panel bundles none of the scene, sound or
        journey code.
    *   A piece that uses journeys without sound bundles no audio code.
    *   The size guidelines in `scripts/size.ts` are re-set to what the
        rewrite measures.

## Non-Goals

*   **Fitting creation 062.** 062 adapts to the model, or keeps its own code.
    Liv's lines, her ribbon echo and her syllable ripple are 062's business.
*   **More than one journey at a time,** and queues of journeys.
*   **Exit transitions.** Only the incoming journey owns a transition. (Looping
    journeys were a non-goal too, until D58.)
*   **A journey changing a sound's modifiers.** Different reactions are
    different named sounds.
*   **Building or rewiring in the panel** (D53). There are no buttons to add
    modifiers or keyframes, and no target drop-down.
*   **Editable timelines in the panel.**
*   **Keeping tweaks tried while paused after Play.**
*   **Sounds acting on sounds.** No modifier targets `Sounds/`, and there is no
    ducking.
*   **The microphone.** It leaves with the classic `audio()` section and may
    return later as a source.
*   **A slider mark for the pushed value.** The modifier's readout covers it
    in the first version.
*   **Keeping old APIs working.** vippa is before 1.0. 062 pins `^0.5.0`, which
    a caret on 0.x does not raise to 0.6.0.

## Open Questions

*   **001-virrvarr:** it links vippa from the local checkout
    (`file:../../../reglage`) and calls `scenes()` from core. Deleting `scenes()`
    from core breaks it on its next install or build. Options: pin it to the
    published 0.5 before the change, or leave it broken (the art factory's rule
    is not to fix old creations unless asked).

## Critical User Journeys (CUJs)

### CUJ 1: A sound over a custom scene

*   **Given:** the flow-field example is open. Tide is picked. The author has
    changed Trails/width, so no scene is checked.
*   **When:** the author starts "Drums soft", whose modifier pushes
    Field/twist on each hit, raises its strength, drags Field/twist, presses
    Copy, then reloads the page.
*   **Then:**
    *   The picture twists on each drum hit.
    *   The twist slider stays where the author dragged it, and the modifier
        shows its live push.
    *   Copy gives the scene, the width and twist the author set, and the
        sound's settings, but none of the pushed values.
    *   After the reload, width, twist and strength are restored and no sound
        plays.

### CUJ 2: Watching and trying a journey

*   **Given:** the flow-field example, no journey playing.
*   **When:** the author plays "Smoke clears to tide", scrubs to 12 s, pauses,
    drags Field/twist, presses Copy, then presses Play and lets the journey
    end.
*   **Then:**
    *   The journey fades in from the current picture.
    *   Its driven sliders are greyed and move on their own while it plays.
    *   While paused, the dragged value shows in the picture and on the slider.
    *   Copy gives "journey 'Smoke clears to tide' at 12.0 s, near the keyframe
        at 10 s (Tide): Field/twist 2.1 → 4".
    *   Play drops the tried value.
    *   At the end the picture stays exactly as it was. Tide is checked if the
        result matches it, otherwise custom.
    *   A reload restores the author's own values from before the journey.

### CUJ 3: Code drives a piece through journeys

*   **Given:** a piece whose code defines the scenes Black, Idle and Listening,
    and a journey "wake" from Black to Idle to Listening.
*   **When:** the page loads, code sets Idle quietly, then calls
    `play('wake')`. Partway through, code starts another journey.
*   **Then:**
    *   Setting Idle saves nothing and doesn't move Reset.
    *   "wake" fades in from Idle.
    *   The interruption ends "wake" where it is, its sounds fade out without a
        click, and the new journey fades in from there.
    *   Nothing the journeys set is saved.

### CUJ 4: A render with sound

*   **Given:** a creation that uses journeys and sounds, and `tools/render.mjs`.
*   **When:** the author runs
    `node tools/render.mjs creations/NNN-slug --seed 7 --seconds 24`.
*   **Then:**
    *   The page waits until every sound is loaded.
    *   It steps time exactly (`at(i/fps)`), faster than real time.
    *   It mixes every sound the journey plays, at the right times and
        strengths, into the MP4's audio track.
    *   Each frame matches what live playback shows at the same moment.

## Technical Plan (Architecture)

### Shape: one driver

A piece that wants scenes, sounds or journeys calls one function, `live()`, and
passes plain definitions. `live()` builds the panel sections, owns time, and
combines every layer in one fixed order. `scenes()` leaves the core and lives
only inside `live()` (author's choice: one way to have scenes).

```ts
import { panel } from 'vippa';
import { live } from 'vippa/live';
import { fileSource, sound } from 'vippa/audio';

const p = panel({ title: 'Flow field' });
number(folder(p, 'Field'), params, 'twist', { min: 0, max: 8 });
// …other controls, bound to `params` as today

const l = live(p, {
  scenes: {
    Smoke: { description: 'Gray swirls…', values: { 'Field/twist': 1, … } },
    Tide:  { description: 'Wide currents…', values: { … } },
  },
  sounds: {
    'Drums soft': sound(fileSource('drums.mp3'), {
      modifiers: [{ target: 'Field/twist', follows: 'onset', mode: 'add',
                    amount: 1, attack: 0.01, release: 0.3 }],
    }),
  },
  journeys: {
    'Smoke clears to tide': {
      description: 'Gray swirls thin out…',
      seconds: 24,
      enter: 1,
      keyframes: [{ at: 0, scene: 'Smoke' }, { at: 10, scene: 'Tide', fade: 8 }],
      sounds: [{ sound: 'Drums soft', from: 8, to: 20 }],
    },
  },
}, { key: 'flow-field' });

await l.ready();                 // every sound loaded and analysed

function draw(dt) {
  const f = l.frame(dt);         // advance time, combine the layers
  const v = f.of(params);        // what to draw, shaped like `params`
  render(v);
  if (f.changed.includes('General/particles')) respawn();
}
```

A piece without sounds or journeys may skip `frame()`: with nothing playing,
`f.of(params)` equals `params`.

### Entry points and what each bundles

| Entry | Contains | Bundles audio code? |
| --- | --- | --- |
| `vippa` (core) | `panel`, controls, `folder`, `actions`, `search`, `fps`, saving | No |
| `vippa/live` (new; replaces `vippa/sequence`) | `live()`, scene, journey and keyframe definitions, the driver, the clock, Copy grouping | No |
| `vippa/audio` | `sound()`, `fileSource()`, `loadAudio()`, the audio engine, analysis, offline mix | Yes |
| `vippa/color`, `vippa/icon` | unchanged | No |

`vippa/live` talks to sounds only through a small interface (`SoundPort`,
below). It never imports `vippa/audio`. A piece without sounds bundles no audio
code. `scripts/boundaries.ts` enforces it: `src/live/` must not import
`src/audio/`.

### The four values of a control

Each control the driver knows has up to four values. Only the first lives in
the bound object.

| Value | Written by | Lives in | Saved | Read by |
| --- | --- | --- | --- | --- |
| **Base** | the user (drag, click), a scene, code (`set`), a journey's end | `obj[key]` | only what the user committed | slider (when not driven), saving, Copy, Reset, check marks, `listen()`, `onChange` |
| **Journey** | the playing journey, for the paths its keyframes name | the driver | never | `frame()`, the driven slider's display |
| **Trial** | the user, only while a journey is paused, only on driven paths | the driver | never; dropped on Play, seek, stop | `frame()`, the slider's display, Copy |
| **Output** | `frame()` only | `f.of(obj)`, a reused mirror object | never | the piece's drawing code |

### Order inside `frame(dt)`

1. **Advance time.**
   * While a journey plays, journey time advances.
     * **Live, with sound playing:** time follows the audio clock. On play it
       is mapped once to the audio context's time.
     * **Otherwise:** time advances by `dt`.
     * **A render:** never uses the audio clock. It calls `at(t)` instead.
   * Each free sound has its own playhead, which loops.
   * A second call in the same animation frame does not advance time again.
2. **End.** If journey time has reached the journey's length, apply the end
   rule (below) and release the locks.
3. **Value before modifiers, per control.**
   * **A driven control:** its trial value. Otherwise, during the first
     `enter` seconds, a fade from the snapshot taken at play start to the
     journey's value at t. Otherwise, the journey's value at t.
   * **Any other control:** its base.
4. **Strength per sound:** the value from step 3 of `Sounds/<name>/strength`.
   Modifiers never push it.
5. **Signals.** Each playing sound's analysis is read at its playhead. A
   modifier's envelope is a pure function of time:
   * **onset:** the strongest past onset, decayed by `release`;
   * **level and bands:** followed with `attack` and `release` over a
     lookback of five times the longer of the two.

   A stopped sound's envelope keeps releasing from its stop time, so pushes
   fade out instead of dropping.
6. **Push** per modifier: strength × amount × envelope.
7. **Combine per target control:**
   1. multiply by every `times` push: v × Π(1 + pushᵢ);
   2. add every `add` push;
   3. apply each `to` push in definition order: v += (amount − v) × envelope × strength;
   4. clamp once to the control's own min and max.

   Each modifier's readout shows its share after the clamp.
8. **Volume:** each sound's gain follows its strength, as a short ramp so it
   doesn't crackle.
9. **Return** a reused `Frame`:
   * `of(obj)`: the output, shaped like the bound object;
   * `changed`: the paths whose output differs from the last frame;
   * `time`: the journey time, or null when no journey is loaded.

### Journeys: life cycle

```text
          play()                 pause()              play()
 Idle ───────────► Playing ◄──────────────► Paused ──────────┐
   ▲                 │  │                     │               │
   │   end of time   │  │ play(other), scene   │ seek          │
   └── Ended ◄───────┘  │ click, Reset, set()  ▼               │
                        └──────────► Interrupted (= Ended now) ◄┘
```

* **Play:** snapshot the current output for the paths the journey drives (the
  fade-in source). Lock those controls. Start the journey's sounds at their
  offsets.
* **Lock:**
  * a driven control is disabled and greyed;
  * it shows the journey's (or trial) value through a display-only override
    that never touches `obj[key]`, `onChange` or saving;
  * a drag in progress when a lock starts ends at that moment.
* **Pause:** time and every sound stop, free sounds included. Dragging a
  driven control writes its trial value.
* **Seek:** time jumps, trial values are dropped, and nothing fires.
* **End, or interruption:**
  * every driven control's base becomes its final output before modifiers,
    unsaved;
  * locks release;
  * the journey's sounds stop, fading out over 50 ms;
  * the check mark follows by matching: a scene is checked only if every value
    it sets equals the base.
* **`enter`:** seconds per journey, default 0.5, 0 cuts. The fade runs during
  the journey's first `enter` seconds, so the journey's length doesn't change.
  Renders skip it, so a render starts exactly at the journey's first keyframe.
* **Code:**
  * `l.play(name)` returns a promise that resolves once the journey's sounds
    have loaded and it has started. It wins over a user's pause, whose trial
    values are dropped.
  * `l.set(scene)` sets the base quietly: nothing is saved and Reset doesn't
    move.

### Sounds

* **`sound(source, { modifiers })`** (in `vippa/audio`) returns a definition
  that implements `SoundPort`:
  * `load(): Promise<void>`;
  * `duration`;
  * `envelope(follows, attack, release, t)`;
  * `onsets`;
  * `start(at, when)`, `stop(fade)`, `gain(value)`;
  * `mix(ctx, from, to, offset, gains)` for renders.
* **The engine:**
  * one shared AudioContext, and any number of sounds playing at once;
  * decoded audio and its analysis are cached by source address, so "Drums
    soft" and "Drums hard" on one file decode it once;
  * every named sound loads when `live()` is called, and `ready()` waits for
    all of them.
* **Panel:** a Sounds section with one folder per sound. Each has:
  * a play/stop toggle (an action: not saved, not in scenes);
  * a `strength` control from 0 to 1, default 1;
  * one group per modifier, labelled with its fixed target ("→ Field/twist"),
    holding `follows`, `mode`, `amount`, `attack` and `release` as ordinary
    controls with a live readout of its push. The readout sits outside the
    saved and copied values.
* **Folder keys** never contain "/". A modifier's key is its index and its
  target with "/" replaced by "·", for example
  `Sounds/Drums soft/1 Field·twist/amount`.
* **The fence:** `live()` throws, naming the culprit, if:
  * a modifier targets anything under `Sounds/`;
  * a modifier targets a control that isn't a number with a min and max;
  * a scene or keyframe names anything under `Sounds/` other than
    `<name>/strength`;
  * a journey names an unknown scene, sound or control.
* **`l.signal(name)`** returns a sound's current level, bass, mid, treble and
  onset (0–1), without strength or modifiers, for pieces that react in their
  own code.

### Saving

* **What is stored:** `persist` keeps a map of stored values and writes only
  the paths the user committed: a drag or edit's finish, or a scene click,
  which commits every path the scene names even when the value didn't change.
* **What never writes the store:** journey ends, `set()` and code writes.
* **The stored scene key** is written only by a scene click.
* **`entry.base` is renamed `entry.home`** (the Reset target), so "base" means
  only the first layer.

### Copy

Copy produces one block per destination, each labelled saved or trial:

```text
custom over scene Tide (saved):
  Trails/width: 1.2
sound 'Drums soft' (saved):
  → Field/twist: amount 1 → 2.5, release 0.3
journey 'Smoke clears to tide' at 12.0 s, near the keyframe at 10 s (Tide) (trial):
  Field/twist 2.1 → 4
```

### Fades of values that aren't numbers

These take the answer from today's `sequence()`, which a design test already
covers:
* **Strings, booleans, selects and colours** switch when the keyframe that sets
  them arrives.
* **Numbers** fade.
* **`cut`** stays: numbers listed in a journey's `cut` jump on arrival, like
  flow-field's particle count.
* **Colours don't fade** in this version, which keeps culori out of
  `vippa/live`.

### Renders

* **Setup:** with `?render`, a piece builds its panel with
  `panel({ hidden: true })`. The controls exist and hold values, but nothing is
  shown and nothing is saved or restored.
* **Frames:** the page awaits `l.ready()`, then, for each frame i:
  1. `l.at(i / fps)`;
  2. draw `f.of(params)`;
  3. encode the frame.
* **Sound:** `l.mix({ seconds, sampleRate: 48000 })` renders every sound the
  journey played into an AudioBuffer through an OfflineAudioContext, at their
  offsets and with their per-frame strength as linear gain ramps. mediabunny
  encodes it as AAC, or as Opus if AAC isn't available; with neither, the
  render fails with a clear message.
* **Length:** `factoryRender` resolves with `{ frames, seconds }`.
  `tools/render.mjs --seconds` defaults to the journey's length. A mismatch
  prints a warning, and past the end the render holds the last frame.
* **Matching live playback:** generated sounds in the example take a seed, so
  live and render onsets match.

### What is deleted

* `states()`, `stateButtons()`, `transport()` and `sequence()`'s public form
  (its keyframe compiler stays, internal to `vippa/live`).
* `fromPanel` and `fromObject` (internal).
* The playlist's timed tracks (`AudioScene`, negative time, `before` and
  `after`), and `playlist()` itself: the Journeys section replaces it.
* Effects, triggers and generators.
* The classic `audio()` section and its microphone.
* The deprecated `presets()`.
* The flow-field example's `journeys.ts` glue, its silent WAV and
  `modifiers.ts`.

### Data flow

```text
 user drag/click ──► base (obj[key]) ──► persist (committed paths only)
 scene click ─────►       │                         Copy ◄── base + trial + journey address
 l.set(scene) ────►       │
 journey end ─────►       │
                          ▼
 journey keyframes ─► journey layer ─┐
 trial (paused) ─────────────────────┤──► value before modifiers ──┐
                                     │                             │
 sounds ─► envelopes(t) ─► pushes ───┴──────────────────────────► combine + clamp ─► f.of(obj) ─► piece draws
             ▲                                                                     │
 clock: audio (live) / dt / at(t) (render)                                          └─► changed[]

## Alternatives Considered

### Separate builders, composed (`scenes()`, `sounds()`, `journeys()`)

*   **Pros:** close to today's API, and each builder is small.
*   **Cons:**
    *   A piece with free sounds but no journeys needs a second driver
        (`sounds.frame()`). With both present, two objects can advance time,
        and the README must say which one wins.
    *   The evaluation order is split across builders.
*   **Reason for Rejection:** Rejected by author: one driver keeps one `frame()`
    and one evaluation order.

### A core driver that parts plug into (`drive(p)` plus registered layers)

*   **Pros:** each part stays its own import, and there is one `frame()`.
*   **Cons:** it needs a plug-in interface (layers with an order) that can grow
    into a general extension point nobody asked for.
*   **Reason for Rejection:** Rejected by author in favour of one driver with
    plain definitions passed in.

### Keeping `scenes()` in core beside `live()`

*   **Pros:** plain pieces (001-virrvarr) keep working, and core keeps
    presets.
*   **Cons:**
    *   Scenes would be explained twice in the README.
    *   A piece moving to `live()` would rewrite its setup.
    *   The two forms can drift apart.
*   **Reason for Rejection:** Rejected by author: one way to have scenes.

### The bound object holds the output; vippa keeps the base aside

*   **Pros:** drawing code doesn't change, and "bind an object, read the same
    object" stays true.
*   **Cons:**
    *   vippa would overwrite the object every frame, clashing with values the
        piece writes itself (a seed, a palette).
    *   Every read path (saving, Copy, Reset, check marks, `listen()`,
        `onChange`) would have to be redirected to a hidden store. A path missed
        brings back the saving bug.
*   **Reason for Rejection:** Rejected by author: one writer per place. A piece
    using sounds or journeys reads `f.of(obj)`.

### Not locking at all ("layers, not locks")

*   **Pros:** no special playing mode, no restoring, and the author can tweak
    while watching, like touch automation in music software.
*   **Cons:**
    *   A drag on a driven control must take it from the journey for the rest
        of the play.
    *   That takeover would have to be explained, kept or dropped at the end,
        and shown on the slider.
*   **Reason for Rejection:** Rejected by author: locks are one sentence ("a
    playing journey drives its controls; pause to tweak"), and journeys are
    finite and short. The trial value exists only while paused and is never
    saved.

### Pausing hands the journey's values over as ordinary values

*   **Pros:** no trial layer, and tweaking and Copy work as always.
*   **Cons:**
    *   With per-control saving, a value tried while paused would be saved as
        a setting.
    *   Copy would lose the journey moment it came from.
*   **Reason for Rejection:** Rejected by author in favour of a trial value
    that is drawn and copied, never saved.

### Locking every control the moment anything plays

*   **Pros:** the simplest rule.
*   **Cons:** a free sound could never play over a custom scene while the
    author tweaks.
*   **Reason for Rejection:** Rejected by author: a sound must play over a
    scene while the author keeps tweaking. Only a journey locks, and only the
    controls it drives.

### Sounds and modifiers defined inside each journey, or overridden by it

*   **Pros:** each journey can tune how a sound reacts for its own stretch.
*   **Cons:**
    *   The same name means different reactions in different journeys.
    *   Copy has no single home for a modifier.
*   **Reason for Rejection:** Rejected by author: sounds are named once and
    referred to. Different reactions are different named sounds.

### Looping journeys (idle as a journey) and `exit` transitions

*   **Pros:** hand-shaped loops as keyframes, and departures with their own
    character.
*   **Cons:**
    *   An endless journey locks its controls forever.
    *   Two owners per transition need a rule for who wins.
*   **Reason for Rejection:** Rejected by author: anything that repeats is a
    scene moved by the piece's code. Only the incoming journey owns a
    transition, and a departure with character is its own short journey.

### Grabbing a slider during a journey stops it (one control or all)

*   **Pros:** familiar from Scenes, where a tweak means "custom".
*   **Cons:** watching and tweaking would end the journey the author wants to
    watch.
*   **Reason for Rejection:** Rejected by author in favour of pause, tweak,
    Copy.

### A journey's end sets the base to its last scene

*   **Pros:** a journey always leaves a named scene checked.
*   **Cons:** values beyond the scene (Tide plus wind) snap back at the last
    frame.
*   **Reason for Rejection:** Rejected by author: a journey ends exactly where
    it ended, and a scene is checked only if it matches.

### An interrupted journey leaves nothing behind

*   **Pros:** the incoming fade covers every path from one source.
*   **Cons:** values the outgoing journey drove drift back to the user's values
    during the fade.
*   **Reason for Rejection:** Rejected by author: an interruption counts as an
    end at that moment.

### Session-edited scenes while a journey sits on a keyframe (for tuning Liv)

*   **Pros:** a scene could be tuned in context, mid-journey.
*   **Cons:** a fifth kind of value, added for one piece.
*   **Reason for Rejection:** Rejected by author: 062 doesn't shape vippa. A
    scene is tuned by picking it and playing a sound over it.

### Keyframes timed from a sound's end

*   **Pros:** voice lines of unknown length fit in one journey.
*   **Cons:** a journey's length is unknown until its sounds load. That spreads
    into the play bar, `play()` and the render length.
*   **Reason for Rejection:** Rejected by author: journeys have a fixed length.
    062 builds its journeys once its files have loaded.

### A modifier's target chosen in the panel

*   **Pros:** the quickest experiment ("what if this moved heading?").
*   **Cons:**
    *   It is rewiring in the panel (D53).
    *   An amount means nothing on another control's range.
    *   Copy would disguise a rewiring as a value change.
*   **Reason for Rejection:** Rejected by author: the target is fixed in code.
    To compare targets, define two named sounds.

### Scene values that multiply, or scenes over a plain object (for 062's states)

*   **Pros:** 062's factors and its shape keys would fit without new controls.
*   **Cons:**
    *   Multiplying adds a mode to every scene value and makes check marks
        fuzzy.
    *   A plain object has no sliders, so there is nothing to tweak or Copy.
*   **Reason for Rejection:** Rejected by author: 062 moves its states into a
    "Form" folder of real controls (062's business, outside this design).

### Keeping effects, triggers and the classic `audio()` section with its microphone

*   **Pros:**
    *   One-off effects (062's knot flash).
    *   Dropping a file on the panel.
    *   Live microphone input.
*   **Cons:**
    *   Each is another concept to explain, with one user each.
    *   Dropping files adds structure in the panel (D53).
*   **Reason for Rejection:** Rejected by author: deleted. The microphone may
    return later as a source.
