# World generation and editing — v0.1 reference

This is a source-grounded description of [project/src/world.mjs](../project/src/world.mjs). All distances in the generator are meters unless identified as cube coordinates, angular quantities, or dimensionless noise. These formulas define how version-1 worlds reconstruct; changing them requires a compatibility decision.

## 1. Fixed planet and pure sampling

`RADIUS = 100000` defines a 100 km reference radius. The world record also carries `radius`, but generation uses the constant and the importer requires the same fixed value. Merely editing JSON `radius` cannot resize a valid world.

Call `field(world, d)` with a unit direction `d = [x,y,z]` from the center. At a returned height `h`, the underlying terrain point is:

```text
P = d × (100000 + h)
```

The rendered position instead uses `surface = max(h, sea)`. An underwater seabed still exists as a sampled height, but the current mesh covers it with a flattened colored surface at sea level. There is no separate transparent ocean mesh or fluid solver.

`field()` is deterministic for the same inputs and implementation. It contains no clock, random call, camera state, visit order, or rendering object. The public function does not normalize its input internally; normal callers provide unit directions.

## 2. Noise primitives

### `hash(x, y, z, seed)`

Integer cell coordinates are mixed using JavaScript signed 32-bit bitwise operations and `Math.imul`. The constants are:

| Input/component | Multiplier |
|---|---:|
| X | 374761393 |
| Y | 668265263 |
| Z | 1274126177 |
| Seed | 1597334677 |
| Final mixing multiplication | 1274126177 |

After XOR/shift mixing, the final unsigned integer is divided by 4,294,967,296. The result is in `[0, 1)`. These exact constants and conversion rules are part of the current procedural identity contract.

### `noise(x, y, z, seed)`

This is trilinearly interpolated 3D value noise:

1. Take the enclosing integer lattice cell using `floor` on each coordinate.
2. Compute local fractions within that cell.
3. Apply cubic smoothing `t²(3 − 2t)` to each fraction.
4. Hash all eight lattice corners.
5. Interpolate across X, then Y, then Z.
6. Map the result from approximately `[0,1)` to `[-1,1)`.

It is not Perlin gradient noise, simplex noise, a tectonics simulation, or an erosion solver.

### `fbm(d, f, seed, n=4)`

The helper sums `n` noise octaves. Initial amplitude is `0.54`. After each octave, frequency multiplies by `2.07`, amplitude halves, and the seed offset advances by `1013`.

```text
value = Σ [0.54 × 0.5^i × noise(d × f × 2.07^i, seed + 1013i)]
```

The sum is not normalized by accumulated amplitude. Frequency is applied to the unit-direction vector, not directly to a meter position. Physical feature size therefore depends on the planet radius and the projection around the sphere.

## 3. Base heightfield

For a given seed and direction, the following values are computed:

```text
continent = fbm(d, 2.65, seed, 5)
rolling   = fbm(d, 15, seed + 48, 4)
ridge     = (1 - abs(fbm(d, 9, seed + 216, 4)))^3
            × max(0, fbm(d, 4.6, seed + 11, 3) + 0.22)
rough     = fbm(d, 410, seed + 608, 3) × 19
            + fbm(d, 3200, seed + 718, 2) × 2.8
```

If `generated` is true:

```text
h = (continent + 0.035) × 3800 + rolling × 350 + ridge × 1900
```

For a blank ocean canvas:

```text
h = -680 + rolling × 100
```

Paint dabs are applied to that base height in saved order. Fine `rough` is added only after all dabs. The final underlying height is clamped to `[-4200, 6200]` meters.

This means paint operations do not completely flatten fine procedural roughness, and ocean/land target formulas have the rough term applied afterward. There is no separate mountain-ridge drawing tool in this implementation; the `raise` brush creates elevation, while the generated base and Land target contain ridge-like detail.

## 4. Spherical brush representation

Each saved dab has the shape:

```json
{
  "tool": "land",
  "d": [0, 0, 1],
  "r": 20000,
  "s": 0.85
}
```

`d` is the center direction, `r` is the great-circle footprint radius measured on the base sphere, and `s` is strength. `makeStroke()` normalizes direction, clamps radius to 300–55,000 m, and clamps strength to 0.05–1. The UI presents radius in kilometers and strength as a percentage.

`compileWorld()` computes a cutoff cosine for each dab:

```text
edge = cos(r / RADIUS)
```

At sample direction `d`, let `v = dot(d, dab.d)`. The dab is ignored when `v <= edge`. Inside the footprint:

```text
a = smooth((v - edge) / (1 - edge)) × dab.s
```

This is a smoothed falloff in cosine-space, not a linear falloff with geodesic distance. Assuming normalized directions, the center receives full strength and the outer edge approaches zero.

### Height operations

| Saved tool | Operation before final roughness/clamp |
|---|---|
| `land` | `h = mix(h, max(h, 360 + rolling×420 + ridge×1250), a)` |
| `ocean` | `h = mix(h, min(h, -420 + rolling×85), a)` |
| `raise` | `h += a×850` |
| `lower` | `h -= a×850` |

Land never lowers the current pre-rough height. Ocean never raises it. Raise and lower are additive per dab, so overlapping dabs in one mouse gesture accumulate. Reversing operation order can produce a different world.

Land and ocean targets are offsets from the fixed reference radius, not from the current sea level. Consequently, at a high sea level a weak Land stroke may remain underwater; at a sufficiently low sea level an Ocean target may be exposed. The importer permits sea levels beyond the UI slider's ±500 m range.

### Biome operations and precedence

`forest`, `grass`, `desert`, and `snow` record an override when the local influence `a > 0.20`. Later eligible biome dabs replace earlier ones, storing both the latest tool and its influence.

After height and automatic biome computation, that stored override is applied only if:

```text
h > sea + 28 AND last_override_weight > 0.22
```

This has two consequences for the next agent to understand:

- Explicit biome paint cannot replace submerged ocean or the coastal strip.
- A later biome dab with influence between `0.20` and `0.22` can replace an earlier override record but fail the final application threshold, revealing the automatic biome. This is current code behavior, not an intended design guarantee.

An ordinary UI strength below or equal to 20% cannot establish a biome override even at the brush center. A strength above 20% but at or below 22% can establish an intermediate override record but cannot pass the final threshold.

## 5. Temperature, moisture, and biome classification

After all height operations:

```text
temperature = 1 - abs(d.y)×0.88 - max(h,0)/4600
              + fbm(d, 5, seed+34, 3)×0.16

moisture    = fbm(d, 6.4, seed+990, 4) + 0.12
```

These are dimensionless artistic controls. They do not report degrees Celsius, relative humidity, rainfall, wind, or physical climate simulation.

The automatic biome uses this ordered decision table:

| Priority | Condition | Result |
|---:|---|---|
| 1 | `h < sea` | `ocean` |
| 2 | `h - sea < 28` | `shore` |
| 3 | `temperature < 0.18` | `snow` |
| 4 | `moisture < -0.12` and `temperature > 0.46` | `desert` |
| 5 | `moisture > 0.025` | `forest` |
| 6 | Otherwise | `grass` |

The explicit-paint logic described above is applied afterward. Biome selection itself is categorical; v0.1 has no continuous biome-weight map or blended ecological rules. Vertex-color interpolation can soften its rendered appearance without changing that discrete classification.

The returned sample is:

```text
{ h, surface: max(h, sea), biome, temperature, moisture, rough }
```

## 6. Terrain coloring

`terrainColor()` returns linear RGB values for a vertex-colored material. The initial palette is specified in sRGB bytes and converted through the standard piecewise transfer curve inside the source.

| Palette key | Source sRGB bytes |
|---|---|
| Deep water | `(10,36,57)` |
| Mid-depth water | `(17,73,101)` |
| Shallow water | `(38,127,132)` |
| Sand | `(182,158,106)` |
| Forest | `(38,82,43)` |
| Grass | `(105,144,72)` |
| Desert | `(191,142,77)` |
| Snow | `(210,226,231)` |
| Rock | `(113,109,101)` |

For submerged samples, depth is `sea - h`; a normalized depth `q = clamp(depth/800, 0, 1)` transitions shallow→mid over `q=0..0.35`, then mid→deep over `q=0.35..1`.

For exposed samples, the biome selects the base color. Except for a snow biome, a rock blend increases from 1,100 m with `clamp((h−1100)/1800, 0, 0.86)`. All exposed colors gain a snow blend above 2,300 m using `smooth((h−2300)/1500)`.

Finally, each component is multiplied by:

```text
1 + fbm(d, 80, seed+309, 3)×0.35 + rough×0.003
```

and clamped to `[0,1]`.

Color snow/rock thresholds use absolute height above the base radius. They are separate from biome classification and can affect the appearance of an explicitly painted biome. Forest color is a biome-based proxy; it is not a filtered aggregate of the actual near-field tree population.

## 7. Cube-sphere addressing

`faceDirection(face,u,v)` normalizes one of six cube-face vectors:

| Face index | Cube face | Unnormalized vector |
|---:|---|---|
| 0 | +X | `(1, v, −u)` |
| 1 | −X | `(−1, v, u)` |
| 2 | +Y | `(u, 1, −v)` |
| 3 | −Y | `(u, −1, v)` |
| 4 | +Z | `(u, v, 1)` |
| 5 | −Z | `(−u, v, −1)` |

Face coordinates usually range from −1 to +1. This is a normalized cube projection, not an equal-area sphere projection; spatial area and spacing vary across a face.

`faceUV(face,d)` inverts a specified face projection when the direction points into that face's hemisphere. It can return coordinates outside `[-1,1]`; callers decide whether those coordinates are close enough to the face. It returns `null` for the opposite hemisphere, and does not choose a canonical dominant face automatically.

For a quadtree tile at level `L`, integer indices `(x,y)` have:

```text
size = 2 / 2^L
u = x×size − 1
v = y×size − 1
```

The tile covers `[u,u+size] × [v,v+size]`. Identical surface directions sampled on neighboring face edges evaluate the same procedural field. The model tests check selected matching directions; they do not validate every rendered transition or collision seam.

## 8. Deterministic tree population

`treeAt(world, face, x, y, grid=16384)` describes one candidate in a permanent 16,384×16,384 cell lattice per face. The candidate does not depend on render quadtree level or camera position.

Position jitter is deterministic:

```text
a = hash(x,y,face, seed+101)
b = hash(x,y,face, seed+102)
u = -1 + 2×(x + 0.1 + 0.8a)/grid
v = -1 + 2×(y + 0.1 + 0.8b)/grid
d = faceDirection(face,u,v)
```

Candidates stay inside their cell with a margin, avoiding exact duplicated face-edge positions. A candidate is omitted unless its sample is forest, its terrain is at least 35 m above sea level, and `hash(...,seed+103) <= 0.76`.

An accepted candidate returns:

```text
id    = "face:x:y"
d     = the candidate direction
h     = sampled underlying terrain height
size  = 3.5 + hash(...,seed+104)×7
shade = hash(...,seed+105)
```

`size` is in `[3.5,10.5)` and is a model-scale parameter, not the exact final tree height. The current rendered crown top is approximately `1.1×size` above terrain. The renderer uses a cylinder trunk and a conical crown; there is no species asset library, tree growth, or branch geometry.

The permanent lattice contains many potential cells, but the game only evaluates nearby patches. At the nominal cube plane scale the cell increment is approximately `200000/16384 = 12.207 m`, with projected surface spacing varying over the sphere. Occupancy is additionally constrained by biome and terrain height.

Stable ID does not mean a tree is serialized individually. An unedited tree is reconstructed from the world. Persistent single-tree removal, health, planting, or species changes are not stored in v0.1.

## 9. UI stroke sampling

The input layer in [game.mjs](../project/src/game.mjs), `addDab`, rejects a new pointer sample when its dot product with the previous dab exceeds `cos(0.21×brushRadius/RADIUS)`. For normalized directions, that enforces roughly 21% of the brush radius between accepted dabs.

It does not insert interpolated dabs along a fast pointer path. A fast gesture can therefore leave wider gaps depending on event sampling. The total cap is 1,600 saved dabs, and committing a gesture records one undo snapshot.

## 10. Compatibility and extension guidance

Keep these invariants when continuing the game:

- A direction and saved world determine the geography independently of the viewer.
- Global terrain and painted overrides are sampled through one authoritative definition.
- Permanent vegetation identity is independent of terrain LOD and chunk visitation order.
- Coordinate units and the fixed-radius constraint are explicit.
- Changes to noise, paint precedence, classification thresholds, projection, hash constants, or tree-grid mapping are world-generation changes.

Possible future upgrades include spatially indexed dabs, baked edit tiles, continuous biome weights, watershed-aware rivers, and a separate generator version. They are not present in the preserved runtime. Add migrations or retained generators before changing saved-world appearance.
