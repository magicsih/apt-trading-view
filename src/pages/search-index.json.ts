import { catalog } from '../lib/catalog.ts';
import { DISTRICTS } from '../lib/market.ts';

export function GET() {
  return Response.json(catalog.apartments.map(({ id, name, district, neighborhood, lot }) => ({
    id, name, district: DISTRICTS[district], neighborhood, lot,
  })), { headers: { 'X-Robots-Tag': 'noindex' } });
}
