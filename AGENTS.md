# Project instructions for the next agent

## Project identity

This is Living Planet for Sal. Current user choices are Three.js and a fixed **100 km radius** planet. The user approved the prototype's direction and requested a comprehensive handoff. Current and future direct user instructions override this file.

## Source of truth

- Edit `project/` for game changes.
- `project/src/world.mjs` owns serializable geography and generation; `project/src/game.mjs` adapts it to rendering, camera movement, interaction, and local persistence.
- `prototype/Living_Planet_v0.1.html` and `originals/` preserve the handed-over baseline. New standalone exports should be generated from source with `tools/build-standalone.mjs`.
- `references/Original-Planning-Document.md` is historical. Its Unreal recommendation and 250/1,000 km proposals are superseded by the confirmed stack and scale.
- Do not infer that the implemented code includes TypeScript, Vite, React, WebGPU, Rapier, workers, animal controllers, or autosave; it does not.

## Preserve the core contracts

- Meter-based canonical coordinates; base radius 100000 m; one world definition across all views.
- Stable seeded terrain and tree placement, independent of visit order and render LOD.
- Preserve existing saved worlds. Export a backup before migration; explicitly version changes that alter generated geography.
- Keep saveable world state separate from disposable Three.js objects.
- Preserve the user's authored changes and existing visual direction when fixing or extending behavior.
- Keep HUD space small and return input ownership correctly after menus and camera transitions.

## Work process

Read `START_HERE.md`, the current scope, architecture, known-issues register, and verification report. Reproduce issues before describing them as browser-observed defects. Make small changes with clear evidence rather than starting a replacement scaffold. Do not add dependencies or switch engines merely because an earlier plan mentioned them.

Run the existing world-model tests for world or persistence changes. Perform actual browser/gameplay verification for rendering, input, and camera changes. Add tests only when they cover a concrete behavioral risk. The HUD FPS readout is not a valid benchmark of slow frames; see the issues register.

Keep `project/` runnable with its documented commands. If introducing a build tool, workers, physics, or desktop packaging, record why, pin dependencies, maintain the local launch path, and update the architecture and setup documentation. Do not silently change generator algorithms or save semantics while refactoring.

## Handoff discipline

Record changed files, migration consequences, test commands and results, browser evidence, and known limitations. Update the status matrix and regenerated exports when functionality changes. Preserve baseline archives and make version identity clear. The copied `MANIFEST.json` describes this handoff snapshot; regenerate it deliberately for a new release.
