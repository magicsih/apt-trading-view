import { rentals } from '../../lib/housing-data.ts';
import type { APIRoute } from 'astro';
export function getStaticPaths() {
  const buckets = Map.groupBy([...rentals.keys()], (id) => id.slice(6, 8));
  return [...buckets].map(([part, ids]) => ({ params: { part }, props: { ids } }));
}
export const GET: APIRoute = ({ props }) =>
  Response.json(
    Object.fromEntries(
      (props.ids as string[]).map((id) => [
        id,
        rentals
          .get(id)!
          .map(({ area, date, deposit, rent, floor, kind, renewal }) => ({
            area,
            date,
            deposit,
            rent,
            floor,
            kind,
            renewal,
          })),
      ]),
    ),
  );
