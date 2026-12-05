# Verification report — handoff edition 1

**Prepared:** December 5, 2026  
**Scope:** Package recovery, source preservation, documentation, dependency recovery, examples, syntax, and handoff integrity. This report does not assert a new end-to-end WebGL playtest.

## Executed checks

| Check | Result | Evidence |
|---|---|---|
| Recover the supplied source ZIP and original standalone | Passed | Preserved files in `originals/` and `prototype/`; SHA-256 manifest |
| Recover supplied README and two extra index variants | Passed | Exact duplicate relationships and older variant documented in guide 08 |
| Match every canonical source file to the original ZIP | Passed, all 8 files identical | `ORIGINAL-SOURCE-COMPARISON.json` |
| Run original world-engine suite | Passed, 9 tests, 0 failed | `EXISTING-TESTS.txt` |
| JavaScript syntax: world module, game module, server | Passed | `node --check` on each canonical file |
| Obtain pinned dependency | Passed, `three@0.160.1` | `vendor/DEPENDENCY-METADATA.json` |
| Check dependency integrity | Passed against npm-reported SHA-512 | Archive metadata and retained tarball |
| Install supplied archive with network disabled by npm mode | Passed, one package installed | Documented `npm install --offline ...` in a separate scratch copy |
| Import renderer module in Node | Passed, revision 160 | Required exported constructors exist; `InstancedMesh.prototype.dispose` exists |
| Validate three example saves through runtime after JSON round-trip | Passed | `tools/check-examples.mjs`; examples retained |
| Validate examples against supplied structural schema | Passed in schema review | Schema and fixtures; runtime check remains required for vector norm |
| Generate offline combined HTML | Passed | `STANDALONE-BUILD-CHECKS.json`; same source logic with embedded dependency |
| Parse the combined offline module | Passed | `node --check` on the extracted inline module |
| Compare canonical world/game/CSS to original and rebuilt standalone forms | Passed | `STANDALONE-BUILD-CHECKS.json` |
| Package link, checksum, and archive checks | See final records | `PACKAGE-CHECKS.json`, `MANIFEST.json`, `tools/verify-handoff.mjs` |

## Environment recorded

- Node.js: `v24.22.3`
- npm: `11.19.1`
- Python used for assembly: `3.12.16`
- Runtime dependency: Three.js package `0.160.1`, exported revision `160`
- The runtime advertises Node 18+; only the recorded environment is evidenced here.

The npm environment printed an existing warning about an unknown `http-proxy` environment setting. The recorded commands still succeeded. This warning is environment-specific and is not a game dependency.

## Evidence limits

The earlier build could not obtain the renderer dependency and reported only a dependency-error-screen check plus CPU/syntax checks. The current handoff recovers and supplies that dependency, so the earlier download blocker is no longer a package limitation. It does not retroactively validate the earlier rendered game.

No new browser/GPU gameplay session, screenshot comparison, hardware performance benchmark, Windows/macOS desktop packaging test, storage-interruption test, or physics validation was performed as part of this documentation handoff. The offline HTML's loader and syntax are packaged and checked, but its browser startup and rendering still require a real browser run.

The user independently called the prototype solid. That is preserved as user feedback, not substituted for measured acceptance. Static findings in `docs/09-KNOWN-ISSUES.md` identify code behavior and reproduction targets; they are not all claimed to have been visually observed.

## Original test coverage

The nine tests cover the radius and sampled ocean canvas, land/height/biome/ocean editing, spherical locality, seeded terrain reconstruction, selected cube-face shared coordinates, one coarse/fine sample arrangement, face projection inverses, JSON round-trip with stable tree placement, and selected invalid-save cases. The testing guide explains each test's limits.

## First validation required from the next agent

Run the source with the supplied dependency on named hardware. Record blank/generated/edited globe views, close forest, and the complete paint → survey → save/export → restart → import flow. Test patch and face boundaries, poles, the editing reset path, picking at the limb, and the weakest biome strokes. Measure unclamped frame times and memory. Validate browser file operations and the offline HTML separately. Use the provided acceptance matrix and report actual outcomes.
