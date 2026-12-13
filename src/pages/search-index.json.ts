import { properties } from '../lib/auction-data.ts';
import { directory, listings } from '../lib/housing-data.ts';
import { DISTRICTS } from '../lib/market.ts';

export function GET() {
  return Response.json(
    [
      ...directory.map(({ id, name, district, neighborhood, lot }) => ({
        id,
        name,
        district: DISTRICTS[district],
        neighborhood,
        lot,
      })),
      ...properties.map(({ item, apt }) => ({
        id: item.id,
        name: '공매 ' + (apt?.name ?? item.name) + ' ' + item.id,
        district: item.district ? DISTRICTS[item.district] : '서울',
        neighborhood: item.dong,
        lot: item.lot,
        auction: true,
      })),
      ...listings.map((n) => ({
        id: n.id,
        name: n.name,
        district: n.address,
        neighborhood: n.kind,
        lot: '',
        notice: true,
      })),
    ],
    { headers: { 'X-Robots-Tag': 'noindex' } },
  );
}
