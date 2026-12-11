import { DISTRICTS, districtCodes, monthsEnding, seoulDay, type Snapshot, type Trade } from './market.ts';

export function fixtureSnapshot(collectedAt = '2026-12-11T00:00:00.000Z'): Snapshot {
  const months = monthsEnding(seoulDay(collectedAt).slice(0, 7), 60);
  return {
    version: 1, kind: 'fixture', collectedAt,
    partitions: districtCodes.flatMap((district, districtIndex) => months.map((month, index) => {
      const rows: Trade[] = [];
      if (index % 7 !== 0) {
        for (const apartment of [1, 2]) {
          for (const area of ['59.82', '84.95', '84.95']) {
            const neighborhood = district === '11710' ? ['가락동', '잠실동'][apartment - 1]
              : district === '11740' ? ['고덕동', '상일동'][apartment - 1] : '예시동';
            const price = 84000 + districtIndex * 2370 + index * 680 + (index % 5) * 3500 + (area === '84.95' ? 25000 : 0);
            rows.push({
              apartmentId: `${district}-sample-${apartment}`, name: `예시 ${DISTRICTS[district]} ${apartment}단지`,
              neighborhood, lot: String(apartment), area, date: `${month}-0${rows.length + 1}`,
              price: price + rows.length * 1000, floor: rows.length + 3, type: rows.length % 4 ? 'brokered' : 'direct', cancelled: false,
            });
          }
        }
      }
      return { district, month, fetchedAt: collectedAt, unmatched: 0, rows };
    })),
  };
}
