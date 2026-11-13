import type { CatalogEntry } from './types.ts';
import { weather } from './symbols/weather.ts';
import { landWater } from './symbols/land-water.ts';
import { plants } from './symbols/plants.ts';
import { birds } from './symbols/birds.ts';
import { landAnimals } from './symbols/land-animals.ts';
import { seaLife } from './symbols/sea-life.ts';

/**
 * Throws an Error if any symbol ID appears more than once across nature symbol groups.
 */
function assertUniqueNatureSymbolIds(
  ...collections: readonly Readonly<Record<string, CatalogEntry>>[]
): void {
  const seen = new Set<string>();
  for (const collection of collections) {
    for (const id of Object.keys(collection)) {
      if (seen.has(id)) {
        throw new Error(`Duplicate symbol ID in nature catalog: "${id}"`);
      }
      seen.add(id);
    }
  }
}

assertUniqueNatureSymbolIds(weather, landWater, plants, birds, landAnimals, seaLife);

/**
 * Nature motif catalog: 58 distinct local monochrome SVG silhouettes
 * across weather, land-water, plants, birds, land-animals, and sea-life.
 */
export const natureSymbols = {
  ...weather,
  ...landWater,
  ...plants,
  ...birds,
  ...landAnimals,
  ...seaLife,
} as const satisfies Readonly<Record<string, CatalogEntry>>;
