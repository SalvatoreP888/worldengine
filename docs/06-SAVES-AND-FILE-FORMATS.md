# Saves and file formats

This is a source-grounded description of format **version 2** (the only format the current app writes) and the accepted legacy **version 1** input (migrated to canonical v2 with `generator: 1`).

**Primary sources:** `project/src/world.mjs` (`VERSION`, `RADIUS`, `TOOLS`, `STYLES`, `newWorld`, `generateWorld`, `makeStroke`, `compileWorld`, `validateWorld`, grid validation), `project/src/core.mjs` (`normalizeDirection`, base64), `project/src/grid.mjs` (`decodeGrid`), `project/src/game.mjs` (`STORAGE_KEY`, `LEGACY_STORAGE_KEY`, `MAX_IMPORT_BYTES`, `readStoredWorld`, `save`, `exportWorld`, import handler, `replaceWorld`, `undoWorld`, `redoWorld`).

## 1. What exists now

There are two ways to retain world state:

| Mechanism | Actual behavior |
|---|---|
| Save button / Ctrl+S / Cmd+S | Serializes the current `world` object into localStorage key `living-planet-world-v2` |
| Startup restore | Reads `living-planet-world-v2`; if absent reads legacy `living-planet-world-v1`; parses, validates, and uses the canonical v2 result |
| Corrupt-save handling | If parse/validation fails, copies the raw text to the read key plus `-backup` (`living-planet-world-v2-backup` or `living-planet-world-v1-backup`) and boots a fresh v2 blank world; a toast is shown once the loading overlay hides |
| Export | Downloads a pretty-printed JSON file of the current canonical v2 `world` object |
| Import | Reads one selected file (≤ 2,500,000 bytes), parses/validates it, canonicalises it, and replaces the current in-memory world as an undoable action |

This is still **one manual local slot**, regardless of the world's displayed name. Saving a differently named world writes to the same key. There is no autosave, named slot library, cloud sync, multi-tab conflict handling, or rotation of backups. A later Save overwrites `living-planet-world-v2` but does not delete `-backup` keys or the old v1 key.

Import is not an automatic local save. After importing, status becomes **Unsaved changes** until Save is clicked. Export does not mark the local slot as saved.

**v0.5.0 bird flight adds no save fields.** The Bird mode pose, velocity, bank, controls, crash countdown, chase-camera distance and flight HUD are ephemeral runtime state, like the camera; no format/version/schema change was made. Opening v0.2–v0.5 worlds, flying, relaunching and leaving God view leaves the canonical world record byte-identical (checked by the browser playthrough).

Startup details (`readStoredWorld`):

1. If `localStorage` is unavailable/throws, boot continues with a fresh v2 default blank world (`newWorld()`).
2. Read `living-planet-world-v2` first. Only when it is `null` (absent) does restore read `living-planet-world-v1`.
3. On success, `world = validateWorld(JSON.parse(raw))`, `saveStatus = 'Local save restored'`, and the toast `Local save restored` is shown after loading completes.
4. On failure, the raw text is written to `key + '-backup'` when possible, the world becomes a fresh default blank world, `saveStatus` stays empty, and the boot toast reads `The saved world could not be read. A backup copy was kept.` (or without the second sentence if the backup write failed). A corrupt v2 save does **not** fall back to a valid v1 save.
5. A legacy v1 save is restored as a canonical v2 record with `generator: 1`; it is not rewritten to the v2 key until Save. Until then the v1 key remains the source on next reload.

## 2. Canonical v2 world JSON

```json
{
  "version": 2,
  "generator": 2,
  "radius": 100000,
  "name": "Untitled world",
  "seed": 13428,
  "generated": false,
  "sea": 0,
  "settings": { "landFraction": 0.38, "style": "continents" },
  "grid": null,
  "strokes": []
}
```

A generated generator-2 world has `generated: true` and a non-null `grid`:

```json
{
  "version": 2,
  "generator": 2,
  "radius": 100000,
  "name": "Example - Generated World",
  "seed": 17,
  "generated": true,
  "sea": 0,
  "settings": { "landFraction": 0.38, "style": "continents" },
  "grid": {
    "n": 128,
    "encoding": "u16q",
    "scale": 0.25,
    "offset": -4200,
    "elevation": "<base64 of 6·129² little-endian uint16 codes>",
    "water": "<base64 of 6·129² little-endian uint16 codes>"
  },
  "strokes": []
}
```

Property order is not a compatibility requirement; whitespace is not meaningful. There is no binary container, compression, signature, or checksum. The grid buffers are the only large payload: default n=128 makes each base64 string 266,256 characters (pretty-printed world ≈ 533 KB). `grid.n` may be 16–192; larger grids grow as `(n+1)²` and can approach or exceed the browser's 2.5 MB import limit near n=192.

### Top-level field contract

| Field | Required on import? | Runtime acceptance | Meaning |
|---|---|---|---|
| `version` | Yes | Numeric `1` or `2` | Format version. The app always writes `2` |
| `generator` | v2 only | `1` or `2` | v2 files must carry it; v1 files have no generator field and become `1` |
| `radius` | Yes | Exactly numeric `100000` | Fixed base radius in metres |
| `seed` | Yes | Integer `0…4294967295` | Deterministic seed |
| `generated` | Yes | Boolean | `false`: ocean canvas; `true`: procedural baseline (`generator 1` legacy formula or `generator 2` baked grid) |
| `sea` | Yes | Finite number from `-2000` through `2000` | Sea level offset in metres |
| `name` | No | If a string, sliced to 80 UTF-16 code units (not trimmed); other types/absence become `Untitled world` | Display name and export filename source |
| `settings` | v2 only | Object with finite `landFraction` in `[0.05, 0.9]` and `style` in `continents`, `archipelago`, `highlands` | Generator-2 settings; required in v2 even for generator 1 / blank worlds. Unknown properties dropped |
| `grid` | v2 conditional | `null`, or valid `u16q` object when `generator === 2 && generated === true`; otherwise any non-null value is rejected | Baked elevation + water grid |
| `strokes` | Yes | Array of at most 1,600 valid dab objects | Ordered authored terrain and biome edits |

Canonicalisation rules in `validateWorld(input)`:

- **Version 1 input** (no `generator`/`settings`/`grid` expected; extra fields ignored): output `version: 2, generator: 1, settings: { landFraction: 0.38, style: 'continents' }, grid: null`, with `radius: 100000`, normalized name, `seed`, `generated`, `sea`, and validated strokes. The legacy recipe is evaluated by `src/v1.mjs`; the settings are placeholders and ignored by generator 1.
- **Version 2 input:** `generator` must be exactly 1 or 2; `settings` must be present and valid (unknown settings fields dropped); `grid` must be a valid grid only for `generator: 2 && generated: true`, and must be `null`/absent otherwise (generator 1 never carries a grid; generator-2 blank canvas never carries a grid). Unknown top-level fields are dropped. Output is `{ version: 2, generator, radius: 100000, name, seed, generated, sea, settings: { landFraction, style }, grid, strokes }`.
- **`name`:** imported strings are sliced, not trimmed (an empty string stays empty). In the UI, editing the name trims and substitutes `Untitled world` for empty; the input has `maxlength="80"`.
- **`sea` UI mismatch:** the sea slider ranges −500…+500 m in 10 m steps; an imported valid sea level outside that range is preserved in the world, and `syncUI` clamps only the slider thumb while `#sea-out` shows the true value. Moving the slider later writes a value in the slider range.

### Grid validation and encoding

`validGrid(encoded)` in `world.mjs` requires:

- `n` integer in `[16, 192]`;
- `encoding === 'u16q'`, `scale === 0.25`, `offset === -4200`;
- `elevation` and `water` are strings matching `/^[A-Za-z0-9+/]*={0,2}$/`;
- each decodes (via `atob`) to exactly `6 × (n+1)² × 2` bytes, i.e. `6 × (n+1)²` little-endian uint16 codes.

Value decoding (`grid.mjs` `decodeGrid`, run by `compileWorld`):

- elevation and water values = `code × 0.25 − 4200`;
- water code `65535` = **no inland water** (`NO_WATER = -99999` in memory);
- elevation code `65535` is invalid (throws `Invalid terrain grid.`); `validGrid` itself only checks lengths/base64, so that specific corruption is caught when the world is compiled.

Grid terrain is generated by `generateGrid` (see [04-WORLD-GENERATION.md](04-WORLD-GENERATION.md) for the recipe). It is quantised from Float32 with 0.25 m steps and offset −4200 (legal code range 0…65534 → −4200…12183.5 m, though generation clamps to [−4200, 5600]).

### Settings

```json
{ "landFraction": 0.38, "style": "continents" }
```

- `landFraction`: target share of land by area, default `0.38`; contract range `0.05…0.9`; UI slider range 10–80% in 1% steps and `readSettingsFromControls` clamps to that narrower range. `normalizeSettings` clamps finite values into `[0.05, 0.9]` and defaults non-finite values.
- `style`: `continents` (large warped landmasses, strong belts), `archipelago` (higher-frequency smaller islands, more coast), `highlands` (fewer, taller, stronger ridges). Default `continents`.
- Generator 1 stores default settings for canonical shape but ignores them. Changing land/style sliders alone does not modify the world or trigger generation until Generate/Blank ocean is clicked.

## 3. Stroke entries (dabs)

```json
{ "tool": "land", "d": [0, 0, 1], "r": 20000, "s": 0.85 }
```

| Field | Runtime acceptance | Meaning |
|---|---|---|
| `tool` | `land`, `ocean`, `raise`, `lower`, `forest`, `grass`, `desert`, `snow` | Authoring operation |
| `d` | Array of exactly 3 finite numbers; Euclidean length in `[0.9, 1.1]` | Planet-centred direction of the dab centre |
| `r` | Finite number in `[300, 55000]` | Surface brush radius in metres |
| `s` | Finite number in `[0.05, 1]` | Brush strength |

All four fields are required; unknown dab fields are dropped. **Direction normalization (LP-09 fix):** `validateWorld` passes each direction through `normalizeDirection`: if `| |d| − 1 | <= 1e-9` the components are kept bit-identical (so existing v1 golden worlds and already-unit files do not change); otherwise the vector is divided by its length. This applies to both format versions. Example: imported `[0, 0, 0.95]` becomes `[0, 0, 1]`; `[0.6, 0.8, 0]` stays bit-identical.

`strokes` preserves saved order (never sort it). One pointer drag can append many dabs; `world.strokes.length` counts dabs, not gestures. `compileWorld` adds derived `edge = cos(r / RADIUS)` (generator 2 also builds bucket index and decoded grid), and those derived fields are never written to the save.

## 4. Import pipeline and errors

The file picker accepts `.json` and `application/json` as hints; the handler does not require the `.planet.json` suffix or verify MIME independently.

Sequence (`$('file').onchange`):

1. Take the first selected file.
2. Reject if `file.size > 2500000` (`MAX_IMPORT_BYTES`) — exactly 2,500,000 bytes is allowed. This limit applies to **all** imports, including legacy v1 files (the v1 schema description still mentions the historic 1.5 MB limit; the runtime limit is 2.5 MB).
3. `JSON.parse(await file.text())`.
4. `validateWorld(parsed)` (canonical v2).
5. `replaceWorld(validated, { record: true })`: pushes the previous world on the undo stack, replaces `world`, recompiles, clears trees, tells TerrainManager to build a new revision, refreshes UI, marks unsaved.
6. Toast `World imported successfully`; clear the input value so the same file can be selected again.
7. On any error, show a toast with the error message and preserve the current world.

Possible error messages:

- `World file is too large` (UI gate).
- Native `JSON.parse` error text (malformed JSON).
- `Unsupported or damaged planet file.` (bad envelope, version, radius, seed/sea/generated/types, settings, grid container/length/base64, excess dabs, invalid generator).
- `Invalid terrain stroke.` (bad dab).
- `Invalid terrain grid.` if a grid fails decoding during compile (e.g. elevation code 65535) — this can escape from `replaceWorld`/`compileWorld` after the file picker's try block and surface in the console/UI error state rather than the import toast; treat as a validator tightening opportunity.

`validateWorld` itself does not enforce a byte-size limit; the browser handler owns it. Local-storage restore calls the validator without a byte limit.

## 5. Export naming and download

`exportWorld` writes `JSON.stringify(world, null, 2)` to a Blob (`application/json`), creates an object URL, clicks a temporary anchor, and revokes the URL after 1 s. Filename = trimmed name with runs outside ASCII letters, digits, `_`, `-` replaced by `-`; empty result → `living-planet`; suffix `.planet.json`. Examples: `My First World` → `My-First-World.planet.json`; `Imported Test` → `Imported-Test.planet.json`. The toast `World file exported` confirms initiation, not that the browser saved the file.

Exports are always canonical v2: a loaded legacy v1 world exports as version 2 with `generator: 1`, default settings, `grid: null`, and normalized unit directions.

## 6. What persists and what does not

| State | Serialized? | Reconstruction or limitation |
|---|---|---|
| Format version, generator, fixed radius | Yes | Dispatch between legacy and grid evaluators |
| Seed, `generated` flag | Yes | Drives field/tree functions |
| Generator 2 settings (`landFraction`, `style`) | Yes | Stored in world; changing UI sliders alone does not alter an existing world |
| Baked grid (`n`, elevation, water) | Yes for generator-2 generated worlds | Decoded on compile; water includes lake/river surfaces |
| Sea level | Yes | Sea-relative targets/classification/colouring |
| Terrain and biome dab sequence | Yes | Replayed in order with spatial index |
| Name | Yes | Name and export filename |
| Terrain meshes, normals, GPU shader state | No | Rebuilt from the world by workers |
| Procedural tree positions and appearance | No individual records | Recomputed from seed/grid/strokes/biome/canopy density |
| Tree removal/planting/per-tree state | Not implemented | No exception layer |
| Camera position, mode, heading, altitude | No | Defaults restored on launch |
| Sun angle, brush tool/radius/strength, panel state | No | Defaults restored on launch |
| Undo/redo history | No | In-memory only (35 snapshots including grids) |
| Bookmarks, character state, world time | Not implemented | Not hidden in this format |

## 7. Undo and redo semantics

`replaceWorld(next, { record: true })` pushes `structuredClone(world)` onto `undo`, trims to 35 entries, and clears `redo`. Because the world now contains the baked grid, undo snapshots include the grid (~0.5 MB of strings per generated snapshot at n=128, held in memory only). Brush commits, Generate, Random, Blank ocean, sea-level changes, and Import use the recording path. Undo/redo move the current world to the other stack and restore the snapshot without recording another action; both mark the world **Unsaved changes** even if it matches a previous save. Name edits mutate `world.name` directly without an undo snapshot. Sun, land/style slider, seed field, and brush settings are transient UI until an action that writes them into the world.

## 8. Schemas supplied

- `schemas/planet-v2.schema.json` — Draft 2020-12 structural schema for canonical v2 files and accepted v1 input. It covers version/generator enums, exact radius, seed/sea bounds, settings, grid structure, and stroke fields with 1,600 max. Its description notes it is a structural approximation and that the runtime validator must also run (it cannot evaluate `Math.hypot` direction length, base64 decoded byte lengths, or normalization/name transformations, and its 2,500,000-byte note is implemented by the browser handler).
- `schemas/planet-v1.schema.json` — legacy v1 schema kept for historical reference. Its description still states the older 1,500,000-byte browser limit; the current game actually applies 2,500,000 bytes to imports of both versions.

Run both a schema check and `validateWorld` when building importer tooling.

## 9. Included sample worlds

These are documentation fixtures generated from the public world functions; they are not recovered personal saves.

| File | Source version | Canonical after validate | Purpose | Bytes |
|---|---|---:|---|---:|
| `examples/blank-ocean.planet.json` | v1 | v2, generator 1, seed 13428, 0 dabs | Legacy blank ocean fixture for v1 compatibility | 142 |
| `examples/generated-world.planet.json` | v2 | v2, generator 2, seed 17, continents 38%, grid n=128 u16q, 0 dabs | Current generated-world example | 532,877 |
| `examples/painted-island.planet.json` | v1 | v2, generator 1, seed 44, 5 dabs | Legacy authored island/forest fixture | 1,012 |

`tools/check-examples.mjs` checks all three through `validateWorld`, JSON round-trip, sampled field/tree determinism, and the v2 grid requirement. The painted fixture is centered near 14.3239° N, 26.9290° E and still evaluates through the preserved generator 1 recipe (CPU data checks, not rendering). See [examples/README.md](../examples/README.md).

## 10. Recommended next persistence work

1. Named slots, autosave with visible failure reporting, and rotation of previous-good snapshots (currently only one automatic `-backup` copy of an unreadable save).
2. Backup recovery UI / restore path (the backup is written but no UI reads it back).
3. Explicit handling of corrupt grids escaping `compileWorld` during import.
4. Separate durable player state (camera, mode, bookmarks) under a versioned format.
5. Compaction or copy-on-write for undo snapshots sharing the same encoded grid to avoid duplicating ~0.5 MB strings per generated-world action.
6. Stable object exceptions if individual tree planting/removal is added.
