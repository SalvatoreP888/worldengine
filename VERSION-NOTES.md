# Version notes

## Game v0.1.0 — preserved baseline

The game files under `project/` are exact copies of the supplied `Living_Planet_Source_v0.1.zip` members. The original combined HTML is preserved at `prototype/Living_Planet_v0.1.html`. Source comparison and hashes are recorded under `verification/` and in the package manifest.

## Handoff edition 1 — December 5, 2026

Added a start-here guide, next-agent brief, project instructions, extensive product and engineering documentation, save schema, example worlds, source/variant provenance, verification utilities, packaging utilities, and the pinned official Three.js 0.160.1 npm distribution and license. A separate offline single-file export embeds the same pinned renderer dependency without changing gameplay code.

This edition changes packaging and documentation, not the game source version. It does not add bird/animal gameplay, physics, autosave, workers, or desktop installation. Historical planning documents remain available and are clearly marked as superseded where stack or radius differs.

See `verification/VERIFICATION-REPORT.md` for checks actually performed during handoff assembly. Future releases should add entries describing source changes, generator/save compatibility, and testing evidence.
