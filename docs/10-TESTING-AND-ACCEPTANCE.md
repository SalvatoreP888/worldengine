# Testing and acceptance guide

## 1. Evidence boundaries

The original prototype contains nine Node tests of the world-data module. The parent agent reran them during handoff preparation using Node **24.22.3** and npm **11.19.1**, reporting **9 passed, 0 failed**. Treat the raw verification log included by the parent as the execution record; this document's author performed a separate static review and did not execute browser gameplay tests.

The earlier build reported a standalone dependency-error-screen test and JavaScript syntax checks, while actual 3D rendering was blocked by unavailable dependencies in that environment. The pinned Three.js package has now been recovered for this handoff. A recovered package is not a rendered-game test. Any later WebGL checks must be described by their actual scope and evidence.

The user's positive prototype feedback should guide preservation of the experience. It supplies neither a named hardware benchmark nor an exhaustive acceptance record.

## 2. Reproduce the baseline

Work from `project/`, leaving `originals/` intact. Use the bundle's setup instructions for the local or offline dependency route. The original project has one runtime dependency, `three@0.160.1`, and no Vite/TypeScript build step.

```bash
cd project
node --version
npm --version
npm test
node --check src/world.mjs
node --check src/game.mjs
node --check server.mjs
npm start
```

Install the dependency according to the handoff setup before the browser step. `npm test` does not itself need Three.js because it imports only `world.mjs`.

The development server binds to loopback and normally uses port 5173. Open the URL it prints in a WebGL-capable desktop browser. Use a disposable test profile for destructive storage or corruption scenarios. Do not erase the user's existing browser save as a test setup shortcut.

For every test session record:

- Date, package/source revision or SHA-256 manifest, and any local changes.
- OS, browser and version, CPU, GPU, RAM, and graphics-driver information where available.
- Viewport size, device-pixel ratio, browser zoom, and power mode.
- Seed, `generated` flag, sea level, stroke count, and the exported fixture used.
- Console errors/warnings and whether a screenshot, video, or performance trace exists.
- Test ID, expected behavior, actual behavior, result, and unresolved limits.

## 3. What the nine existing tests prove

Source: [project/tests/world.test.mjs](../project/tests/world.test.mjs).

| Test name | Coverage | What it does not prove |
|---|---|---|
| `100 km radius and ocean-covered blank world` | Radius constant, calculated surface area, and sampled blank-ocean field | A rendered globe or complete exhaustive coverage |
| `painting changes geography and can restore ocean` | Land, raise, forest, and ocean behavior at a chosen direction | DOM strokes, ray picking, brush preview, or mesh updates |
| `paint stroke is localized on a sphere` | An opposite-side sample remains unchanged | Every boundary point or all brush sizes |
| `seeded terrain deterministic and contains land and sea` | Matching canonical field results for the same seed across a sampled grid | GPU determinism, performance, or future generator compatibility |
| `neighbor cube faces use the same global surface and agree at shared vertices` | Selected shared face-edge coordinates and field equality | Every cube edge/corner, normals, mesh winding, unequal-LOD cracks, or collision |
| `coarse and fine tiles share exact common sample coordinates` | Matching samples for one parent/child arrangement | Smooth LOD transitions, worker ordering, or rendered triangle interpolation |
| `face projection inverts the cube sphere` | Three interior coordinates on each face round-trip | Full boundary/pole input behavior |
| `versioned save round trip keeps terrain and tree identity` | Serialization/validation preserves sampled geography and tree IDs | Browser storage, file picker/download behavior, camera persistence, or migrations |
| `invalid or unsupported save rejected` | A wrong radius, wrong version, and one malformed stroke are rejected | Every validator branch, file-size handling, failure recovery, or normalized-direction semantics |

Keep these tests. They validate useful invariants without requiring a GPU. Expand them only to cover concrete discovered risks; avoid tests that simply copy the implementation's current formula and call that correctness.

## 4. Browser acceptance matrix

These are **tests to execute**, not claims that v0.1 passes them. `P1` and `P2` refer to the issues documented in [09-KNOWN-ISSUES.md](09-KNOWN-ISSUES.md).

### A. Start and create

| ID | Action | Required result / evidence |
|---|---|---|
| B01 | Start from a clean test origin and load the source project | Loading overlay disappears; globe and controls render; no uncaught errors. Capture a screenshot. |
| B02 | Load the standalone with its dependency reachable | Same baseline controls and world behavior. Record CDN/origin differences; do not assume shared saves. |
| B03 | Block the dependency in a disposable test | A readable startup failure appears, without a false success state or endless unlabeled spinner. |
| B04 | Generate a seeded world, export it, restart, and import | Repeatable continent, mountain, and biome layout. Capture before/after at the same sampled locations. |
| B05 | Select Blank ocean after edits, then Undo | Blank state appears; Undo restores the prior world definition. No permanent data loss. |

### B. Painting and world manipulation

| ID | Action | Required result / evidence |
|---|---|---|
| E01 | Paint land with a click and a drag | Terrain changes after release; one gesture corresponds to one undo action. The ring indicates the selected region. |
| E02 | Paint across a face edge and near a cube corner | Geographic edit remains continuous. Record surface and shading seams separately. |
| E03 | Use a small brush while dragging quickly | Check for gaps caused by missing intermediate dabs. File a targeted issue if visible. |
| E04 | Use Raise/Lower repeatedly, then ocean paint | Elevation and wet/dry appearance change consistently with the canonical field. |
| E05 | Paint forest, grass, desert, and snow on exposed land | Correct biome overrides appear; underwater or shoreline exclusion follows current rules. |
| E06 | Test biome strength at 20%, 21%, 22%, 23%, and 85%, overlapping earlier paint | Document the current threshold behavior; validate a future fix against the chosen design contract. |
| E07 | Move sea level through both extremes; undo and redo | Shorelines, tree eligibility, and height sampling update coherently. Save/export retains the selected value. |
| E08 | Commit an edit immediately after an LOD selection; inspect recording frame-by-frame | No undesired whole-planet disappearance in the corrected implementation. Baseline behavior may expose LP-02. |
| E09 | Paint a raised silhouette near the planet limb | Picking follows visible terrain, including parts beyond the base radius; verify LP-06. |
| E10 | Reach the prototype dab limit in a generated fixture | Edit limit is clear; prior world remains usable, saveable, and undoable. No silent corruption. |

### C. Camera, movement, and detail

| ID | Action | Required result / evidence |
|---|---|---|
| C01 | Orbit by right-drag, Shift-drag, and Rotate tool; zoom by wheel and buttons | Predictable camera movement and no accidental paint during explicit rotation. |
| C02 | Alt-click a land destination and use Explore at the current point | Survey opens at the intended geographic position, currently with the implementation's preset clearance. |
| C03 | Move with WASD/arrows, adjust height with Q/E, and boost with Shift | Controls behave as documented; releasing keys or losing window focus stops continued input. |
| C04 | Move through a region in both directions and return after leaving | Major terrain and stable vegetation placement agree at the same world addresses. |
| C05 | Descend from orbit through high flight to 3–10 m over rugged terrain | Record LOD changes, hovering/intersection relative to triangles, and terrain readiness. Corrected implementation keeps safe visible clearance. |
| C06 | Traverse each cube edge, corners, the opposite side, and both poles | No unintended camera roll/heading flip, cracks, or coordinate discontinuity. Use both low and high altitude. |
| C07 | Switch Survey → God → Survey repeatedly | Mode labels, panels, pointer behavior, and location remain understandable. Document intentional altitude/heading resets. |
| C08 | Descend through the tree visibility threshold and ascend again | Record tree popping and coverage. Stable IDs remain the same when the area is revisited. |
| C09 | Inspect all six terrain faces with wireframe and normal-debug views in a temporary development build | Surface orientation and skirt faces are correct; do not globally reverse winding without evidence. |
| C10 | Change sunlight, modes, and altitude across atmosphere thresholds | Record abrupt visual changes separately from geometry or coordinate bugs. Preserve readability. |

### D. Save, restore, and recovery

| ID | Action | Required result / evidence |
|---|---|---|
| S01 | Save a named edited world; reload the same origin | Current v1 world fields restore accurately. Record that camera, sun, and undo state are not part of v1. |
| S02 | Export → retain the actual file → import into a fresh origin | Versioned terrain and biome changes are equivalent. The downloaded bytes parse and validate. |
| S03 | Import wrong radius/version, malformed JSON, malformed strokes, and an over-size file | Useful error; current in-memory world is preserved; no partial replacement. |
| S04 | Import direction vectors with norms 0.9, 0.95, 1, 1.05, and 1.1 | Document accepted values and actual brush effect; future validation fixes must enforce a clear invariant. |
| S05 | Force local-storage write failure in a disposable profile | Failure is reported and in-memory world can still be exported. |
| S06 | Put corrupt JSON in a disposable test slot and reload | Baseline silently falls back to blank; future recovery implementation must explain the failure and retain recoverable original bytes. |
| S07 | Open two tabs on the same origin and save different worlds | Record last-writer behavior; future conflict handling must be deliberate. |
| S08 | Edit, undo, redo, then export | Export contains the visible committed world; undo stack boundaries are respected. |

### E. Browser lifecycle and layout

| ID | Action | Required result / evidence |
|---|---|---|
| U01 | Focus the world-name field and sliders while in survey | Text/input controls own input; no unintended movement or world edit. |
| U02 | Cancel a pointer gesture, leave/reenter the viewport, and lose focus mid-input | No stuck paint or motion. Repeat with a mouse, touch, and trackpad where supported. |
| U03 | Resize at 1440×900, 1280×720, and a narrow portrait viewport | Controls remain reachable; the scene remains primary; overlays do not obscure essential actions. |
| U04 | Use only keyboard where practical; inspect focus indicators and labels | Missing keyboard-accessible operations are explicitly tracked; focus does not disappear into the canvas. |
| U05 | Trigger WebGL context loss in a test build/profile | Clear state and safe save/export instructions. Current code requires refresh; do not call this automatic recovery. |
| U06 | Leave the tab in the background, return, then continue input | No unexpected jump or stuck input; timing and UI resume sensibly. |

## 5. Performance measurement

The current FPS HUD uses a clamped simulation interval and can conceal long stalls. Use browser performance tooling or a separate unclamped timing probe for evidence. Do not publish an FPS claim based only on that HUD.

Use a fixed exported world and a repeatable route. Record at least:

| Scenario | What to record |
|---|---|
| Blank orbit | Startup time, steady frame time, draw calls, triangles, allocations |
| Generated orbit and repeated rotation | Visible/cached tiles, queued work, frame spikes, memory stability |
| Continuous descent to the forest | Tile/vegetation generation latency, LOD popping, GPU load |
| Low survey movement through dense forest | Frame-time distribution, tree batches, near-surface clearance |
| Paint/undo/redo after increasing stroke counts | Commit latency, maximum stall, blank-terrain interval, cache rebuild cost |
| Long repeated route | RAM/VRAM trends, cache counts, object disposal behavior, periodic stalls |
| Opposite hemisphere and pole route | Precision, orientation, lighting consistency, streaming stability |

For a first reproducible pass, a 60-second capture per principal scenario is a reasonable working protocol; use longer runs only when investigating accumulation or leakage. Select actual performance budgets after measuring named target hardware. No frame-rate or hardware minimum has been established by this bundle's source alone.

Useful diagnostic observations already exposed by the runtime:

```js
planetDebug.stats();
planetDebug.getWorld();
planetDebug.sample([0, 0, 1]);
```

`stats()` returns mode, visible tile count, cached tile count, tree count, fixed radius, and global eye coordinates. It does not provide GPU timings, queue length, collision readiness, or memory use. `getWorld()` returns a clone; modifying it does not update the running planet. `sample()` normalizes its direction and returns the canonical field, which is not a rendered-triangle intersection.

## 6. Targeted automated additions

Prioritize tests that close the known risks:

1. **Rendered geometry orientation and seam tests:** all six face mappings, all shared edges/corners, mixed LOD edge topology, normal continuity, and skirt orientation. Separate exact position equality from visual continuity.
2. **Picking regression:** a ray that intersects elevated terrain but misses the base sphere must still select that terrain once LP-06 is fixed.
3. **Biome threshold regression:** weak paint must follow the chosen categorical/blended contract and must not unexpectedly erase a valid earlier override.
4. **Import semantics:** require normalized brush directions; exercise every boundary condition, unsupported version, and file-size route.
5. **Save recovery integration:** invalid stored JSON, failed writes, backup restoration, and future format migration. Use isolated browser state.
6. **World identity across scheduling:** once workers exist, vary job completion order and reject stale revisions without changing canonical geography or tree IDs.
7. **Terrain readiness integration:** edits and mode changes retain safe visible geometry while replacement data is pending.

Do not add a broad new test framework solely to test constants already covered. Choose the smallest tooling that exercises the actual failure path. Browser screenshots are necessary for canvas/WebGL regressions, but a screenshot alone does not validate save recovery, determinism, or interaction.

## 7. Acceptance gates for the next milestones

### Gate A — Reproducible current prototype

- Exact source and dependency version recorded.
- Existing nine tests and syntax checks pass.
- A real browser renders the source project and performs creation, exploration, save, export, and import.
- Representative screenshots and console findings are retained.
- Known limitations are reported without relabeling unimplemented features as finished.

### Gate B — Stable terrain foundation

- Paint commits retain a coherent visible surface.
- Close traversal maintains the defined clearance/collision contract.
- Face boundaries, poles, and differing LODs are traversable without demonstrated blocking defects.
- Real frame timings and memory trends are bounded for named target hardware.
- Repeated travel, editing, and reload preserve the same geography and object identity.

### Gate C — Safe creature expansion

- A bird avatar uses the same geographic location and terrain as God mode.
- Landing waits for a valid destination and relevant collision data.
- A walking animal is grounded by a tested collision solution, including slopes and terrain edits.
- Returning to God mode and saving/reloading preserves the documented state.
- Added animation and physics do not silently change the procedural world or break existing v1 save import.

## 8. Suggested result template

```text
Test ID:
Source/manifest revision:
Browser/OS/hardware:
Viewport/DPR:
Fixture/seed/stroke count:
Steps performed:
Expected behavior:
Observed behavior:
Result: PASS / FAIL / BLOCKED / NOT RUN
Evidence files:
Known limitations:
Follow-up issue:
```

Always distinguish a blocked test from a failed game behavior, and a passing unit test from a passing visual experience. Preserve the approved prototype while closing concrete gaps.
