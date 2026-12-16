# Controls and user flows

This describes the v0.5.0 interface in `project/index.html` and the event handlers in `project/src/game.mjs`. It supersedes proposed control mappings in the historical planning document and the v0.1 controls guide. It describes code behavior; browser QA evidence is recorded in [verification/VERIFICATION-REPORT.md](../verification/VERIFICATION-REPORT.md).

## 1. Modes

**God view** is the internal `orbit` mode. The camera looks inward toward the planet and is the mode for painting, orbiting, and the planetary controls (Seed, Land, Style, Generate, Blank ocean, Sea level, Sun angle).

**Explore** is the internal `survey` mode. It is a height-following free camera, not an animal. Survey altitude is measured above the field's `surface` (terrain height or lake/sea water surface, whichever is higher). The creator panel is hidden in survey; the on-screen movement pad appears on narrow layouts.

**Bird** is the internal `bird` mode. It launches a procedural Three.js raptor from the current view (Explore point/facing, or God view sub-camera point facing the north tangent) at 170 m above the safe surrounding terrain, 26 m/s, and simulates force-based gliding/flapping flight. The creator panel, legend and crosshair hide; the flight HUD/help appear and a touch flight pad appears on narrow layouts. Flight state is ephemeral and never saved.

## 2. Control reference

### Mouse / pointer

| Action | Control |
|---|---|
| Paint selected tool | Left-click or left-drag on the planet in God view; release commits one undoable edit |
| Rotate globe | Right-drag, middle-drag, Shift + left-drag, or enable **Rotate / pan** and left-drag |
| Toggle rotation tool | **Rotate / pan**; choosing a brush disables this toggle |
| Zoom orbit | Mouse wheel, **+**, or **−** |
| Explore a chosen surface point | **Alt + left-click** on the planet in God view |
| Explore current facing region | **Explore** button (orbit direction) |
| Return to globe | **God view** button (or **Esc** in Bird) |
| Enter Bird mode | **Bird** top-bar button from God view or Explore |
| Steer the bird | Drag in the viewport: horizontal = bank, upward = climb; springs back on release |
| Move the chase camera | Wheel, **+**, **−** (2.6–12 m boom) |
| Look in survey | Drag in the viewport (any pointer button) |
| Move in survey | **W/A/S/D** or arrow keys; on-screen pad on narrow screens |
| Ascend / descend | **E / Q** (or the pad's + / −) |
| Boost travel | Hold **Shift** (5× speed) |
| Change survey altitude | Wheel, **+**, **−** |
| Use controls | Top bar: **Tools** (narrow layouts), **God view**, **Explore**, **Bird**, **+**, **-**, **Save**, **Export**, **Import**; panel: brush grid, sliders, **Random**, **Generate**, **Blank ocean**, **Undo**, **Redo** |

### Keyboard

| Shortcut | Effect |
|---|---|
| Ctrl+S / Cmd+S | Save to localStorage (`living-planet-world-v2`) — works even while an input is focused |
| Ctrl+Z / Cmd+Z | Undo (ignored while an input/textarea/select is focused) |
| Ctrl+Shift+Z / Cmd+Shift+Z | Redo (same focus rule) |
| WASD / arrows in survey | Tangent movement |
| Q / E in survey | Descend / ascend |
| Shift in survey | 5× speed |
| W/↑ / S/↓ in Bird | Climb / dive (change commanded flight-path angle; holding climb without flapping stalls) |
| A/← / D/→ in Bird | Bank left / right (auto-levels on release; 60° max) |
| Space (or F) in Bird | Flap: thrust + raises trim to level, accelerating and climbing with W |
| Shift (hold) in Bird | Tuck wings: lower drag/wing area, speeds a dive |
| X (or B) in Bird | Air brake: increases drag, slows flight |
| R in Bird | Relaunch at 170 m AGL, 26 m/s (manual reset) |
| Esc in Bird | Return to God view |

Bird keys apply only in Bird mode and are handled before survey keys; Ctrl/Cmd/Alt combos are left alone. There are still no implemented `1/2/3` mode shortcuts, pointer lock, bookmark keys, pause menu, or key-remapping UI. `blur` or a hidden tab clears held keys, mouse steering and active gestures; keyup clears individual keys. Touch/pointer pad buttons drive the same held key codes, and the Bird Reset button calls relaunch.

## 3. Generator controls (new in v2)

| Element | Behavior |
|---|---|
| `#seed` number input (0…4294967295, step 1) | Seed used when **Generate** (or **Blank ocean**) is clicked. `syncUI` writes `world.seed` into the field on world changes unless the field currently has focus |
| `#random-seed` **Random** button | Picks a random unsigned 32-bit seed (`crypto.getRandomValues` when available, else `Math.random`), fills `#seed`, and immediately generates using the current Land % and Style |
| `#land` slider (10–80%, step 1, default 38) + `#land-out` | Target land percentage for generation. Dragging only updates the output label — it does **not** regenerate or mark the world dirty. On Generate/Blank ocean it is rounded/clamped to 10–80 and sent as `landFraction = value/100` |
| `#style` select (`continents`, `archipelago`, `highlands`) | Generation style. Changing it alone does not regenerate. Passed with Land % when generating |
| `#generate` **Generate** | Reads the seed field. A valid integer in `[0, 4294967295]` is used; an empty/invalid value causes a fresh random seed to be picked and written into `#seed`. Reads Land % and Style, shows the loading overlay (`Sculpting continents and rivers…`) for one painted frame, bakes the grid synchronously, then replaces the world as one undoable action, preserving the current world **name** and **sea level** |
| `#blank` **Blank ocean** | Uses the valid seed field value (or the current world seed if invalid/empty), current Land/Style settings, and current name; creates a generator-2 blank ocean canvas (`generated: false`, `grid: null`, empty strokes) via `newWorld(seed, false, …)`. Sea level resets to 0. Undoable; toast `Blank ocean created · Undo to restore` |

Generate flow details:

1. `generating` guard ignores re-entrant clicks while baking.
2. `showLoading()` clears `#loading-error` and makes `#loading` visible.
3. `nextPaint()` waits one `requestAnimationFrame` plus `setTimeout(0)` so the overlay paints before the synchronous bake.
4. `generateWorld(seed, settings)` bakes at default `gridN = 128`. `next.name = world.name`, `next.sea = world.sea`.
5. `replaceWorld(next, { record: true })` records undo, compiles, clears/awaits trees, calls `terrain.setWorld(compiled, { dirtyCaps: null })`, syncs UI, marks unsaved.
6. Overlay hides and toast shows `Generated a new procedural planet · Undo to restore`. On failure, overlay hides and an error toast is shown.

UI sync (`syncUI`) runs on every world replacement (load, import, undo/redo, Generate, Blank ocean, name/sea changes where applicable) and updates `#name`, `#sea` (slider clamped −500…+500, output shows true `world.sea + ' m'`), `#seed` (unless focused), `#land` (clamped/rounded 10–80), `#land-out`, `#style`, undo/redo disabled states, and `#world-state`. `#world-state` renders:

```text
Generated terrain · seed 17 · 38% land
0 edits
```

or `Ocean canvas · seed 13428`; the `· N% land` suffix is shown only for `generated && generator === 2`. It counts saved dabs (`world.strokes.length`), not gestures.

## 4. Painting and editing input

- Pointer down in God view starts either a paint gesture (left button, no Shift, Rotate off) or a camera drag. Alt+left-click in God view picks a surface point and switches to survey there.
- While dragging, `getHit(e)` raycasts active terrain meshes first and falls back to the analytic 100 km sphere. Each hit appends a dab unless the saved + pending dabs reach `MAX_STROKES = 1600`.
- **Great-circle interpolation:** if the angular gap between the last dab direction and the new hit exceeds `step = 0.21 × brushRadius / RADIUS`, intermediate dabs are inserted with `slerpDirection`, so fast drags do not leave gaps. The final dab sits exactly at the hit.
- Pointer up commits `{ ...world, strokes: [...world.strokes, ...gesture.dabs] }` via `replaceWorld(next, { record: true, dirtyCaps })` where `dirtyCaps = dabs.map(s => ({ d: s.d, r: s.r }))`. This is one undo step. If the dab cap is reached, a toast says `Prototype edit limit reached. Export or undo edits.` Cancel (`pointercancel`/`lostpointercapture`) discards uncommitted dabs.
- Brush radius slider: 0.3–55 km (stored metres 300–55,000), strength 5–100% (stored 0.05–1).
- Biome tools (`forest`, `grass`, `desert`, `snow`) do not create land. In generator 2 an eligible dab needs local influence `a > 0.05`, terrain above `sea + 28`, not ocean, not lake; later eligible dabs replace earlier ones. Generator 1 files keep the legacy 0.20/0.22 threshold behavior.
- Land/Ocean tools in generator 2 target heights relative to current sea level (`sea + 360…` / `sea − 420…`). In generator 1 files they keep legacy absolute targets.
- **Sea level** slider (`#sea`, −500…+500 m): `oninput` updates the label; `onchange` (on release) commits `replaceWorld({ ...world, sea: +value }, { record: true })`. Out-of-range imported sea levels display truthfully in the label while the thumb is clamped.
- **Sun angle** slider (0–360°, default 45°): rotates directional light azimuth immediately; not part of the saved world or undo history.
- **Name** field (`maxlength="80"`): `onchange` trims, substitutes `Untitled world` if empty, mutates `world.name` directly, marks unsaved; no undo snapshot.

## 5. Save, reload, migration, import, export

- **Save** (button or Ctrl/Cmd+S): writes the canonical v2 world JSON to `localStorage['living-planet-world-v2']`; success sets status `Saved locally` and toast `World saved on this device`. A storage failure (quota/privacy) shows `Local save failed. Export a world file instead.` and leaves the world in memory/exportable.
- **Reload:** startup reads `living-planet-world-v2`; if absent reads `living-planet-world-v1` and migrates it via `validateWorld` (v2 record with `generator: 1`). A successful restore shows toast `Local save restored`. A corrupt save is copied to `<key>-backup` and the app boots a fresh v2 blank world with toast `The saved world could not be read. A backup copy was kept.` (or without the backup clause if the copy failed). The loading overlay hides once tiles are visible (or after 8 s), then shows that boot toast.
- **Import** (button → hidden `#file` input): accepts files up to 2,500,000 bytes; validates, canonicalizes, and replaces the world as one undoable action; toast `World imported successfully`. Errors are shown in a toast (e.g. `Unsupported or damaged planet file.`, `Invalid terrain stroke.`, `World file is too large`, JSON parse message) while the current world stays intact. Legacy v1 files import as generator 1.
- **Export**: downloads pretty-printed canonical v2 JSON as `<sanitized-name>.planet.json`; toast `World file exported`.
- Import is not autosaved; the world shows `Unsaved changes` until Save. Export does not clear that status.
- **Undo / Redo** buttons and shortcuts restore full world snapshots (up to 35), including generator, settings, grid, and strokes, and mark the world `Unsaved changes`.

## 6. Exploration

Entering survey (Alt-click a hit point in God view, or the **Explore** button at the current orbit direction) resets altitude to 3,200 m above sampled surface, pitch to −0.24 rad, yaw to 0.25 rad. Movement is tangent on the sphere with speed `(22 + 0.075 × surveyHeight) × boost` m/s, where boost is 5 while Shift is held. Q/E change altitude by `max(12, 0.8 × surveyHeight) × dt`; altitude clamps to 3–60,000 m. Wheel/± zoom multiplies survey height by `exp(clamp(delta,−220,220) × 0.0015)` or 0.7/1.43.

Each frame the camera's origin is `normal × (RADIUS + field.surface + surveyHeight)`. It follows lakes/sea like terrain; it does not collide with trees or meshes. Returning to God view copies the survey direction into orbit longitude/latitude and sets orbit altitude to at least 8,000 m (or survey height + surface + 5,000 m). There is no animated transition.

At the exact poles, `basis()` substitutes fixed X east, so heading continuity across poles remains unproven (LP-10).

## 6b. Bird flight

Entering Bird uses **Space** (flap) with **W/S** (climb/dive) to change energy: flapping adds up to 10.5 N along the flight path and raises the commanded path by +5.7° to level; W sets a +8° climb path alone (+13.8° with flap); S sets a −37° dive (−41° with tuck); neutral is a −5.7° glide. The trim controller solves angle of attack for the lift needed to track the commanded path, bounded by the wing's stall curve; holding climb without flapping bleeds speed until lift collapses (stall banner appears) and a dive/flap recovers. Banking to 60° tilts lift, turns the heading and carries 1/cosφ load, so hard turns cost induced drag and speed unless flapping. Air density falls exponentially with elevation above sea level, raising true stall speed at altitude. Ocean/terrain contact within 1.2 m snaps to the surface, records impact speed, toasts `Splash!`/`Crash!`/`Touchdown! Re-launching in a safe glide…`, freezes for 1.35 s and relaunches safely at 170 m AGL/26 m/s (`Back in the air — safe glide`). **R** relaunches immediately (`Relaunched in a safe glide`). **Esc** or **God view** exits to orbit at the bird's location; **Explore** exits to survey with the bird's tangent heading. Importing, undoing or changing the world exits Bird to God view first. See docs 05 §10B for equations and camera details.

## 7. HUD and responsive layout

Bottom status strip: **Mode** (`God` / `Survey` / `Bird`), **Altitude** (AGL above sampled surface; bird telemetry AGL in Bird), **Location** (lat/lon of camera in God/Survey, of the bird radial in Bird), **Terrain** (`N tiles`, plus `· M trees` when vegetation is visible), **Save** status, **Frame rate**. FPS is computed from the real unclamped frame interval (the smoothed interval uses `min(rawDt, 2)` seconds), so long stalls are no longer hidden at 20 fps; it remains an informational HUD readout, not a benchmark. Worker/queue diagnostics are exposed through `planetDebug.stats()` (workers, pending, fallback) rather than the compact HUD.

In Bird mode a top-centre glass **flight HUD** (`#flight-hud`, updated every 80 ms) shows Airspeed (km/h), Above ground (m), Climb (signed m/s), Heading (000–359°), a wing cell with mode label (Gliding / Flapping / Tucked dive / Air brake / Stall / Impact), flap %, and a load-factor lift bar coloured good/low/stall. A help strip (`#flight-help`) lists keys on desktop; `#stall-banner` appears when stalled and is not grounded/crashed. Bottom HUD still shows mode/altitude/location/terrain/save/FPS.

On widths ≤ 760 px the **Tools** button appears and toggles `.collapsed` on the panel; survey shows the on-screen movement pad; Bird hides the help strip, compacts the flight HUD to a five-cell row below the header, and shows the 3×3 `#bird-pad` (Climb, Flap, Dive, ◀, Tuck, ▶, Brake, Reset) above the status strip; the legend and tip hide. Automated checks at 390×780 verify the Tools toggle, that the Bird HUD/pad/status do not overlap, and that touch Flap drives physics. There is no pinch-to-zoom implementation or comprehensive touch camera support; mobile performance is unverified.

The loading overlay (`#loading`) contains `#loading-msg` and `#loading-error`. At boot the dynamic import catch writes startup/import errors there.

## 8. World actions summary

| Action | World change | Undoable? |
|---|---|---|
| Paint gesture | Appends dabs (interpolated), dirty caps for affected tiles | Yes, one step per gesture |
| Generate | New v2 generated world with baked grid; keeps name and sea; settings from controls | Yes |
| Random | New random seed filled into `#seed`, then same as Generate | Yes |
| Blank ocean | New generator-2 blank canvas, no grid, no strokes; keeps name/seed (field or current) and settings; sea resets to 0 | Yes |
| Sea slider release | Updates `world.sea` | Yes |
| Name change | Updates `world.name` | No |
| Sun slider | Light only | No |
| Import | Canonicalized imported world | Yes |
| Undo / Redo | Restores snapshot | — |
| Bird flight/relaunch | None (world stays byte-identical; mode/flight state ephemeral) | No |

There is no confirmation dialog before replacing a world; in-memory undo is the recovery path until reload. Export backups before extensive experiments.

## 9. Repeatable acceptance flows

1. **Seeded generation & styles:** enter seed 17, Land 38, Continents, Generate; verify `#world-state` reads `Generated terrain · seed 17 · 38% land`, grid is n=128 u16q, sampled land share ≈ 38%, biomes include lake/forest/grass/ocean, mountains exceed 1,200 m. Repeat with seed 42 / 60% / Archipelago and seed 2026 / 30% / Highlands.
2. **Random seed:** click Random; `#seed` matches `world.seed`, style/land carry over, world generates.
3. **Interpolation & undo:** slow drag should add many dabs; a single-step fast drag should add ≥ 3 dabs; Ctrl+Z / Ctrl+Shift+Z and Undo/Redo buttons restore dab counts.
4. **No blank frames:** run a RAF monitor over `planetDebug.stats().tiles` across zoom, paint, undo/redo, sea level, generation; zero frames with 0 tiles.
5. **Legacy fidelity:** import `examples/painted-island.planet.json` (or put it at `living-planet-world-v1` and reload); world becomes v2 generator 1 with `grid: null`, 5 strokes, six-key field samples, terrain visible.
6. **Save & reload:** name the world, Save (`living-planet-world-v2` contains it), reload; seed, grid elevation string, strokes, name, settings restore.
7. **Import/export:** import a v2 generated file; reject `{"version":99}` with toast and unchanged world; import legacy file; Undo returns prior world; export downloads a file that `validateWorld` accepts.
8. **Corrupt save recovery:** replace localStorage v2 value with invalid JSON, reload; backup key contains the raw text, fresh blank world boots, toast visible.
9. **Explore forest:** find a forest sample, center on it, Alt-click to enter survey, hold W to move, descend with Q, wait for tree patches; `planetDebug.stats().trees > 0`.
10. **Mobile layout:** 390×780 viewport shows Tools toggle; clicking it collapses the panel.
11. **Bird flight:** on a blank ocean click **Bird**; verify Mode `Bird`, flight HUD, panel hidden; hold **Space+W** to climb with thrust; bank with **D**; hold **S+Shift** to tuck-dive until ocean impact shows `Splash!` and auto-relaunches at 170 m; **R** relaunches immediately; **Esc** returns to God view, restores panel/buttons and leaves `getWorld()` identical. On mobile the flight HUD sits below the header, the bird pad sits above the status bar, and touch Flap works.
12. **Bird stall (manual/hardware):** hold **W** without flapping until speed falls below stall speed; stall banner appears, then **Space** + **S** recovers. Unit tests cover the same law deterministically.
