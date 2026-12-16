# Bird Flight (Three.js) — Design

**Date:** 2026-12-15
**Status:** Approved direction: user asked to “let me fly around as a bird with real world physics for flight” and then “rebuild this fully in 3js”.

## Intent

Add a third play mode, **Bird**, to Living Planet. The player flies a fully procedural
Three.js bird over the same 100 km-radius world with the same deterministic terrain,
trees and saves. Flight is a real force-based model (gravity, lift, drag, thrust, stall,
banked turns, altitude-dependent air density), not a free-flying camera.

## Approaches considered

1. **Puppeted survey camera** — reuse the Explore camera, hide it and add a bird-shaped
   HUD marker. Cheap, but no physics and rejected by the request.
2. **Arcade glide** — velocity follows input directly with fake gravity. Easy to control
   but stalls, dives and banking do not emerge from forces; rejected as not “real world”.
3. **Hawk-like Newtonian flight (chosen)** — planet-centred SI state (`p`, `v`, bank,
   controls) integrated with semi-implicit Euler at ≤1/120 s substeps. Lift/drag come
   from speed, air density and angle of attack; flapping gives thrust; banking tilts lift
   and turns the bird; low speed / excessive AoA stalls. A procedural articulated raptor
   and a chase camera read the physics state.

## Physics contract (`project/src/bird-flight.mjs`, pure JS)

- Constants for a ~3.6 kg raptor, 2.1 m wingspan, 0.62 m² wing area.
- `ρ = 1.225 · exp(−max(0, elevationAboveSea)/8500)`.
- `q = ½ρV²`; `CL(α)` linear up to `α_stall` then drops; `CD = CD0 + k·CL² + stall drag`.
- Forces: gravity toward planet centre, lift perpendicular to velocity and rolled by bank,
  drag opposite velocity, flap thrust along velocity (thrust fades toward top speed).
- Controls: `pitch` (−1 dive … +1 climb, changes trim AoA), `bank` (−1 left … +1 right,
  limited to ±60° with auto-level on release), `flap` (0..1 thrust), `tuck` (Shift-like
  low-drag wing tuck), `brake` (air brake).
- Surface callback receives unit direction and returns surface elevation above `RADIUS`;
  terrain/water contact snaps to a clearance margin, never tunnels, records impact.
- Telemetry: speed, AGL altitude, vertical speed, heading, AoA, bank, flight path angle,
  lift/drag/thrust, load factor, glide ratio, stall severity, grounded/crashed/impact,
  flap/tuck/brake powers, orientation basis + quaternion, energy and density.
- No Three.js, DOM, storage or randomness in the physics module. Same inputs → same state.

## Visual contract (`project/src/bird-assets.mjs`, Three.js 0.160.1)

- Procedural golden-eagle/peregrine raptor, local +Z forward, +Y up, +X left, origin at body.
- Parts: lofted body, head/neck with pale nape, hooked golden beak with dark tip, glossy
  eyes, tucked talons, fanned tail with dark band, and two-segment wings with layered
  coverts, secondaries and separated dark “fingered” primaries.
- Deterministic, non-indexed, vertex-coloured geometry; shared flat-shaded feather
  material (double-sided), keratin beak/feet material and glossy eye material.
- Rig: shoulder pivots, elbow/wrist sub-pivots, tail pivot, head pivot. `update()` poses
  flap cycle (up/down stroke with lagging outer wing), glide dihedral, tuck sweep/fold,
  brake tail fan, head counter-bank. Approx. 1,500 triangles, cached geometry/material.
- Rendered at `physics.position − cameraOrigin` under the existing sun/hemisphere/fill
  lights; visible only in Bird mode.

## Game integration (`project/src/game.mjs`, `index.html`, `style.css`)

- Mode `'bird'` alongside `'orbit'`/`'survey'`, entered by a top-bar **Bird** button
  (inline SVG raptor icon) or Explore → Bird; `Esc` returns to God view preserving
  panel/input ownership. World panel hides; touch flight pad appears on narrow screens.
- Spawn from current view: direction under God view or Explore point; tangent forward
  from Explore yaw or north/east basis; safe AGL (≥ 160 m) above sampled surface; speed 26 m/s.
- Chase camera behind/above with boat/wing-level spring, speed-responsive FOV, banked roll,
  terrain-clearance clamp, wheel/± camera distance. Camera drives `worldEye`/`origin` so
  terrain, trees and atmosphere continue to stream; `terrain.update` receives `'survey'`.
- Keys: W/↑ climb, S/↓ dive, A/D or ←/→ bank, Space flap, Shift tuck, X air brake, R
  relaunch, Esc God view; drag steers, wheel zooms chase. Blur clears inputs. Touch pad
  exposes climb/dive/left/right/flap/tuck/brake. Typing in inputs never flies.
- Crash/water contact triggers a short toast and automatic safe relaunch. Replace/import/
  undo/generate while flying exits Bird to God view safely. Flight state is never saved.
- Flight HUD glass strip (Speed km/h, Altitude AGL, Vario, Heading, Lift/Flap bar, bank/AoA)
  with stall/low-lift banner; bottom Mode reads `Bird`. Update ≥10 Hz.
- Debug `planetDebug.stats()` adds `bird` telemetry for QA; existing fields unchanged.

## Non-goals / limits

No thermal/ridge-lift weather simulation, landing/perching, multiplayer, collisions with
trees, saved flight state, or flight on foot. Trees still stream within the 200-patch
local disc and hide above 1,300 m AGL.

## Verification

- Unit: existing 54 tests + new `bird-flight.test.mjs` and `bird-assets.test.mjs` via
  `node --test tests/*.test.mjs`.
- Browser: playthrough adds Bird section (enter, fly, climb, bank, stall/recovery, crash/
  relaunch, exit), visual review adds chase-camera screenshots + mobile, smoke stays clean.
- Rebuild offline/CDN standalone prototypes byte-deterministically, refresh edition-5
  manifest, CI/Pages green, live smoke on GitHub Pages.
