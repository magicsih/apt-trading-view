import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { buildCatalog, validateSnapshot, type Snapshot } from './market.ts';
import { fixtureSnapshot } from './fixture.ts';

const path = process.env.APT_SNAPSHOT_PATH ?? '.data/market.json.gz';
function loadSnapshot(): Snapshot {
  if (process.env.APT_FIXTURE === '1') return fixtureSnapshot();
  try {
    return JSON.parse(gunzipSync(readFileSync(path)).toString('utf8'));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT' && !process.env.APT_SNAPSHOT_PATH && process.env.APT_LIVE !== '1') {
      return fixtureSnapshot();
    }
    throw error;
  }
}

export const snapshot = loadSnapshot();
validateSnapshot(snapshot, process.env.APT_LIVE === '1');
export const catalog = buildCatalog(snapshot);
export const neighborhoodApartments = Map.groupBy(catalog.apartments, ({ district, neighborhood }) => `${district}:${neighborhood}`);
export const isPublic = process.env.APT_LIVE === '1';
