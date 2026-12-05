# Dependency and asset provenance

## Three.js

- Package: `three`
- Pinned version: `0.160.1`
- Distribution: official npm tarball obtained using `npm pack three@0.160.1 --ignore-scripts`
- Included archive: `vendor/three-0.160.1.tgz`
- License text: `vendor/THREE-LICENSE.txt`
- Version, size, SHA-256, npm shasum, and integrity metadata: `vendor/DEPENDENCY-METADATA.json`

The archive is preserved intact. It includes the upstream package's own source, examples, and notices, including notices for bundled example assets. The game uses the core renderer module and procedural geometry; it does not use the example fonts or models. Preserve applicable notices if you later adopt those assets. The offline HTML embeds the core module from this exact distribution.

## Project content

The prototype source was generated in the conversation for this project. No public distribution license was selected for the game's own code in the supplied materials. The handoff does not silently assign one. Decide project licensing before a public release if needed.

The world terrain, conifer geometry, star positions, and atmospheric shader are procedural code. No externally downloaded bird/fox mesh, texture pack, sound library, or licensed character asset is bundled, because those systems have not been added.

`references/Original-Planet-Visual.png` is the image the user supplied as visual direction. Its inclusion preserves the user's reference for continuation; the package makes no claim about the image's original author or commercial redistribution rights. The original plan's public documentation links are historical references, not bundled engine code.

## Sources for implementation status

The actual project files and verification records support this handoff's implementation claims. Product goals are drawn from the current game conversation. No unrelated personal or business data, credentials, chat exports, or connected-account material is included.
