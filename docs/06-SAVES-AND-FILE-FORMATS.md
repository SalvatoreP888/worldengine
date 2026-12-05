# Saves and file formats

This is a source-grounded description of the preserved v0.1 runtime. It distinguishes the current save contract from the broader product plan. Source references below are relative to the handoff root.

**Primary sources:** `project/src/world.mjs` (`VERSION`, `RADIUS`, `newWorld`, `makeStroke`, `compileWorld`, `validateWorld`); `project/src/game.mjs` (`storageKey`, startup restore, `save`, `exportWorld`, import handler, `replaceWorld`, `undoWorld`, `redoWorld`, `addDab`, `endGesture`).

## 1. What exists now

There are two ways to retain world state:

| Mechanism | Actual v0.1 behavior |
|---|---|
| Save button / Ctrl+S / Cmd+S | Serializes the current `world` object into one browser `localStorage` key |
| Startup restore | Reads that key, parses JSON, validates it, and uses the returned canonical object |
| Export | Downloads a pretty-printed JSON file of the current `world` object |
| Import | Reads one selected file, checks file size, parses/validates it, and replaces the current in-memory world through an undoable action |

The key is exactly `living-planet-world-v1`. This is one local slot, regardless of the world's displayed name. Saving a differently named world writes to the same key. The prototype contains no saved-world library, automatic save timer, cloud sync, multi-slot browser database, database transaction, or autosave recovery chain.

Import is not an automatic local save. After importing, the status becomes **Unsaved changes** until the player explicitly saves. Export also does not mark the local slot as saved. A user can deliberately export without overwriting the browser slot.

On startup, all parse, validation, and storage-read exceptions are swallowed by an empty `catch`. The game retains its default blank world if restore fails. That fallback currently has no explicit damaged-save warning or recovery workflow. Do not describe it as validated recovery.

## 2. Canonical world JSON

The normalized form is:

```json
{
  "version": 1,
  "radius": 100000,
  "name": "Untitled world",
  "seed": 13428,
  "generated": false,
  "sea": 0,
  "strokes": []
}
```

Property order is not a compatibility requirement. Whitespace and indentation are not meaningful. There is no binary encoding, compression, archive container, signature, checksum, or content manifest in a `.planet.json` file.

### Top-level field contract

| Field | Required on import? | Runtime acceptance | Meaning |
|---|---|---|---|
| `version` | Yes | Exactly numeric `1` | Format version; it also implicitly identifies the current implementation's generator behavior |
| `radius` | Yes | Exactly numeric `100000` | Base radius in meters |
| `seed` | Yes | Integer from `0` through `4294967295`, inclusive | Seed for deterministic terrain and tree functions |
| `generated` | Yes | Boolean | `false`: ocean-canvas baseline; `true`: procedural continental baseline |
| `sea` | Yes | Finite number from `-2000` through `2000`, inclusive | Ocean level in meters relative to the base radius |
| `name` | No | Any JSON value is accepted; strings are truncated to 80 UTF-16 code units; other types or absence become `Untitled world` | Display name and export-filename source |
| `strokes` | Yes | Array containing at most 1,600 valid dab objects | Ordered authored terrain and biome edits |

`validateWorld` returns a new object containing only those canonical fields. Unknown top-level properties are ignored and omitted. Imported strings are sliced but not trimmed. An imported empty string is retained as the name. In contrast, changing the name in the UI trims whitespace and uses `Untitled world` for an empty result; the HTML input also has `maxlength="80"`.

The sea-level UI is narrower than the imported data contract: its slider ranges from -500 m to +500 m in 10 m steps. An imported `sea` of 1,000 m is valid and remains in the world. `syncUI` clamps the slider thumb to the displayed range while the numeric output still shows the true imported value. Moving that slider later writes a value in its narrower range.

`newWorld(seed, generated)` supplies version, radius, default name, zero sea level, and an empty stroke array. It coerces its seed with `>>> 0`. It is an internal constructor, not a replacement for import validation. `validateWorld` rejects invalid input seeds instead of coercing them.

## 3. A stroke entry is one dab

```json
{
  "tool": "land",
  "d": [0, 0, 1],
  "r": 20000,
  "s": 0.85
}
```

| Field | Runtime acceptance | Meaning |
|---|---|---|
| `tool` | One of `land`, `ocean`, `raise`, `lower`, `forest`, `grass`, `desert`, `snow` | Authoring operation |
| `d` | Array of exactly three finite numbers; Euclidean length from 0.9 through 1.1, inclusive | Planet-centered direction of dab center |
| `r` | Finite number from 300 through 55,000, inclusive | Surface brush radius in meters |
| `s` | Finite number from 0.05 through 1, inclusive | Brush strength |

All four fields are required. Unknown fields on a dab are dropped. The validator copies the direction values without renormalizing them. Directions produced through `makeStroke` are normalized, but hand-authored imported directions merely need to satisfy the 0.9–1.1 length window. A non-unit accepted direction may alter the intended brush footprint; future tightening requires a deliberate compatibility decision.

The stored array preserves order. Terrain operations are evaluated sequentially by `field`; later dabs can affect the result of earlier ones. Do not sort the array by position or tool. Biome override behavior is threshold-based and is documented in `04-WORLD-GENERATION.md`.

The word `strokes` in the JSON can be misleading. One pointer drag can append many dabs. `addDab` spaces them by comparing the angular distance to approximately `0.21 × brush radius`. `endGesture` commits all dabs from that drag together. The HUD's edit count is `world.strokes.length`, so it counts dabs, not undoable user actions.

`compileWorld` derives `edge = Math.cos(r / RADIUS)` for every dab. This derived property exists in `compiled`, not in the canonical `world` that the game saves. Do not export the compiled representation as the authoritative save. Although the validator would discard an imported `edge`, stale derived values should not enter the public contract.

## 4. Import pipeline and errors

The file picker accepts `.json` and `application/json` as a browser selection hint. The handler does not depend on the filename ending in `.planet.json`, and it does not independently verify MIME type.

The actual sequence is:

1. Select the first file from the picker.
2. Reject if `file.size > 1500000` bytes. Exactly 1,500,000 bytes is allowed by this check.
3. Read `file.text()` and call `JSON.parse`.
4. Call `validateWorld`.
5. Pass the normalized object to `replaceWorld` with default history recording.
6. Recompile fields, rebuild terrain roots, clear vegetation, refresh UI, and mark unsaved.
7. Show a success toast; clear the picker value so the same file can be selected again.

Errors surfaced by the code include:

- `World file is too large` for the UI file-size gate.
- A native `JSON.parse` error for malformed JSON.
- `Unsupported or damaged planet file.` for an invalid world envelope or excess dabs.
- `Invalid terrain stroke.` for a failed dab validation.

The pure `validateWorld` function does not enforce a byte-size limit. The browser import handler owns that limit. Local-storage restore also calls the validator without a byte-size check.

## 5. Export naming and download behavior

`exportWorld` writes `JSON.stringify(world, null, 2)` to a Blob with media type `application/json`, creates an object URL, and clicks a temporary anchor. It revokes that URL after one second.

The filename is computed from the trimmed world name, replacing every run of characters outside ASCII letters, digits, underscore, and hyphen with a hyphen. If the result is empty, it uses `living-planet`. The suffix is `.planet.json`.

Examples:

| World name | Download filename |
|---|---|
| `My First World` | `My-First-World.planet.json` |
| `Island_01` | `Island_01.planet.json` |
| Empty imported name | `living-planet.planet.json` |

The **World file exported** toast confirms that the code initiated a download. It does not inspect the browser's download outcome or verify bytes on the user's disk.

## 6. What persists and what does not

| State | Serialized now? | Reconstruction or limitation |
|---|---|---|
| Base radius, seed, continental-generation flag | Yes | Used by the canonical field |
| Sea level | Yes | Changes visible surface and biome eligibility |
| Terrain and biome dab sequence | Yes | Replayed by sampling |
| Name | Yes | Name and export filename |
| Generated terrain meshes, vertex colors, normals | No | Rebuilt from the field |
| Procedural tree positions and appearance | No individual records | Recomputed using seed, fixed grid, biome and height; reproducibility depends on the same algorithms |
| Tree removal, planting, per-tree state | Not implemented | There is no exception layer |
| Orbit camera, survey location, heading and altitude | No | Default camera values are restored on launch |
| Current mode | No | Launch starts in God/orbit mode |
| Sun angle | No | Launch defaults to 45° |
| Brush tool, radius and strength | No | Launch defaults to land, 20 km, 85% |
| Undo/redo | No | In-memory snapshots only |
| Bookmarks, character state, world time | Not implemented | Reserved for future work; not hidden in this file format |
| Generator/content versions separate from format | No | Only `version: 1` exists |

The current save includes enough state for the current terrain and vegetation algorithms to reconstruct the edited world. It does not promise compatibility with an altered `hash`, noise function, biome rule, tree grid, or species mapping. The next agent should retain a v1 compatibility evaluator or introduce an explicit migration when those semantics change.

## 7. Undo and redo semantics

`replaceWorld(next, true)` pushes a deep copy of the current canonical world onto `undo`, trims it to 35 entries, and clears `redo`. It then replaces the world and rebuilds dependent caches. Brush commits, Generate, Blank ocean, sea-level changes, and Import all use this path.

Undo moves the current world to `redo` and restores the latest `undo` snapshot without recording another action. Redo does the reverse. Both mark the restored world **Unsaved changes**, even if it matches a previously saved world. The code does not compare state digests to the local slot.

Name changes write directly to `world.name`; they do not create their own undo action or clear the redo stack. Sun and camera changes also bypass world-history snapshots. Undoing a previous world action can restore the name stored in that older snapshot. The behavior is worth preserving in characterization tests before revising it.

There is no persistent operation journal. Exporting a world serializes the current world only, not the snapshots or logical boundaries between past brush drags.

## 8. Schema supplied with this handoff

`schemas/planet-v1.schema.json` describes the JSON values the unchanged importer accepts. It intentionally allows optional/non-string/overlength `name` values because the runtime normalizes those cases. It also allows extra properties because the importer drops them.

The schema covers structure, exact version/radius, numeric bounds, tool names, array lengths, and the 1,600-dab maximum. It does **not** fully replace `validateWorld`:

- Standard JSON Schema cannot directly calculate `Math.hypot(d[0], d[1], d[2])` in the required range.
- Name truncation/defaulting and unknown-property removal are transformation rules.
- File-byte limits belong to the browser import handler.
- JSON parsing and JavaScript finite-number handling remain part of the runtime boundary.

Run both a schema check and the runtime validator when building importer tooling. Avoid presenting schema acceptance alone as proof that a planet can be loaded.

## 9. Included sample worlds

The examples are newly authored documentation fixtures generated from the preserved `newWorld` and `makeStroke` functions. They are **not** recovered user saves, screenshots, or evidence of rendered gameplay.

| File | Purpose |
|---|---|
| `examples/blank-ocean.planet.json` | Named blank ocean world using seed 13428 |
| `examples/generated-world.planet.json` | Named procedural world using seed 17; no authored dabs |
| `examples/painted-island.planet.json` | Small documented island/forest fixture centered near the default orbit direction; layered land, raise, forest, and clearing dabs |

The painted fixture uses direction coordinates and can be imported without setting a camera. It is not an assertion about how attractive the generated scene looks. Use it as a repeatable beginning for future browser testing.

During handoff preparation, all three sample files passed the unchanged `validateWorld` after a JSON round trip and passed the supplied Draft 2020-12 schema. The painted fixture's center is approximately 14.3239° N, 26.9290° E. The preserved field reports forest at approximately 1,073.385 m terrain elevation there. A 121-cell sample around that point yielded 89 deterministic trees. These are CPU data checks, not rendering or visual-quality results.

## 10. Recommended next persistence work

Keep v1 loading and the original fixtures intact while adding:

1. Explicit generator and content versions, with compatibility tests.
2. Named slots, bookmarks, and camera/mode state under a new documented version.
3. Autosave, previous-good snapshots, visible restore errors, and failure recovery tests.
4. A spatial edit representation or compacted snapshots once dab replay becomes a measured bottleneck.
5. Stable object exceptions if the player gains individual planting or tree-removal tools.

These are backlog items, not claims about v0.1. The full current source is the authority for what the handoff actually preserves.
