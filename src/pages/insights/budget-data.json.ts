import { budgetTrades } from '../../lib/insight-data.ts';

export function GET() {
  return Response.json(budgetTrades, { headers: { 'X-Robots-Tag': 'noindex' } });
}
