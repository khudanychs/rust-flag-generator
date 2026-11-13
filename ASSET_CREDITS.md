# Asset Credits and License Verification

All symbols in [src/flags/symbols.ts](src/flags/symbols.ts) are stored locally as monochrome SVG path geometries with no network access at runtime.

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
  - Converted separating outlines (between the 5 sepals, outer petals, inner petals, inner 5-pointed star, and 6 central seeds) into widened negative-space cutouts, slightly shrank seed discs for clear spacing, and omitted thin redundant petal-fold lines so the monochrome silhouette stays legible at 32 px width.
  - Combined into a single monochrome compound path (`fillRule: 'nonzero'`), shifted to `(0, 0)` with tight `0 0 203.35 203.25` `viewBox` and 3-decimal coordinate rounding.

### `eagle`
- **Original work**: *Meuble héraldique Aigle éployée*
- **Author**: `Syryatsu` (Wikimedia Commons file page lists original work by `Syryatsu`; latest revision uploaded by `ImperialHerald`)
- **Source URL**: <https://commons.wikimedia.org/wiki/File:Meuble_h%C3%A9raldique_Aigle_%C3%A9ploy%C3%A9e.svg>
- **License**: Public Domain (`PD-self` — released into the public domain by the copyright holder) — verified via Wikimedia Commons `imageinfo`/`extmetadata` API (`LicenseShortName: "Public domain"`, `AttributionRequired: "false"`, `Copyrighted: "False"`).
- **Modifications**:
  - Unlinked and expanded `<use>` mirror clones and flattened group transforms.
  - Removed multi-color fills and strokes.
  - Carved widened negative-space cutout channels along interior overlapping boundaries (inner wing feathers, wing coverts, beak, tongue, brow, legs/talons, and feather/chest/tail detail lines) and enlarged the eye cutout so the silhouette and cutouts remain crisp in monochrome at 32 px width.
  - Combined into a single monochrome compound path (`fillRule: 'nonzero'`), shifted to `(0, 0)` with tight `0 0 534.5 571.5` `viewBox` and 3-decimal coordinate rounding.

## Original Geometric Symbols

### `star`, `crescent`, `sun`, `mountain`
- **Author**: Project original geometric SVG constructions (`src/flags/symbols.ts`).
- **License**: CC0 1.0 / Public Domain (project source).
- **Notes**:
  - `star`: Exact collinear 5-pointed star polygon (`0 0 95.11 90.45`).
  - `crescent`: Two-arc geometric crescent (`0 0 87.5 100`).
  - `sun`: Central disc separated by a clean ring gap from 12 triangular rays (`0 0 100 100`).
  - `mountain`: Twin-peak polygon with `evenodd` snow-cap cutouts (`0 0 100 64`).
