import { todayInIstanbul } from '../../../lib/search.ts';
import { districtCoordinates, weather } from '../../../lib/weather.ts';

export async function GET(request: Request) {
  const districts = new URL(request.url).searchParams.getAll('district');
  const district = (districts[0] ?? 'istanbul').trim().toLocaleLowerCase('tr-TR');
  const noStore = { 'Cache-Control': 'no-store' };
  if (districts.length > 1 || districtCoordinates(district).district !== district)
    return Response.json({ error: 'invalid_district' }, { status: 400, headers: noStore });

  const date = todayInIstanbul();
  try {
    const forecast = await weather(date, district);
    if (forecast) {
      // Never let a browser reuse yesterday's forecast after Istanbul midnight.
      const midnight = Date.parse(date + 'T00:00:00+03:00') + 86_400_000;
      const ttl = Math.max(0, Math.min(300, Math.floor((midnight - Date.now()) / 1000)));
      return Response.json({ forecast }, { headers: { 'Cache-Control': `public, max-age=${ttl}` } });
    }
  } catch {
    // A timeout or an upstream error leaves the planner usable.
  }
  return Response.json({ forecast: null }, { headers: noStore });
}
