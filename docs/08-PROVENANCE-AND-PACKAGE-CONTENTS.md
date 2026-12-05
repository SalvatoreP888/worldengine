# 08 — Source provenance, variants, and package contents

## Canonical project selection

The complete `Living_Planet_Source_v0.1.zip` from the prior build contains eight project files. Those members were extracted into `project/` and checked byte for byte against the original archive. No runtime source was edited while producing this handoff.

| Canonical file | Role |
|---|---|
| `project/package.json` | Version, ES-module mode, start/test scripts, pinned Three.js dependency |
| `project/server.mjs` | Loopback HTTP server |
| `project/index.html` | Current DOM and local module entry |
| `project/src/style.css` | UI layout and styling |
| `project/src/world.mjs` | World definition, generation, brushes, colors, tree identities, save validator |
| `project/src/game.mjs` | Renderer, terrain and vegetation management, cameras, editing, UI, persistence |
| `project/tests/world.test.mjs` | Nine original CPU world-model tests |
| `project/README.md` | Original build readme, retained as historical documentation |

The comparison record is `verification/ORIGINAL-SOURCE-COMPARISON.json`. It lists each file's exact SHA-256 and size. `MANIFEST.json` covers the full handoff snapshot, including new documentation and dependency artifacts.

## Why there are multiple HTML files

The user supplied metadata for two separately saved `index.html` files in addition to the complete source ZIP. Both were recovered and retained, with explicit labels to avoid choosing an older entry point accidentally.

| Artifact | Identity and use |
|---|---|
| `project/index.html` | Canonical entry point from the source ZIP; 4,827 bytes |
| `originals/extra-index-a/index.html` | Exact duplicate of the canonical entry point |
| `originals/extra-index-b/index.html` | Earlier 4,527-byte variant; preserved for provenance, not the current entry point |
| `originals/extra-readme/README.md` | Exact duplicate of the README inside the source ZIP |
| `prototype/Living_Planet_v0.1.html` | Original 40,706-byte combined HTML with CDN imports |
| `prototype/Living_Planet_Offline.html` | New packaging derivative with the same game code and embedded pinned renderer module |

The older index lacks the separate zoom buttons, Rotate/pan control, and save-status HUD element. Its text also predates the current Alt-click hint. Replacing the canonical entry point with that older file would leave DOM bindings in the current game module without required elements.

The single-file prototype is a distribution format, not an independent implementation. During assembly, the canonical world module (with export keywords removed), game body (with its two imports removed), and CSS were checked against the original standalone and rebuilt forms. Results are in `verification/STANDALONE-BUILD-CHECKS.json`.

## Retained reference material

`references/Original-Planet-Visual.png` is the original user-provided globe image. It remains the visual grounding for the game's mood and world character.

`references/Original-Planning-Document.md` is the earlier design/build plan. Its useful principles include one persistent planet, stable vegetation, staged development, and reliable saves. Its Unreal recommendation and proposed 250/1,000 km sizes were superseded by the user's later Three.js and 100 km decisions. Some of its proposed features are not in v0.1. Read current scope and actual code before interpreting it.

No full chat export or unrelated user context is included. The concise prompt and scope document retain the game-specific decisions needed for continuation.

## Dependency provenance

The handoff includes the exact `three@0.160.1` npm archive, which was unavailable in the earlier authoring environment but downloaded successfully during this assembly. It was checked against npm's reported SHA-512 integrity, installed using npm's offline mode in a separate test copy, and imported in Node to confirm revision 160 and the required exported classes.

This solves dependency distribution for the current baseline. It does not independently establish GPU compatibility, frame rate, or browser behavior. The verification report lists those distinctions. Retain the package license and any applicable notices when redistributing it.

## What changed in this handoff

Added documentation, project instructions, a continuation prompt, JSON schema, three example worlds, integrity/validation utilities, a standalone packaging utility, the offline HTML derivative, verification records, and the pinned dependency archive. The authoritative game's eight files remain unchanged.

## Releasing a later version

Keep the original artifacts as a baseline. Commit game changes in the canonical source, record a new application version when appropriate, and separately identify save/generator compatibility. Regenerate standalone distributions from source and refresh the manifest. A changed manifest should describe a new release snapshot rather than quietly invalidating this handoff's evidence.

For a clean future Git repository, keep useful source, docs, fixtures, and dependency metadata. Decide whether to keep the large vendored archive and original reference copies in the main repo or attach them to a release. Do not add installed `node_modules/`, browser profiles, credentials, or temporary benchmark captures by accident. The supplied package itself is a handoff artifact, not proof of an existing remote repository.
