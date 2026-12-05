# Example worlds

These are newly authored, non-personal fixtures for the receiving agent. They are not recovered player saves. All use save version 1 and the fixed 100000 m radius.

| File | Purpose | Seed | Dabs |
|---|---|---:|---:|
| `blank-ocean.planet.json` | Minimal starting ocean canvas | 13428 | 0 |
| `generated-world.planet.json` | Repeatable seeded terrain for comparison | 17 | 0 |
| `painted-island.planet.json` | Authored land, raised terrain, forest, and a small grass clearing | 44 | 5 |

Import a fixture using the game's Import button. Export or otherwise preserve an existing user world first; the import changes the active in-memory world and saving afterward uses the single local slot.

The painted fixture is centered near 14.3239° N, 26.9290° E, close to the prototype's default orbital direction. At its main land/raise center, the current CPU field returns roughly 1073.385 m of terrain elevation and forest biome. These are deterministic data checks, not a claim about a screenshot or terrain collision.

Run `node tools/check-examples.mjs` from the handoff root to validate all fixtures using the actual runtime importer, JSON round-trip, and sampled terrain/tree checks. The schema at `schemas/planet-v1.schema.json` is a structural companion and cannot express the importer’s direction-vector norm check.
