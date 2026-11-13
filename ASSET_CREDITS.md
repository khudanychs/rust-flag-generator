# Asset Credits and License Verification

All symbols in [src/flags/symbols.ts](src/flags/symbols.ts), [src/flags/symbols-nature.ts](src/flags/symbols-nature.ts), and [src/flags/symbols-heraldry.ts](src/flags/symbols-heraldry.ts) are stored locally as monochrome SVG path geometries (`motifCatalog` / `flagSymbols`) with no network access at runtime.

## Source & Licensing Rules

Every catalog entry in `motifCatalog` must carry explicit `origin` provenance matching one of:

1. **`'original'`** — Geometric or stylized vector silhouettes authored directly for this project under project CC0 1.0 / Public Domain terms.
2. **Verified External CC0 / Public Domain Asset** — `{ url, author, license: 'CC0-1.0' | 'Public Domain', changes }`, subject to:
   - **Permitted licenses only**: Creative Commons Zero 1.0 (`CC0-1.0`) or verified `Public Domain` (`PD-self`, `PD-old`, etc.). Attribution-required (`CC-BY`) or ShareAlike (`CC-BY-SA`) files are not permitted in the symbol catalog.
   - **Per-file verification**: Every external asset must be verified individually on its source page/API before inclusion (not assumed from a category listing):
     - [Traceable Heraldic Art](https://www.heraldicart.org/source-info)
     - [Wikimedia Commons (`SVG coat of arms elements - charges`)](https://commons.wikimedia.org/wiki/Category:SVG_coat_of_arms_elements_-_charges)
     - [Openclipart FAQ](https://openclipart.org/faq)
   - **Modification record**: Record all vector simplifications, transform flattening, and negative-space cutout edits in both `entry.origin.changes` and this document.

## Vector Processing & Legibility Rules

- **Monochrome local geometry**: Store only `{ viewBox, paths: [{ d, fillRule }] }` with no `<image>`, `<use>`, gradients, strokes, inline colors, or external URLs.
- **Tight `(0, 0)` `viewBox`**: Shift all path coordinates so `viewBox.x === 0`, `viewBox.y === 0`, and `width`/`height` tightly bound the rendered silhouette.
- **32 px slot discipline**:
  - `'small'` is assigned **only** to bold silhouettes whose forms and cutouts remain legible at `32px`.
  - Intricate or fine-featured silhouettes (antlers, feathering, complex limbs/tentacles, detailed architectural or heraldic charges) are restricted to `'wide' | 'tall' | 'center'` slots.

## Adapted External Assets

### `fleur-de-lis`
- **Original work**: *Fleur de Lys*
- **Author**: `lemmling`
- **Source URL**: <https://openclipart.org/detail/17544/fleur-de-lys>
- **License**: Creative Commons Zero 1.0 Public Domain (`CC0 1.0`, <https://creativecommons.org/publicdomain/zero/1.0/>) — verified via the Openclipart item JSON-LD metadata and <https://openclipart.org/faq>.
- **Modifications**:
  - Removed XML/Inkscape/RDF metadata and `<g>` wrapper elements.
  - Flattened `<g>` translation and `<path>` matrix transforms directly into the five monochrome path `d` strings (`fillRule: 'evenodd'`).
  - Rounded path coordinates to 3 decimal places and retained the tight `0 0 325.4 357.44` `viewBox`.

### `rose`
- **Original work**: *Heraldic Rose*
- **Author**: `werewolves`
- **Source URL**: <https://openclipart.org/detail/17475/heraldic-rose>
- **License**: Creative Commons Zero 1.0 Public Domain (`CC0 1.0`, <https://creativecommons.org/publicdomain/zero/1.0/>) — verified via the Openclipart item JSON-LD metadata and <https://openclipart.org/faq>.
- **Modifications**:
  - Flattened all group transforms and converted the six `<circle>` seed elements to path geometry.
  - Removed color fills, gradients, and XML/RDF metadata.
  - Converted separating outlines (between the 5 sepals, outer petals, inner petals, inner 5-pointed star, and 6 central seeds) into widened negative-space cutouts, slightly shrank seed discs for clear spacing, and omitted thin redundant petal-fold lines so the monochrome silhouette stays legible.
  - Combined into a single monochrome compound path (`fillRule: 'nonzero'`), shifted to `(0, 0)` with tight `0 0 203.35 203.25` `viewBox` and 3-decimal coordinate rounding.

### `eagle`
- **Original work**: *Meuble héraldique Aigle éployée*
- **Author**: `Syryatsu` (Wikimedia Commons file page lists original work by `Syryatsu`; latest revision uploaded by `ImperialHerald`)
- **Source URL**: <https://commons.wikimedia.org/wiki/File:Meuble_h%C3%A9raldique_Aigle_%C3%A9ploy%C3%A9e.svg>
- **License**: Public Domain (`PD-self` — released into the public domain by the copyright holder) — verified via Wikimedia Commons `imageinfo`/`extmetadata` API (`LicenseShortName: "Public domain"`, `AttributionRequired: "false"`, `Copyrighted: "False"`).
- **Modifications**:
  - Unlinked and expanded `<use>` mirror clones and flattened group transforms.
  - Removed multi-color fills and strokes.
  - Carved widened negative-space cutout channels along interior overlapping boundaries (inner wing feathers, wing coverts, beak, tongue, brow, legs/talons, and feather/chest/tail detail lines) and enlarged the eye cutout so the silhouette and cutouts remain crisp in monochrome.
  - Combined into a single monochrome compound path (`fillRule: 'nonzero'`), shifted to `(0, 0)` with tight `0 0 534.5 571.5` `viewBox` and 3-decimal coordinate rounding.

## Original Geometric, Nature, and Heraldry Symbols

### Legacy Geometric Symbols (`src/flags/symbols.ts`)
- **`star`, `crescent`, `sun`, `mountain`** — Project original geometric SVG constructions (`origin: 'original'`, CC0 1.0 / Public Domain project source).
  - `star`: Exact collinear 5-pointed star polygon (`0 0 95.11 90.45`).
  - `crescent`: Two-arc geometric crescent (`0 0 87.5 100`).
  - `sun`: Central disc separated by a clean ring gap from 12 triangular rays (`0 0 100 100`).
  - `mountain`: Twin-peak polygon with `evenodd` snow-cap cutouts (`0 0 100 64`).

### Nature Symbols (`src/flags/symbols-nature.ts`)
- **58 original silhouettes** (`origin: 'original'`, CC0 1.0 / Public Domain project source), normalized to tight `(0, 0)` `viewBox` bounds via Bezier/arc bounding-box sampling and 2-decimal rounding:
  - **`weather` (8)**: `lightning-bolt`, `cloud`, `raindrop`, `snowflake`, `rainbow-arch`, `tornado`, `wind-gust`, `cyclone`
  - **`land-water` (10)**: `wave`, `volcano`, `waterfall`, `canyon`, `river-bend`, `mesa`, `glacier`, `sand-dune`, `geyser`, `sea-cliff`
  - **`plants` (12)**: `oak-leaf`, `maple-leaf`, `palm-tree`, `pine-tree`, `olive-branch`, `wheat-sheaf`, `lotus`, `acorn`, `fern-frond`, `cactus`, `tulip`, `clover`
  - **`birds` (9)**: `falcon`, `dove`, `swan`, `owl`, `raven`, `heron`, `pelican`, `swallow`, `rooster`
  - **`land-animals` (10)**: `lion`, `stag`, `wolf`, `bear`, `horse`, `bull`, `fox`, `elephant`, `ram`, `hare`
  - **`sea-life` (9)**: `fish`, `scallop-shell`, `dolphin`, `whale-tail`, `seahorse`, `octopus`, `crab`, `sea-turtle`, `nautilus`

### Heraldry & Geometric Charge Symbols (`src/flags/symbols-heraldry.ts`)
- **59 original silhouettes** (`origin: 'original'`, CC0 1.0 / Public Domain project source), verified for tight `(0, 0)` `viewBox` bounds and 32 px / 96 px legibility:
  - **`celestial` (8)**: `comet`, `ringed-planet`, `armillary-sphere`, `estoile`, `spiral-galaxy`, `sundial`, `eclipse`, `constellation`
  - **`crosses` (10)**: `greek-cross`, `maltese-cross`, `cross-pattee`, `cross-fleury`, `cross-potent`, `celtic-cross`, `cross-of-lorraine`, `cross-bottony`, `cross-moline`, `brigid-cross`
  - **`tools` (11)**: `sickle`, `wheel`, `hammer`, `anvil`, `axe`, `pickaxe`, `gear`, `key`, `scales`, `hourglass`, `shears`
  - **`navigation` (9)**: `anchor`, `compass-rose`, `caravel`, `sextant`, `astrolabe`, `rudder`, `spyglass`, `oar`, `lighthouse`
  - **`architecture` (9)**: `tower`, `gate`, `bridge`, `column`, `windmill`, `obelisk`, `dome`, `pyramid`, `aqueduct`
  - **`heraldry` (12)**: `crown`, `shield`, `sword`, `helmet`, `chalice`, `hunting-horn`, `lyre`, `bell`, `torch`, `gonfalon`, `trident`, `scroll`
