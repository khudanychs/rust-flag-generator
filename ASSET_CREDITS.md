# Asset Credits and License Verification

All symbols in [src/flags/symbols.ts](src/flags/symbols.ts), [src/flags/symbols-nature.ts](src/flags/symbols-nature.ts), [src/flags/symbols-heraldry.ts](src/flags/symbols-heraldry.ts), and [src/flags/symbols/historic.ts](src/flags/symbols/historic.ts) are stored locally as monochrome SVG path geometries (`motifCatalog` / `flagSymbols`) with no network access at runtime.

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

### `millrind`
- **Original work**: *Millrind* (`millrind-by-paxed`)
- **Author**: `paxed` (originally published on Openclipart, mirrored on FreeSVG.org)
- **Source URL**: <https://freesvg.org/mill-rind2> (original Openclipart detail: <https://openclipart.org/detail/63571/millrind-by-paxed>)
- **License**: Creative Commons Zero 1.0 Public Domain (`CC0-1.0`, <https://creativecommons.org/publicdomain/zero/1.0/>) — verified via the FreeSVG.org JSON-LD metadata (`Public domain (CC0 1.0)`) and embedded SVG RDF `cc:License` (`http://creativecommons.org/licenses/publicdomain/`).
- **Modifications**:
  - Removed XML/Inkscape/RDF metadata, group transforms, and `1px` strokes.
  - Symmetrized the four splayed curved arms around the center, slightly widened the open rectangular central aperture (`31×27` in `100×160` space), and preserved clear separation between the arms for crisp `32px` legibility.
  - Flattened into two local monochrome paths (`nonzero` arms + `evenodd` pierced hub) with tight `0 0 100 160` `viewBox`.

### `cinquefoil`
- **Original work**: *Floral shape* (*Cinquefoil*, `cinquefoil-by-paxed`)
- **Author**: `paxed` (originally published on Openclipart, mirrored on FreeSVG.org)
- **Source URL**: <https://freesvg.org/floral-shape> (original Openclipart detail: <https://openclipart.org/detail/63595/cinquefoil-by-paxed>)
- **License**: Creative Commons Zero 1.0 Public Domain (`CC0-1.0`, <https://creativecommons.org/publicdomain/zero/1.0/>) — verified via the FreeSVG.org JSON-LD metadata (`Public domain (CC0 1.0)`) and embedded SVG RDF `cc:License` (`http://creativecommons.org/licenses/publicdomain/`).
- **Modifications**:
  - Removed XML/Inkscape/RDF metadata, yellow fill, and `1px` black stroke.
  - Regularized exact 5-fold rotational symmetry of the barbed heraldic petals and slightly narrowed petal swell so all five petals retain wide, clearly readable inter-petal gaps at `32px`.
  - Flattened into a single closed monochrome path (`fillRule: 'nonzero'`) normalized to tight `0 0 100 96.52` `viewBox`.

### `chess-rook`
- **Original work**: *Heraldic chess rook*
- **Author**: `Marnanel` (Wikimedia Commons `User:Marnanel`; latest SVG revision uploaded by `Jpgibert`)
- **Source URL**: <https://commons.wikimedia.org/wiki/File:Heraldic_chess_rook.svg>
- **License**: Public Domain (`PD-self` — released into the public domain by the copyright holder) — verified via Wikimedia Commons `imageinfo`/`extmetadata` API (`LicenseShortName: "Public domain"`, `AttributionRequired: "false"`, `Copyrighted: "False"`) and file page `{{PD-self}}` template.
- **Modifications**:
  - Removed yellow fill, black outline strokes, and thin interior horizontal dividing strokes.
  - Symmetrized the forked two-pronged heraldic rook head, waist, and base, and slightly accentuated the collar projections so the silhouette stays crisp at `32px`.
  - Normalized to a single closed monochrome path (`fillRule: 'nonzero'`) with tight `0 0 69.42 100` `viewBox`.

### `gothic-quatrefoil`
- **Original work**: *Architectural or symbolic quatrefoil*
- **Author**: `AnonMoos` (PostScript/PNG source and SVG revision; first SVG uploaded by `Amada44`)
- **Source URL**: <https://commons.wikimedia.org/wiki/File:Quatrefoil-Architectural-alternate.svg>
- **License**: Public Domain (`PD-user|AnonMoos`) — verified via Wikimedia Commons `imageinfo`/`extmetadata` API (`LicenseShortName: "Public domain"`, `AttributionRequired: "false"`, `Copyrighted: "False"`) and file page `{{PD-user|AnonMoos}}` template.
- **Modifications**:
  - Replaced the thin double-ring construction and white-filled masking circles with a single bold architectural quatrefoil outline featuring four sharp inward gothic cusps and a true transparent inner void.
  - Emitted as a single monochrome compound circular-arc path (`fillRule: 'evenodd'`) normalized to tight `0 0 100 100` `viewBox`.

### `plowshare`
- **Original work**: *Coa Illustration Elements Tool Plowshare* (after *Scheibler Armorial*, c. 1450)
- **Author**: `Vigil Raber` (historical armorial artwork; SVG vectorization uploaded by `PapaRappa97`)
- **Source URL**: <https://commons.wikimedia.org/wiki/File:Coa_Illustration_Elements_Tool_Plowshare.svg>
- **License**: Public Domain (`PD-old-70-1923`) — verified via Wikimedia Commons `imageinfo`/`extmetadata` API (`LicenseShortName: "Public domain"`, `AttributionRequired: "false"`, `Copyrighted: "False"`) and file page `{{PD-old-70-1923}}` template.
- **Modifications**:
  - Removed clip-path, group wrappers, and `#f3f3f3` interior linework/shading overlays.
  - Converted the Scheibler Armorial outer contour directly into a single solid bold monochrome silhouette (`fillRule: 'nonzero'`) normalized to tight `0 0 56.97 100` `viewBox`.

### `bar-knot`
- **Original work**: *Bar knot: basic decorative Celtic/pseudo-Celtic linear knotwork*
- **Author**: `Tintazul` (original PNG; PostScript/SVG vectorization by `AnonMoos`)
- **Source URL**: <https://commons.wikimedia.org/wiki/File:Bar-knot-basic-decorative.svg>
- **License**: Public Domain (`PD-user|AnonMoos`) — verified via Wikimedia Commons `imageinfo`/`extmetadata` API (`LicenseShortName: "Public domain"`, `AttributionRequired: "false"`, `Copyrighted: "False"`) and file page `{{PD-user|AnonMoos}}` template.
- **Modifications**:
  - Expanded `<use>` loop definitions and converted the stroked white-with-black-outline interlace into filled monochrome bands (`fillRule: 'nonzero'`) with no strokes or white masks.
  - Widened the open passages at all 17 alternating over/under crossings so woven band crossings remain clearly readable at `32px`, mitered the rectangular outer frame corners, and normalized to tight `0 0 213.92 100` `viewBox`.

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
