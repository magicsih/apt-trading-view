import {directory, listings} from '../lib/housing-data.ts';
import { DISTRICTS } from '../lib/market.ts';

export function GET() {
  return Response.json([...directory.map(({ id, name, district, neighborhood, lot }) => ({
    id, name, district: DISTRICTS[district], neighborhood, lot,
  })), ...listings.map(n=>({id:n.id,name:n.name,district:n.address,neighborhood:n.kind,lot:"",notice:true}))], { headers: { 'X-Robots-Tag': 'noindex' } });
}
