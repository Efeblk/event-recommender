import assert from 'node:assert/strict';
import test from 'node:test';
import { GET } from '../app/api/weather/route.ts';
import { OPEN_METEO_URL } from '../lib/weather.ts';

const request = (query = '') => GET(new Request('http://localhost/api/weather' + query));

await test('weather uses the Istanbul day, city coordinates and a cached afternoon forecast', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-17T21:05:00Z') });
  const upstream = t.mock.method(globalThis, 'fetch', async (url: URL, init: RequestInit) => {
    assert.equal(url.origin + url.pathname, OPEN_METEO_URL);
    assert.equal(url.searchParams.get('timezone'), 'Europe/Istanbul');
    assert.equal(url.searchParams.get('start_date'), '2026-12-18');
    assert.equal(url.searchParams.get('end_date'), '2026-12-18');
    assert.equal(url.searchParams.get('latitude'), '41.0082');
    assert.ok(init.signal instanceof AbortSignal);
    return Response.json({ hourly: {
      time: ['2026-12-18T09:00', '2026-12-18T12:00', '2026-12-18T20:00'],
      temperature_2m: [4, 15, 9],
      precipitation_probability: [95, 0, 65],
      weather_code: [71, 0, 61],
    } });
  });
  const response = await request();
  assert.equal(response.headers.get('cache-control'), 'public, max-age=300');
  assert.deepEqual(await response.json(), { forecast: {
    date: '2026-12-18', district: 'istanbul', minTemperatureC: 9, maxTemperatureC: 15,
    maxPrecipitationProbability: 65, conditions: ['clear', 'rain'], outdoorAdvice: 'poor',
  } });
  await request('?district=İstanbul');
  assert.equal(upstream.mock.callCount(), 1);
});

await test('weather validates one supported district before fetching', async (t) => {
  const upstream = t.mock.method(globalThis, 'fetch', async () => Response.json({}));
  for (const query of ['constructor', '__proto__', 'Antalya', '', 'kartal&district=maltepe', 'x'.repeat(500)]) {
    const response = await request('?district=' + query);
    assert.equal(response.status, 400);
    assert.equal(response.headers.get('cache-control'), 'no-store');
  }
  assert.equal(upstream.mock.callCount(), 0);
  const response = await request('?district=Kadıköy');
  const url = upstream.mock.calls[0].arguments[0];
  assert.ok(url instanceof URL);
  assert.equal(url.searchParams.get('latitude'), '40.9909');
  assert.deepEqual(await response.json(), { forecast: null });
});

await test('timeouts, upstream failures and missing readings return an uncached fallback', async (t) => {
  const upstream = t.mock.method(globalThis, 'fetch', async () => {
    throw new DOMException('timeout', 'TimeoutError');
  });
  const check = async () => {
    const response = await request('?district=Şişli');
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await response.json(), { forecast: null });
  };
  await check();
  upstream.mock.mockImplementation(async () => new Response(null, { status: 503 }));
  await check();
  upstream.mock.mockImplementation(async () => Response.json({ hourly: { time: [] } }));
  await check();
  assert.equal(upstream.mock.callCount(), 3);
});
