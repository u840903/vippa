# Decisions made by verk

Choices made without the user while designing and building
[docs/designs/time-to-create-a-new-project-this-is-a.md](docs/designs/time-to-create-a-new-project-this-is-a.md). Review the `judgment`
entries first.

## D1: What are the public function names?
*   **Phase / gate:** egm-draft step 3, Author Decides Architecture (public API)
*   **Options:** UI names (`panel`, `folder`, `number`, `text`, `checkbox`, `button`, `select`, `color`); value-type names (`number`, `string`, `boolean`, `fn`, `options`, `color`); `add*` prefix (`addNumber` ...)
*   **Chosen:** UI names
*   **Source:** judgment
*   **Why:** `string` and `boolean` as identifiers read like types, and an `add` prefix suggests methods. UI names say what appears on screen.

## D2: How do number defaults (step, precision, bounds) work?
*   **Phase / gate:** egm-draft step 3, control behavior (brief M9)
*   **Options:** infer step from the initial value as dat.gui did; fixed defaults from bounds; require `step` always
*   **Chosen:** With both `min` and `max`: a slider plus a number box, and the default step is `(max - min) / 100`. Otherwise: a draggable number box, and the default step is 1 for an integer initial value, else 0.01. Values are rounded to the step and clamped to whichever bounds are given. Shown precision is the step's decimals.
*   **Source:** judgment
*   **Why:** Deterministic, testable, and it removes float noise like 0.30000000000000004. Inferring from the initial value makes the step depend on data.

## D3: When do callbacks fire, and what happens when one throws?
*   **Phase / gate:** egm-draft step 3, callbacks (brief M3, decision 6)
*   **Options:** fire on user input only; fire on every value change including `set()` and `listen()`
*   **Chosen:** User input only. `set()`, `refresh()` and `listen()` never fire callbacks. An exception from a callback is caught and passed to `console.error` with a `[reglage]` prefix, and the other callbacks still run.
*   **Source:** judgment
*   **Why:** It prevents feedback loops between `listen()` and app code, which the reviewers flagged.

## D4: What options does `select` accept, and how does it match values?
*   **Phase / gate:** egm-draft step 3, control behavior (brief M9)
*   **Options:** array only; array or label-to-value record; equality by `===`, `Object.is` or deep equality
*   **Chosen:** A `readonly T[]` (label is `String(value)`) or a `Record<string, T>` (label is the key). Matching uses `Object.is`. A value not in the list shows no selection, with `selectedIndex = -1`.
*   **Source:** judgment
*   **Why:** It covers dat.gui's two forms, `Object.is` handles NaN, and nothing is invented for values not in the list.

## D5: How does `button` bind, and how does it handle async functions?
*   **Phase / gate:** egm-draft step 3, control behavior (brief M9)
*   **Options:** `(parent, obj, key)` like the other controls; `(parent, label, fn)`
*   **Chosen:** `(parent, obj, key, opts)`, calling `obj[key]` with `obj` as `this`. If it returns a promise, the button is disabled until the promise settles. A throw or a rejection goes to `console.error` with the `[reglage]` prefix.
*   **Source:** judgment
*   **Why:** It keeps one binding shape for every control, as brief decision 1 requires.

## D6: How do color notation, precision, alpha and typed input behave?
*   **Phase / gate:** egm-draft step 3, color format contract (brief B2, decision 2)
*   **Options:** the notation follows what the user last typed; the notation is fixed per control from the initial value
*   **Chosen:** The notation is fixed from the initial value. An untouched value is returned byte for byte. Typed text in another notation is converted to the bound notation. A named color becomes 6-digit hex after its first edit. Alpha controls appear only when the initial value has alpha. Precision per notation is fixed in the design doc. Hex keeps 3 or 4 digits only when the result can be written that way.
*   **Source:** judgment, refining brief: "The value keeps the format it came in"
*   **Why:** The host app chose the format and may only accept that format. A fixed notation keeps it valid.

## D7: What object and number forms do colors take?
*   **Phase / gate:** egm-draft step 3, non-string colors (brief M6, decision 2)
*   **Options:** `{r,g,b}` in 0–255 (dat.gui); `{r,g,b}` in 0–1 (three.js `Color`); replace the object or change it in place
*   **Chosen:** `{r, g, b, a?}` with channels in 0–1, changed in place. Numbers are `0xRRGGBB`.
*   **Source:** judgment
*   **Why:** three.js is the main consumer, and `material.color` is a `Color` instance that must not be replaced.

## D8: Which color spaces are in the default set?
*   **Phase / gate:** egm-draft step 3, color spaces (brief decision 3)
*   **Options:** sRGB notations only; everything
*   **Chosen:** Default: hex, named, `rgb()`, `hsl()`, `hwb()`, number and object. Opt-in exports: `lab`, `lch`, `oklab`, `oklch`, `displayP3`, plus `allSpaces`. The picker always uses OKLCH math internally.
*   **Source:** brief: "With none passed, only sRGB notations are available."
*   **Why:** `hsl` and `hwb` are sRGB notations. OKLCH math is needed for the picker itself.

## D9: How are the size budgets measured?
*   **Phase / gate:** egm-draft step 5, Verification Plan (brief decision 3, decision 8)
*   **Options:** the size of the color bundle alone; the size color adds on top of the panel
*   **Chosen:** Basic: gzip of a minified bundle of `panel` + `folder` + all 5 basic controls ≤ 6144 bytes. Color: gzip(`panel` + `color` + `allSpaces`) − gzip(`panel` only) ≤ 12288 bytes. culori is bundled into the fixtures for the measurement.
*   **Source:** judgment
*   **Why:** It makes "color ≤ 12 kB" a cost the consumer actually pays, measured the same way every time.

## D10: How is CSS written and attached, and how is the panel placed?
*   **Phase / gate:** egm-draft step 3, CSS strategy (brief decision 7, M8)
*   **Options:** `.css` files imported with `?inline`; CSS as TS template strings
*   **Chosen:** Template-string constants in each module. A `CSSStyleSheet` is created the first time it's used and cached. Sheets are adopted once per shadow root. Folders use `<details>`. Theming uses `--reglage-*` variables with fallbacks. The default host is `position: fixed` in the top right; a passed `container` gets static placement.
*   **Source:** judgment
*   **Why:** No build plugin is needed, nothing runs at import time, and Node import is safe.

## D11: How does `listen()` skip hidden or in-use controls?
*   **Phase / gate:** egm-draft step 3, listen rules (brief M2, decision 6)
*   **Options:** track open state through the folder chain; `element.checkVisibility()`
*   **Chosen:** It skips a control that is not connected, fails `checkVisibility()`, contains the shadow root's `activeElement`, or is being dragged.
*   **Source:** judgment
*   **Why:** One platform call covers collapsed folders, collapsed panels and hidden hosts in all three engines.

## D12: Which build and package checks are used?
*   **Phase / gate:** egm-draft step 5, toolchain (brief decision 9, B4)
*   **Options:** publint plus are-the-types-wrong; publint only; tsdown
*   **Chosen:** Vite 8 library mode with entries `index` and `color`, ESM only, culori external. Types come from `tsc -p tsconfig.build.json` (TS 7.1.1-rc, `isolatedDeclarations`). Then publint, and a packed tarball installed into a scratch consumer.
*   **Source:** judgment
*   **Why:** are-the-types-wrong depends on the TS 5 JavaScript API. The brief chose Vite.

## D13: Which browsers does each test layer use?
*   **Phase / gate:** egm-draft step 5, Verification Plan (brief decision 8)
*   **Options:** both layers in three browsers; Vitest in three browsers and the demo e2e in Chromium
*   **Chosen:** Vitest Browser Mode in Chromium, Firefox and WebKit. The Playwright demo smoke test runs in Chromium only.
*   **Source:** brief: "All primitives pass Vitest browser tests in Chromium, Firefox and WebKit."
*   **Why:** The brief sets the browser matrix for the primitives. The demo test only proves the page works.

## D14: Who writes the README and package description, and which license applies?
*   **Phase / gate:** egm-draft step 5, files list
*   **Options:** the implementer writes them; the orchestrator writes them after implementation with bruk's readme and tagline skills
*   **Chosen:** The orchestrator writes `README.md` and the `package.json` description after the checks pass, using the bruk skills. The license is MIT.
*   **Source:** judgment
*   **Why:** The user's global conventions require those skills for READMEs and taglines in u840903 repos, and the implementer can't run skills. MIT is the common license for small npm UI libraries. dat.gui is Apache-2.0, but no dat.gui code is copied.

## D15: Should the toolchain move from TypeScript 7.1.1-rc to a stable TypeScript?
*   **Phase / gate:** egm-resolve step 4, ESCALATE (X13)
*   **Options:** keep 7.1.1-rc pinned and publish after 7.1 stable; switch to stable TS 5.x/6.x
*   **Chosen:** Keep 7.1.1-rc. The design now states the reason for waiting to publish: a release built with an RC compiler is not published.
*   **Source:** brief: "TypeScript stays pinned at 7.1.1-rc ... Publishing to npm waits for TS 7.1 stable"
*   **Why:** The user chose the stack. The reviewers could not see that.

## D16: Should `oklab` and `oklch` notations be accepted by default, since their math always ships?
*   **Phase / gate:** egm-resolve step 4, ESCALATE (X14)
*   **Options:** keep them opt-in; accept them by default
*   **Chosen:** Keep them opt-in. The design now says the `spaces` option controls which notations are accepted, not only bundle size.
*   **Source:** brief: "With none passed, only sRGB notations are available."
*   **Why:** It's the user's recorded product rule.

## D17: Which keys does the panel stop from reaching the page?
*   **Phase / gate:** egm-resolve, PROPOSE FIX (X6)
*   **Options:** text-entry fields only; every focusable panel widget; every key from inside the panel
*   **Chosen:** Stop key events whose target is any focusable control inside the panel (text inputs, textarea, select, range, checkbox, button, summary, the picker canvas), except Tab and Escape. Ctrl or Meta combinations also pass, unless the target is a text-entry element.
*   **Source:** brief: "Stop key events only when they come from editable fields inside the panel", read as covering every widget that handles keys, plus judgment for the modifier rule
*   **Why:** Arrow keys on a slider moved the game camera. The brief's intent is that typing or adjusting in the panel never triggers app shortcuts.

## D18: Are `{r,g,b}` object channels sRGB or linear-sRGB?
*   **Phase / gate:** egm-resolve, PROPOSE FIX (X10)
*   **Options:** sRGB-encoded 0–1; linear-sRGB 0–1; a `linear` option
*   **Chosen:** Linear-sRGB 0–1, changed in place. Numbers (`0xRRGGBB`) stay sRGB.
*   **Source:** judgment
*   **Why:** D7 picked the object form for three.js `Color`. Its channels are linear under three.js's default color management, while `getHex()` is sRGB. One fixed rule, no toggle.

## D19: How does the color control handle a value changed from outside?
*   **Phase / gate:** egm-resolve, PROPOSE FIX (X3)
*   **Options:** keep the bound notation and convert; re-detect the notation from the new value
*   **Chosen:** `get()` always reads `obj[key]`. On `refresh`/`listen`, a value that differs from the last value written is parsed again and its notation detected again. A value that fails to parse, or whose space isn't enabled, is reported once with `console.error` and the display stays as it was. For objects, a copy of `{r,g,b,a}` is kept for comparison.
*   **Source:** judgment
*   **Why:** An outside write means the app chose a new value and format. Keeping no `source` copy removes state.

## D20: How are typed numbers rounded? (revises D2)
*   **Phase / gate:** egm-resolve, PROPOSE FIX (X8)
*   **Options:** round all input to the default step; round only to an explicit step
*   **Chosen:** Typed input is rounded only to an explicit `step`, and always clamped. The default step only drives drag, arrow keys and the slider. Displayed decimals are the decimals of `String(step)` (exponent form expanded), capped at 10. Values coming from outside are shown rounded and clamped but never written back.
*   **Source:** judgment
*   **Why:** Rounding typed values to an implicit step silently changed 1.5 into 2.

## D21: What does `button()` return?
*   **Phase / gate:** egm-resolve, PROPOSE FIX (X18)
*   **Options:** the full `Control<V>`; a smaller `ButtonControl`
*   **Chosen:** `ButtonControl` with `element`, `disable` and `dispose`.
*   **Source:** judgment
*   **Why:** `set`, `onChange` and `listen` have no meaning for a button.

## D22: Which import specifiers does `src` use?
*   **Phase / gate:** egm-resolve, PROPOSE FIX (X22)
*   **Options:** `.ts` with `rewriteRelativeImportExtensions`; `.js`; no extension
*   **Chosen:** `src` uses `.js` specifiers. Scripts, tests and fixtures use `.ts`.
*   **Source:** judgment
*   **Why:** The emitted `.d.ts` files then point at files that exist in `dist`, and Node consumers using `nodenext` resolve them. Vite resolves `.js` to `.ts`.

## D23: How much of the picker's canvas design is kept?
*   **Phase / gate:** egm-resolve, PROPOSE FIX (X16)
*   **Options:** keep the area as designed; remove the area; keep the area, simplified
*   **Chosen:** Keep the area (the brief requires it). Draw at CSS-pixel size without devicePixelRatio scaling, test each pixel with `inGamut` rather than `toGamut`, redraw at most once per animation frame, and add area tests. Declined: a per-row gamut-boundary search.
*   **Source:** brief: "The picker is a 2D canvas area plus one slider per channel", plus judgment for the simplifications
*   **Why:** This brings the cost down to about 16,000 cheap checks per hue change, without extra algorithms.

## D24: Which checks are dropped or merged?
*   **Phase / gate:** egm-resolve, PROPOSE FIX and DECLINE (X23, nits)
*   **Options:** keep `node-import` separate; fold it into `pack`
*   **Chosen:** Fold `node-import` into `scripts/pack-check.ts`, which also type-checks a consumer file against the published `.d.ts`. Keep the Playwright demo test, since the brief asks for it. Declined: `reportError`, `--with-deps`, keeping `%`, `deg` and uppercase hex after an edit, and stacking logic for multiple panels.
*   **Source:** judgment
*   **Why:** It removes duplicate checks, and the declined items add complexity without a v1 need.

## D25: How does `biome check .` pass without reformatting the frozen design doc?
*   **Phase / gate:** implement round 1, lint configuration (item 9)
*   **Options:** add `markdown.formatter.enabled: false` to `biome.json`; exclude `**/*.md` in `files.includes`; let Biome rewrite the Markdown files
*   **Chosen:** `markdown.formatter.enabled: false`, with `files.includes` kept exactly as item 9 lists it
*   **Source:** judgment
*   **Why:** Biome 2.6 formats Markdown and flagged the design doc and DECISIONS.md, which must not be edited. Turning off only the Markdown formatter keeps every listed include and the recommended rules.

## D26: Is `modeXyz65` registered in the base set?
*   **Phase / gate:** implement round 1, color size budget (G3, item 21)
*   **Options:** register it as the base-set list says; leave it out
*   **Chosen:** Leave it out. The base set is `modeRgb`, `modeLrgb`, `modeHsl`, `modeHwb`, `modeOklab`, `modeOklch` and `modeP3`.
*   **Source:** judgment
*   **Why:** The doc defines the base set as the modes that parsing, display and `toGamut` need. `modeP3` converts to and from rgb directly, so `color(display-p3 …)` parsing and P3 mapping work without it (checked in Node and by the p3 tests). It cost about 330 gzip bytes in a budget that was over by about 300.

## D27: Does gamut mapping call culori's `toGamut`, or a local copy of its algorithm?
*   **Phase / gate:** implement round 1, color size budget (G3, Gamut rules)
*   **Options:** culori `toGamut('rgb')` / `toGamut('p3')`; a local function implementing the same CSS Color 4 algorithm
*   **Chosen:** A local `mapInto(color, dest)` in `src/color/format.ts`. In-gamut colors are converted directly. Others get a binary search on OKLCH chroma (precision 1e-4) that keeps the chroma once the clipped color is within deltaE OK 0.02, the same rule and JND culori's `toGamut` uses. Lightness at or past 0 or 1 gives black or white.
*   **Source:** judgment
*   **Why:** With culori's `toGamut` (it pulls in `clampGamut` and `differenceEuclidean`) the color cost was 12552 bytes against the 12288 budget, and trimming reglage's own code saved only tens of bytes. The local copy brings it to 12167 with the same mapping behavior.

## D28: Which wins when the `#abc` + `#ff8800` test row conflicts with the hex serializer rule?
*   **Phase / gate:** implement round 1, color-format tests (item 28)
*   **Options:** the Serializers table (3- or 4-digit source plus repeating pairs gives the short form, so `#f80`); the test row (`#ff8800`)
*   **Chosen:** The Serializers table and D6. The test checks `#abc` + `#ff8800` gives `#f80`, and `#abc` + `#ff8801` gives `#ff8801` for the long form.
*   **Source:** judgment
*   **Why:** `ff`, `88` and `00` all repeat, so the row contradicts the normative rule and the `#ffbbcc` gives `#fbc` row. No reading satisfies both, and the table is the stated contract.

## D29: What does the color text field show for number and object values?
*   **Phase / gate:** implement round 1, color control (Picker UI)
*   **Options:** `0xRRGGBB` and JSON; sRGB hex
*   **Chosen:** sRGB hex (`#rrggbb`, or `#rrggbbaa` when the object has `a`). Strings are shown as written.
*   **Source:** judgment
*   **Why:** The field only accepts typed CSS notations, so the shown text can be edited and typed back. The written value still follows the bound notation.

## D30: What does the internal control factory pass beyond the documented context?
*   **Phase / gate:** implement round 1, control factory (item 17)
*   **Options:** exactly `{ id, root, signal, commit }`; add what renderers need
*   **Chosen:** The context also has `initial` (the bound value at creation, used for the number default step). A renderer may return `snapshot(value)`, which the factory uses for the "differs from shown" and `lastFinal` comparisons. Color uses it so in-place object edits compare by channels. Panels and folders keep child handles directly in `children`.
*   **Source:** judgment
*   **Why:** An object changed in place is always `Object.is` equal to itself, so `onFinishChange` and outside-change detection need a value-based comparison.

## D31: Where do Vitest attachments go in `.gitignore`?
*   **Phase / gate:** implement round 1, ignore list (item 9)
*   **Options:** only `.vitest-attachments` as listed; also `.vitest`
*   **Chosen:** Keep the listed entries and add `.vitest`
*   **Source:** judgment
*   **Why:** Vitest 5.1 writes failure screenshots to `.vitest/attachments/`, not `.vitest-attachments`.

## D32: How does the Firefox test project start on hosts where Playwright's Firefox cannot find its profile folder?
*   **Phase / gate:** implement round 2, `vitest.config.ts` Firefox launch (item 7, G8)
*   **Options:** drop Firefox from the matrix; give the Firefox instance its own provider that sets `MOZ_APP_DATA` to a throwaway temp dir
*   **Chosen:** Give the Firefox instance its own `playwright({ launchOptions: { env } })` provider with `MOZ_APP_DATA` set to a fresh `mkdtemp` directory
*   **Source:** judgment
*   **Why:** Playwright 1.66's Firefox 162 exits with "Could not find profile folder." on this macOS because it cannot resolve the user app-data folder; `MOZ_APP_DATA` overrides that lookup, keeps all three engines in the matrix, and does nothing on hosts where the lookup already works.

## D33: How are the README, tagline and descriptions handled during an unattended run?
*   **Phase / gate:** implement round 2 (pass), bruk readme and tagline skills
*   **Options:** wait for the owner before committing the README; commit it on the PR branch and flag it for review in the PR
*   **Chosen:** README.md and the package.json description are committed on the PR branch for review in the PR. The GitHub repo description is **not** set, because changing it is visible to everyone and needs the owner's OK. The proposed text is `[reˈɡlɑːʂ] · Tree-shakable panel for tweaking values live in the browser, isolated in Shadow DOM`. The IPA `[reˈɡlɑːʂ]` is unverified.
*   **Source:** judgment
*   **Why:** verk does not stop to ask before the PR, and the unmerged branch is the review point. Nothing public changes until the owner merges.

## D34: What is the project called after npm refused `reglage`?
*   **Phase / gate:** after the PR, first `npm publish` (owner decision)
*   **Options:** publish as `@u840903/reglage`; ask npm support for an exception; rename the project
*   **Chosen:** Rename to `vippa` [ˈvɪpːa], "to tip, rock or flip" (*vippbrytare*: toggle switch). The package, repo, CSS variables (`--vippa-*`), host attribute (`data-vippa`) and error prefix (`vippa:`) all change. The design doc and D1–D33 keep the old name as a record.
*   **Source:** owner
*   **Why:** npm refused `reglage` with 403 "Package name too similar to existing package replace". The owner chose a new unscoped name over a scoped one.

## D35: How do saving, copying and resetting work?
*   **Phase / gate:** 0.2.0, feedback from an app moving off its own tweak panel (owner approved the proposal)
*   **Options:** built-in Copy and Reset buttons; free functions the app wires to its own buttons
*   **Chosen:** Free functions `persist`, `changes`, `reset` and a container-level `onFinishChange`, with no built-in buttons. Values are addressed by path (folder titles plus property name). `persist` restores without callbacks and saves only changed values. `reset` fires callbacks as a user edit. Duplicate paths throw. This replaces non-goal NG3 for save and load; named presets stay out.
*   **Source:** owner
*   **Why:** The app keeps control over layout and wording. Saving only changes lets new defaults in code take effect. Restoring without callbacks avoids rebuilding twice at startup.

## D36: How does the FPS monitor measure?
*   **Phase / gate:** 0.2.0, owner request "show fps in vippa"
*   **Options:** count browser animation frames; require the app to call `tick()` every frame
*   **Chosen:** Count animation frames by default; once the app calls `tick()`, count only its calls. Show the rate and the slowest frame of each 500 ms window, plus a 60-sample graph. A gap over 2 s (hidden tab) starts a new window instead of showing a dip.
*   **Source:** judgment
*   **Why:** Works with one line for apps that render every frame, and is still accurate for apps that render on demand.

## D37: Built-in Copy and Reset after all?
*   **Phase / gate:** `ui` branch, owner request ("reset and copy values global, its own thing in the bottom"; "every section should have its small reset button")
*   **Options:** keep D35's free functions only; a built-in bar, opt in with `actions(panel)`
*   **Chosen:** `actions(panel)` adds a sticky bottom bar with "Copy N changes" and "Reset all", plus ⧉ (copy that section's changes, keyed relative to the section) and ↺ (reset that section) in the header of each section that holds values, left of its −/+. The free functions from D35 stay as they were.
*   **Source:** owner
*   **Why:** Every app built the same two buttons. As a separate function it stays out of bundles that don't use it.

## D38: Raise the color budget?
*   **Phase / gate:** `demo` branch, owner decision while restyling fields after Catalyst
*   **Options:** keep 12,288 bytes and trim elsewhere; raise color to 12,800; raise color and the core bundle (7,168)
*   **Chosen:** the color entry point may add up to 12,800 bytes gzip over `panel` (was 12,288, D9). The core budget stays 6,144.
*   **Source:** owner
*   **Why:** The color code was unchanged, but every change to the shared core styles moved its measured cost by a few bytes, because both sides of the comparison compress the core differently. At exactly 12,288 bytes almost any styling change failed the check.

## D39: Copy and Reset in the panel header instead of a bottom bar
*   **Phase / gate:** `demo` branch, owner request ("move copy changes and reset all up next to the heading Config, as copy and reset buttons")
*   **Options:** keep D37's sticky bottom bar; the same copy and reset icons in the panel header as in each section
*   **Chosen:** `actions(panel)` adds the copy and reset icons to the panel header too (copy keyed by full path, reset puts every value back). The bottom bar and `Actions.element` are gone. Supersedes the bar in D37.
*   **Source:** owner
*   **Why:** One pattern for the panel and its sections, and no second row of chrome at the bottom.

## D40: Core size budget raised from 6,144 to 7,168 bytes
*   **Phase / gate:** `top-inset` branch, after the inset spacing, text Copy/Reset buttons and the `unit` option
*   **Options:** keep 6,144 and trim elsewhere; raise to 7,168
*   **Chosen:** The basic bundle (`panel`, `folder` and the five basic controls) may be up to 7,168 bytes gzipped. Tree-shaking checks are unchanged.
*   **Source:** owner (approved the `unit` option, which was offered on the condition of a 7 kB budget)
*   **Why:** The bundle was at 6,143 bytes, so every style change needed trimming first. 7 kB leaves room for iterating on the look while still keeping the core small.

## D41: Color budget raised to 13,824 bytes for an OKHSV picker area

- **Question:** The color picker's area showed only a triangle of OKLCH colors the screen can show. Should it become a full square, like most color pickers?
- **Choice:** Yes: the area is an OKHSV square (saturation by value at one hue), from culori's `modeOkhsv`. The sliders stay OKLCH. This adds about 1.1 kB, so the color budget rises from 12,800 to 13,824 bytes gzip. Apps that don't use `color()` pay nothing.
- **Source:** owner approved switching to OKHSV and raising the budget to about 13,800 bytes.
- **Trade-off:** the square covers sRGB only. Display P3 colors can still be typed and are kept, but can't be picked in the area.

## D42: Extras budget raised to 3,456 bytes for frame timings in `fps()`

- **Question:** `fps()` now measures CPU and GPU time per frame and was redesigned around the display's frame budget (a graph of work per frame against a budget line, in the warning color above it; an FPS bar marked with min, average and max; CPU, GPU and memory bars). That took `fps` and state from 1,711 to 3,336 bytes gzip over `panel-number`, past the 2,048 budget. Raise it, trim the feature, or move the timings to their own entry point?
- **Choice:** raise the extras budget (`fps` and state) from 2,048 to 3,456 bytes gzip: first to 3,072, then to 3,328 when the FPS bar went 28 bytes over, then to 3,456 when the review fixes before 0.5.0 (a display rate a slow app can't lower, taken from the frames that came on time) went 8 bytes over. Apps that don't use `fps()` pay nothing.
- **Source:** owner, each time, after the options (trim the feature, a separate entry point) were laid out on the `fps-timings` branch.
- **Trade-off:** apps that use `fps()` only for its rate now carry the timing code too.

## D43: The `fps()` section is titled "Performance" by default

- **Question:** With timings reported, the section's graph shows work per frame against the frame budget, so a sketch running at full rate draws a low line. Under the title "FPS", where high reads as good, that looked backwards. Rename the section, or make the graph show frame rate?
- **Choice:** the default title becomes "Performance"; the graph keeps showing work time, where the gap below the budget line is the headroom. The function stays `fps()`, and `label` still sets any title, such as "FPS".
- **Source:** owner, choosing between the two.
- **Trade-off:** apps that relied on the default title "FPS" now show "Performance" unless they pass `label`, and `search` finds the section by "perf", no longer by "fps".

## D44: `vippa/audio` plays music from sources, analysed once at load

- **Question:** A piece should move with its music, live and in a render. What does the music player play, what does it tell the piece, and how does it share time with a sequence?
- **Choice:** a new entry point, `vippa/audio` ([design](docs/designs/audio.md)). A source hands over a whole decoded track and, if it has one, its own state over time; `fileSource` decodes files, and a sound-chip source (SID) lives outside vippa. Loudness, bass, mid, treble and onsets are worked out once when a track loads, so a render and the live page see the same numbers. The music section drives an optional sequence by the music's time, in place of a transport.
- **Source:** owner, choosing any audio with a SID adapter, all three kinds of data, and a shared clock.
- **Trade-off:** a whole track sits in memory (about 10 MB a minute), and analysis waits for it to decode; onsets stand in for beats, with no tempo or bar grid.

## D45: Size guidelines for `vippa/audio`: 2,048 bytes for the core and for the section

- **Question:** What guideline should `scripts/size.ts` print for the audio code?
- **Choice:** 2,048 B gzip for the core (loading and analysis; 1,488 B at first) and 2,048 B for the music section over a panel (1,705 B), printed like the sequence's guidelines, never failing the run.
- **Source:** the design's estimate (2.5 KB core, 1.5 KB section) moved to fit what was built.
- **Trade-off:** none for apps that don't import `vippa/audio`; the size check fails if its code reaches the basic panel.

## D46: `vippa/audio` listens to the microphone, analysed live

- **Question:** The owner wants mic input in the music section. A track is analysed whole at load; live input can't be. How does it fit?
- **Choice:** `mic: true` shows a Mic button, and `listen(stream?)` analyses live input in place of the track, through an AnalyserNode read once an animation frame. `frame()` keeps its shape (loudness, bass, mid, treble, onsets; `state` undefined), so a piece maps live input as it maps a track. Live input's range isn't known, so each value is scaled against the input's own loud end, which jumps up and falls back 3 dB a second, with 24 dB to 0 and a floor at −70 dB; onsets are spectral flux above the median of the last quarter second. The microphone is opened with echo cancellation, noise suppression and automatic gain off, and is analysed, not played.
- **Source:** owner asked for mic input; the analysis and its numbers are the implementer's, first tried on Chrome's fake microphone.
- **Trade-off:** live values depend on how loud things were a moment ago, so they aren't repeatable, and a render can't use them; onsets are found a frame late at most, without the look-ahead the track analysis has.

## D47: `states()`: named sequences switched by name, in `vippa/sequence`

- **Question:** An AI agent's interface moves between states (idle, waking, listening, thinking, working, speaking, error), each with a look of its own over time. How does a sequence support several, triggered by actions?
- **Choice:** `states(binding, { name: def, ... })` in `vippa/sequence` ([design](docs/designs/states.md)): each state a sequence definition that loops or hands over to `next`; `go(name)` switches with a fade from the values shown (0.6 s by default); `update(now)` runs on the app's clock; one engagement and one set of rest values for all states. `stateButtons()` adds a button per state.
- **Source:** owner, asking for actions that trigger sequences, after choosing the agent states.
- **Trade-off:** the hand-over field is `next`, not `then`, since an object with `then` reads as a promise to `await`. A panel bound to running states saves nothing; the README recommends an object of its own.

## D48: A transport can hold several sequences, by name

- **Question:** The owner wants the sequence section to list every sequence (a story, and each of an agent's states), not one.
- **Choice:** `transport(panel, { name: player, ... })` shows a drop-down of the names; switching stops playback, restores the sequence before, and starts the next at 0. `select(name)` and `name` do the same from code. One player, as before, shows no drop-down.
- **Source:** owner.
- **Trade-off:** only one sequence plays at a time in a section; the players may share a binding, since the one before is restored first.

## D49: A playlist mode for the audio section

- **Question:** The owner wants the audio section as a simple, classic player at the top of a panel: previous, play/pause, next, with the tracks as a playlist, and no volume, Load or mic.
- **Choice:** `playlist: true` in `audio()`, laid out like a music app's player: the track's name and place, a thin progress bar with elapsed and remaining time, Previous, a round Play/Pause and Next, and the tracks as a list; volume, Load, dropping and the meters are left out. Picking a track (a row, Previous, Next) plays it; a track that ends stops there, without moving on to the next (the owner's choice). Looping a track is off by default in this mode.
- **Source:** owner.
- **Trade-off:** one more option on the section rather than a separate control, so it shares the section's loading, analysis and `frame()`.
- **Scenes (added):** the owner wants the player to be a sequence player that plays audio: a track can be `{ source, before, after }`, seconds around its audio on one timeline, so the scrub bar, the times and pausing cover an app's action before a line and its state after.

## D50: A section without a title bar, and states that start part-way

- **Question:** The owner wants the player free at the top of the panel, not in a section that folds, but in the same inset as every section's controls; and scrubbing a scene must show the state at that moment without replaying what came before.
- **Choice:** `header: false` on `audio()` hides the section's title bar and keeps it open, so its controls keep the inset. `states().go(name, { fade, at })` starts the state `at` seconds into its own time; its triggers and effects before that point don't fire.
- **Source:** owner, for 062-ljusslinga.
- **Trade-off:** only the audio section has `header: false`; a general headerless group in the core would serve any controls, and can replace it when a second need comes.

## D51: Cheaper frames, at some size

- **Question:** A creation that keeps the player, the states and the Performance section running wants a stable 120 fps; the code wrote the DOM and allocated on every frame.
- **Choice:** the player builds only its mode's elements and writes text, the scrub bar and attributes only when they change (no child-list mutations per frame, so `actions()` stays quiet); loaded tracks are kept per source; onsets are found by binary search; the audio device starts while the page is idle rather than on the first Play (100 ms or more). `states()` reuses its objects and shares the player's window, trigger and restore code in `compile.ts`; triggers' seeds come from their place in the sorted list. The Performance graph redraws only when it moves a pixel, and the GPU timer and `hidden` writes are skipped when nothing changed.
- **Source:** code review for 062-ljusslinga.
- **Trade-off:** the Performance section and saved state are at 3,451 of 3,456 B gzip; the music section is about 4.4 KB against its 2,048 B guideline (the playlist's styles are most of it), and the sequence core about 2.4 KB against 2,048. Guidelines warn only. Returned empty `started` and `changed` lists can now be one shared, frozen array.


## D52: The music players tell events, the playlist is its own builder, and `header` moves to the core

- **Question:** A design review found `vippa/audio` hard to follow: one 650-line `audio()` with two layouts behind `playlist: true`, a `sequence` option that no creation used, and a consumer (062-ljusslinga) polling `time` each frame to guess at seeks, track changes, starts and ends. How should it be cut?
- **Choice:** one internal engine (`src/audio/engine.ts`: the context and its clock, play, pause, seek and load, the per-source track cache, binary-searched onsets, the idle-time context, the events) and two builders, each with only its own elements and styles: `audio(panel, source, options)`, the classic section (volume, Load and dropping, meters, the tracks drop-down, and the microphone, which stays here only), returning `AudioSection` (`Music` plus `listening`, `listen()`, `stopListening()`); and `playlist(panel, tracks, options)`, the music app's player with scenes, returning `Music`. Both handles have `on(event, listener)` → unsubscribe, through the core's `fire()`: `'load'` (the track), `'play'`, `'pause'`, `'seek'` (the time: `seek()`, scrubbing, Previous, a loaded track starting at its timeline's start, Play from the end) and `'end'` (the timeline reached its end and stopped, in place of `'pause'`). `onLoad` and `sequence` are removed; the README shows how to follow a sequence from the events and `time`. `header: false` moves to `folder()` (through `createSection`, so the panel and folders share it): the summary is kept but hidden, since a `<details>` without one shows the browser's own, and the section is always open with an open folder's inset; the audio's `.rg-free` style goes.
- **Source:** owner (API changes are fine before 1.0); code review of `vippa/audio` for 062-ljusslinga.
- **Trade-off:** 062 has to move to `playlist()` and the events. The music section is 3,562 B gzip over a panel (was 4,399 with the playlist's styles), still over its 2,048 guideline; the playlist gets its own guideline of 3,072 B (2,910 at first). `header` costs the basic panel 13 B gzip (6,363 of 7,168); `fps` and state, which use `folder()`, went down 4 B (3,447 of 3,456). A headerless folder can still be closed from code with `open(false)`, which nothing does.

## D53: Code builds, vippa tweaks

- **Question:** As vippa grows (scenes, journeys, audio modifiers), what belongs in the panel and what in code?
- **Choice:** A general rule. What a piece *is* gets built in code, with AI: which controls, scenes, journeys and keyframes exist, which modifiers a sound has, how things connect. vippa is for tweaking what's there while it runs: trying a line 20 wide instead of 10, or a modifier following the bass instead of the level. So the panel changes values (numbers, colours, choices among options code defined) and doesn't add, remove or rewire structure: no "add modifier" or "new keyframe" buttons. Copy takes the tweaked values back into code.
- **Source:** owner.
- **Trade-off:** the panel can't be used to build a piece from nothing; that is code's job. Things that only exist to be built in a UI (editors, timelines with draggable keys) stay out of vippa.

## D54: Scenes, sounds and journeys in one driver, `live()`

- **Question:** vippa had three ways to play values over time (`transport()`, `states()`, `playlist()` with app glue), a word ("scene") with three meanings, and no rule for who wins when the panel, a scene, a sequence and the music write the same control. What should replace them?
- **Choice:** four concepts, in [docs/designs/live.md](docs/designs/live.md): controls hold values; scenes are named sets of values; sounds are a source plus modifiers; journeys are finite timelines that name scenes and sounds. One driver, `live(panel, { scenes, sounds, journeys }, options)` in `vippa/live`, builds their sections and owns `frame()`, the one place time moves and output is worked out. Each control has four values: the base (`obj[key]`, yours, the only one saved), the journey's, a trial (only while paused, never saved) and the output (`frame().of(obj)`, never written back). `persist` saves only the controls the user commits; a scene click commits every value it sets. A playing journey locks what it drives; its end, an interruption, `set()` and code writes save nothing. Sounds live in `vippa/audio` and reach `live()` through a small interface, so a piece without sound bundles no audio code (checked by `scripts/boundaries.ts` and `scripts/size.ts`). Modifiers' targets are fixed in code; a sound's strength replaces mute and the journey fade; nothing may target `Sounds/`, and keyframes may set only a strength there. Renders use `panel({ hidden: true })`, `cue()`, `at(t)` and an offline `mix()`.
- **Removed:** `scenes()` and `presets()` from the core, `vippa/sequence` (`sequence`, `transport`, `states`, effects, triggers, generators), `audio()`, `playlist()` and the microphone.
- **Decided while building:** Journeys come first in the panel, then Scenes; Sounds stay after the piece's own controls. While paused, modifiers push nothing. Seeking an ended journey cues it again, paused. An interruption drops trial values: what is kept is the journey's value. A modifier's signal is a pure function of the sound's time, so live, scrubbed and rendered frames agree; its follower runs at a fixed 86 Hz step. The panel shows a driven value at most every 50 ms.
- **Source:** owner, through the brainstorm ([docs/designs/live-brief.md](docs/designs/live-brief.md)) and the design (`docs/designs/live.md`); D53.
- **Trade-off:** a breaking change (0.6.0): 062-ljusslinga and 001-virrvarr need porting. `live()` is 8,247 B gzip over a panel (guideline 8,704), `sound()` 1,785 B over it. Per-control saving and the driven state grew `fps` and state to 3,518 B (budget raised to 3,584) and the color control to 13,906 B (budget raised to 14,080).

## D55: The Performance section times WebGPU passes, and the example draws with WebGPU

- **Question:** The owner wants the Performance section to support WebGPU, maybe built entirely around it. Replace the WebGL2 timer, add WebGPU beside it, or give WebGPU its own entry point? And may the extras budget grow for it?
- **Choice:** both, WebGPU first. `fps(p, { device })` takes a `GPUDevice`; `timestampWrites(phase)` hands out the `timestampWrites` for one compute or render pass, from a few reused query sets of 8 passes each. On its own animation frame the monitor resolves the frame's queries, copies them to a mappable buffer and reads them back with `mapAsync`, so nothing waits on the GPU. Without the `timestamp-query` feature it returns `undefined`, which a pass descriptor accepts, so app code needs no branch. Unwritten queries (resolved as 0) are skipped. `gl` and `gpu()` stay as they were. The flow-field example now steps its particles in a compute shader and draws with WebGPU (storage buffers in place of float textures, a picture texture in place of `preserveDrawingBuffer`), and shows a note where WebGPU is missing while the panel keeps working. The e2e test and the screenshot use full Chromium with SwiftShader WebGPU, since the headless shell can't show a WebGPU canvas. The extras budget rises from 3,584 to 4,096 B gzip.
- **Source:** owner (both APIs with WebGPU first, budget raised as needed, the example ported).
- **Trade-off:** the monitor resolves queries on its own frame, so a pass that is submitted later than the animation frame it was encoded in isn't timed. `fps` and state are 3,997 B gzip over `panel-number`, up 479 B, also for apps that use only WebGL or no GPU timing. The flow field no longer runs in browsers without WebGPU.

## D56: `report()` and the `memory` option, for apps that are all or partly wasm

- **Question:** How well does the Performance section serve wasm apps? CPU time and the frame rate work, but a wasm engine on WebGPU (wgpu, Dawn) can't take the monitor's `timestampWrites`, and Chromium's heap figure leaves out wasm memory (100 MB of `WebAssembly.Memory` left `usedJSHeapSize` unchanged).
- **Choice:** `monitor.report(phase, ms)` adds GPU time measured elsewhere to the frame's compute or render time, so any engine can feed the GPU bar from its own timestamp queries. `fps(p, { memory })` takes a `WebAssembly.Memory`; the MEM bar adds its size, in a lighter shade, to the JS heap, and shows it alone in browsers without `performance.memory`. All of a wasm memory counts as used, since it only grows.
- **Source:** owner.
- **Trade-off:** 85 B gzip more for every `fps()` user (4,082 of the 4,096 budget). Work in workers is still not timed.

## D57: A bottom sheet on narrow screens, and a larger panel on touch screens

- **Question:** On a phone (393px wide) the floating panel covered about 70% of the screen, inputs at 11.5px made Safari zoom the page on focus, rows were 24px and slider thumbs 10px, the Performance bars kept their details in tooltips that touch can't show, `100vh` ignored Safari's toolbar, and hover styles stuck after a tap. How should vippa work on mobile?
- **Choice:** below 600px wide a fixed panel is a bottom sheet, full width, half the window tall (`50dvh`), opened and closed by a tap on its title bar, and closed by a press anywhere above it: while it is open a transparent veil covers the rest of the window and swallows that press, so the piece never sees the tap that closed the panel (and the page can't be scrolled until it is closed). (It first had a drag handle that snapped to closed, half or full height; the owner dropped it as fragile.) The panel never bounces when its scrolling ends (`overscroll-behavior:none`), so the page can't show below it. The floating panel's position, size and corner mask move from an inline style to `:host(.rg-host)` in the base sheet so a media query can change them, and its height uses `dvh`. On a coarse pointer, whatever the width, the panel is zoomed 1.4 times (CSS `zoom`: one rule for every control, and 11.5px text becomes 16px, past Safari's focus-zoom threshold), with larger slider thumbs and tracks. Hover styles apply only where `(hover:hover)`. A number box without a range lets vertical swipes scroll (`touch-action:pan-y`). Tapping a Performance bar shows its tooltip below the bars until it's tapped again. The browser tests run in a 1280×800 window, since their default (414px) is now a sheet.
- **Source:** owner (a bottom sheet; touch sizing for every touch screen, not only phones).
- **Trade-off:** the basic panel grows 433 B gzip (7,013 of 7,168) and `fps` and state to 4,093 of 4,096. Panels with a `container` are left to the page. Several fixed panels on one phone overlap as sheets. On a touch screen the panel is wider (364px at the default width), so a tablet shows less of the piece. Safari's focus zoom is judged from WebKit's behavior with CSS `zoom`; there is no iOS device in CI to check it.


## D58: Journeys can loop, and play faster

- **Question:** Creation 001 sky plays a whole day as a 24-hour journey. It looped the day itself, from its own frame loop, and had its own "time warp" control outside the Journeys section to play it faster. The owner wants both as part of journeys. The design had looping journeys as a non-goal ("anything that repeats is a scene whose motion comes from the piece's code").
- **Choice:** two optional fields on a journey. `loop: true` starts it over at its end instead of ending; the fade-in plays only on the first pass. `speed` (default 1) is how fast it plays, fixed in code; `live().speed` reads it. A `speed` other than 1 with `sounds` fails at load, since audio can't play faster, and so does a speed of 0 or below. The bar's times show hours from an hour on (`24:00:00`, not `1440:00`). The bar keeps its one row: elapsed, scrub bar, length, play.
- **Source:** owner. A loop button and a speed picker on the bar were built and dropped: the owner wanted the bar to stay one quiet row, with loop and speed part of the journey.
- **Trade-off:** `live()` is 8,407 B gzip over a panel (guideline 8,704). A piece can't change a journey's speed or looping while it plays; a second journey with other settings does that. A looping journey's last keyframe meets its first with a cut unless the piece makes them match.

## D59: A read-only row for data: `readout`

- **Question:** Creation 001 sky showed the date, place, and the sun and moon's heights as one `note()` of free text, which reads as a paragraph. The owner wants a structured way of showing data.
- **Choice:** `readout(parent, obj, key, { label?, format? })`, a control like the others, bound to `obj[key]`: a row with the label at the left and the value as text at the right, in an `<output>`. The row keeps the controls' height and text. (A dotted leader, shorter rows in smaller text, hairlines, and a filled or outlined box around the readouts were tried; the owner kept the plain row.) Numbers keep up to three decimals; `format` turns the value into text. It is compared as text, so `listen()` touches the DOM only when the text changes. It holds no value of its own: `persist`, `values`, `changes`, Copy and Reset leave it out, and a journey or scene can't drive it.
- **Source:** owner (a structured way to show data); a bound control over a key/value table, to match the rest of the API.
- **Trade-off:** one row per value, each with its own key on an object the piece keeps up to date. Long text is cut with "…" and shown whole on hover.

## D60: `preset` for named sets of values, and `divider`

- **Question:** Pieces fill several controls from one menu: a palette's colors, a place's latitude and longitude, a date's day, year and time. They did it with a `select` whose `onChange` set the values from code, which `persist` never saves, so each piece wrapped `persist`'s storage to save them too (creation 001 sky, and the flow-field palette before scenes). The owner asked for one control that does it, for palettes, dates, places or anything else, and for a line between groups of rows.
- **Choice:** `preset(parent, obj, key, { options, label? })`, a drop-down of option names plus Custom. Picking one sets each of its values, by path relative to `parent`, as a committed user edit (the same path a scene click takes), so the controls show it, `onFinishChange` fires, `persist` saves it, and Copy and Reset treat it like an edit. The menu shows the option whose values all match the current ones, keeping the one shown while it still matches, else the first that does, else Custom; picking Custom changes nothing. Since that depends only on the values, it holds after a hand edit, Reset, a scene, a journey or a reload, and the name itself is never saved; `obj[key]` gets it for the piece to read. A function option is called with the current values, by path, when picked and when compared; an async one (a location) is compared with its last result, and if another pick comes first its result is dropped. `{ values, match }` compares only the paths in `match`, for values that keep moving such as a clock. A path no control has, or a value its control rejects, is reported with `console.error` when picked, since the controls can be added after the preset. `divider(parent)` is a row holding a hairline, so a folder's inset runs on through it; it holds no value, and `search` hides it and leaves it out of its count.
- **Source:** owner, through the sky session: first keeping the name after a hand edit, then, on the owner's correction, Custom whenever the values match no option.
- **Trade-off:** preset paths are relative to its parent, not the panel, so a preset can only fill controls in its own folder or below. The menu is worked out every frame while it's visible, calling function options each time, so they must be cheap and give the same values for the same input.

## D61: `number` can show and read its value as other text

- **Question:** lab/077-storm keeps the time of day as hours, a number from 0 to 48, so journeys and keyframes can move it. Its box shows `21.61`; the author wants `21:37`.
- **Choice:** two options on `number`: `format(value)` gives the box's text, and `parse(text)` reads typed text back into a value, or `null`. The slider, arrow keys, drag and the bound value stay numeric. A parsed value is clamped and snapped like a typed number, and text `parse` rejects puts the shown value back. With `format`, `unit` and `compact` are ignored; with `parse`, the box asks for a text keyboard, not a number pad.
- **Source:** the storm session, on the owner's behalf; a pair of functions rather than a time mode, so other notations (degrees and minutes, musical notes) fit too.
- **Trade-off:** `format` should give text `parse` reads back, or a value shown can't be typed back unchanged; vippa doesn't check that.

## D62: `live()` sections start open or closed, and are folders the piece can reach

- **Question:** lab/077-landning wants the panel's starting layout set in code, such as every section closed but Scenes. `folder`, `panel` and `fps` take `open`, but `live()` didn't, so landning closed Journeys through a private class name.
- **Choice:** `live(panel, def, { open: { journeys?, scenes?, sounds? } })`, each default `true`, next to `icons`. And `live().sections`, the Journeys, Scenes and Sounds sections as `Folder` handles, present when made, so a piece opens, closes or removes them as it does its own folders.
- **Source:** the owner, through the landning session, which first asked for `open` and then, on the owner's point that Journeys is just a panel section, for the folder handles.
- **Trade-off:** `sections` exposes the folders themselves, so a piece can dispose of one that `live()` still writes to; that is on the piece.

## D63: Readouts are tiles at the bottom of their section

- **Question:** a readout row looked like a control (D59). The owner showed a grid of stat tiles as a better way to show data.
- **Choice:** readouts sit two to a line as tiles: the label small, in capitals, above the value, with hairlines between tiles and above them. They move to the bottom of their section with CSS `order`, whatever order they are added in, and run to its bottom edge; the row above them gets the section's top spacing below it. `divider` is no longer needed to set them apart, and the example drops it.
- **Source:** owner, from a screenshot of a stat grid; the spacing was tuned with them.
- **Trade-off:** readouts can't be placed between controls. The layout is CSS only (flex wrap on the section), so a readout keeps its row element and search, persist and listen work as before.

## D64: `toolbar` for Pause, Fullscreen and Hide

- **Question:** creation 002 landning wants Pause, Fullscreen and Hide buttons that every piece can have.
- **Choice:** `toolbar(panel, { pause?, fullscreen?, hide? })`, a section with no heading kept first in the panel with CSS `order`, holding one row of buttons, each shown only when asked for. Pause calls the piece back (vippa can't stop its loop), toggles with Space outside text fields, and pauses a playing journey through a hook `live()` registers, resuming it only if Pause stopped it. Fullscreen uses the Fullscreen API and isn't shown without it. Hide makes the whole panel invisible, title row included, leaving the title row's area to hover: hovering peeks, a click brings the panel back, and the state is kept in `localStorage` per page and panel title.
- **Source:** the owner, through the landning session: first header buttons, then an inset row, then a normal section with no heading. A function rather than panel options, like `search` and `actions`, so panels without it bundle none of it.
- **Trade-off:** Space is taken while a toolbar has Pause; a piece with its own Space shortcut should drop it. Hide's hover peek needs a pointer; on touch, a tap brings the panel back.

## D65: `divider` between sections is only the line

- **Question:** creation 002 landning groups its panel's sections (the sky, the water, the camera) with dividers. At the top of the panel each drew a dark box round its line, since a row there gets the inset's background.
- **Choice:** the same `divider(parent)`, by CSS alone: at the top of the panel it is part of the inset only between two rows; next to a section, or first or last, it is the line on the panel's own background, with the same space above and below. Rows on its other side round off their inset as they do next to a section.
- **Source:** owner, on seeing the lines in landning's panel.
- **Trade-off:** a divider's look depends on its neighbours, so adding a row next to one changes it.

## D66: Stable folder keys, `persist` in any order, GPU timers as arguments, and handles that only offer what works

- **Question:** the owner asked what to change in the API while breaking it is cheap. Folder titles were part of every path, so renaming a section lost its saved values. `persist` had to come after the controls and `live()`, and `actions` after that, which only the docs said. Every `fps()` user bundled both GPU timers. `preset` and `readout` returned a full `Control` whose callbacks never fired. `live().set(name)` and `sound(name, true)` read as something else.
- **Choice:** `folder(parent, title, { key })`, by default the title: paths use the key, while search and button labels use the title. `persist` listens for controls being added and gives each its saved value once, so a section built again keeps what the code has now; saved values no control has asked for stay in storage. `webgpuTimer(device)` and `webglTimer(gl)` make timers for `fps(p, { gpu })`, as spaces are passed to `color`; `timestampWrites()` lives on the first and `time()` (was `monitor.gpu()`) on the second. `preset` fires `onChange` and `onFinishChange` with the name when the user picks an option, after its values are set; `readout` returns a smaller handle. `setScene`, `playSound` and `stopSound` replace `set` and `sound`. `NumberOptions` and the preset option types are exported.
- **Source:** owner, all in one breaking release (0.16.0).
- **Trade-off:** pieces that time WebGPU passes need two changed lines when they move to 0.16. Saved values of removed controls are never cleaned up. `live()` still comes after the controls its scenes name, since it checks their paths when called.

## D67: `fps` takes a `target` rate

- **Question:** creation 002 landning draws 60 frames a second on a 120 Hz screen on purpose, putting the time into the picture. The Performance section measured it against the display's 8.3 ms, so a healthy 60 fps showed red.
- **Choice:** `fps(parent, { target })`, a function giving the current rate: the budget, the graph's dashed line and the full FPS bar follow the lower of it and the display's rate. A function, since landning only aims for 60 while its quality is automatic; not a plain number as well, to keep within the size budget.
- **Source:** owner, from a screenshot of the section.
- **Trade-off:** the rate a dropped frame is judged by follows the target too, so a refresh the page misses between two of the app's frames is no longer marked.

## D68: `pad`, a square for two numbers

- **Question:** the owner wants a square with an x and a y axis, the origin in the middle, two menus above it that pick what x and y control, and a setting that ties it to the mouse. Creation 003 dyn does the last by hand: across for the time of day, up for the color.
- **Choice:** `pad(parent, { x, y, mouse }, { title?, open?, icon?, key?, options? })`, a section of its own, like `fps`, kept at the top under the toolbar whatever is added before or after it, since it is for playing with the picture. The two paths and the switch are ordinary values, so `persist`, Copy and Reset handle them. The menus offer the number controls the code defined that have a min and a max (D53: the panel picks among what is there), grouped by folder. Moving the square is a user edit of both controls. The mouse writes the values too, so a piece needs no code for it, but the edit ends only when following is switched off, so nothing is saved for every move. A disabled control, or one a playing journey has, stays put; the square shows what the control shows. A pointer over a panel is ignored, or reaching for the switch would change what was found; a click on the page also switches following off, to lock a find on the spot. The menus and the switch share one line, above the square (under it was tried and reverted). In the square the axes and a grid of eighths are faint; brighter lines through the handle, and the values in a corner do the rest. A fading trail, a dot marking the starting values and a double click back to them were tried and dropped.
- **Source:** owner, who also picked the look from ten proposed changes to a first version, and chose a faint grid over ticks on the axes.
- **Trade-off:** the origin is the middle of a control's range, not 0 or where it stood, so a range that isn't even about 0 has its 0 off the axes. Only numbers can be axes: a select or a color can't.

## D69: On a phone, the same panel as on a desktop

- **Question:** the owner found vippa hard to use on a phone. The sheet (D57) was half the window tall; an open pad filled it and took every swipe, so nothing below it could be reached; Copy and Reset sat in the middle of closed sections' rows, where a thumb lands; and a slider shared its row with a label and a box.
- **Choice:** in place of the sheet, a drawer along the right edge, as tall as the window and 85% of its width, with the veil beside it. Copy and Reset show only on open sections, on every screen. On a touch screen a slider is on a line of its own and is dragged from anywhere along it, relative to where it stood; up and down scrolls. Once dragged, the finger is the slider's until it lifts, wherever it strays. In a narrow window the whole panel is out of sight during the drag, as it covers the piece.
- **Source:** owner (the drawer from the right at full height, and keeping phone and desktop as alike as possible).
- **Trade-off:** a tap on a slider's track does nothing on a touch screen, so a tap that stops a scroll never changes a value. The basic panel grows about 200 B gzip, and its budget to 7,424.
