import type { CatalogEntry } from './types.ts';
import { celestial } from './symbols/celestial.ts';
import { crosses } from './symbols/crosses.ts';
import { tools } from './symbols/tools.ts';
import { navigation } from './symbols/navigation.ts';
import { architecture } from './symbols/architecture.ts';
import { heraldry } from './symbols/heraldry.ts';

/**
 * Typed catalog wrapper preserving literal heraldry symbol IDs.
 */
export type HeraldryCatalog<Id extends string> = Readonly<Record<Id, CatalogEntry>>;

/**
 * Throws an Error if any symbol ID appears more than once across heraldry symbol groups.
 */
function assertUniqueHeraldrySymbolIds(
  ...collections: readonly Readonly<Record<string, CatalogEntry>>[]
): void {
  const seen = new Set<string>();
  for (const collection of collections) {
    for (const id of Object.keys(collection)) {
      if (seen.has(id)) {
        throw new Error(`Duplicate symbol ID in heraldry catalog: "${id}"`);
      }
      seen.add(id);
    }
  }
}

assertUniqueHeraldrySymbolIds(celestial, crosses, tools, navigation, architecture, heraldry);

/**
 * 59 original monochrome heraldic and geometric SVG symbol geometries
 * across celestial, crosses, tools, navigation, architecture, and heraldry.
 */
export const heraldrySymbols = {
  ...celestial,
  ...crosses,
  ...tools,
  ...navigation,
  ...architecture,
  ...heraldry,
} as const satisfies HeraldryCatalog<string>;
