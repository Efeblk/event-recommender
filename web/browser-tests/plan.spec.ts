import { expect, test } from './offline';

const forecast = {
  date: '2026-12-18', district: 'istanbul', conditions: ['clear', 'rain'],
  minTemperatureC: 9.2, maxTemperatureC: 15.1, maxPrecipitationProbability: 65, outdoorAdvice: 'poor',
};

const card = {
  id: 'event-1',
  title: 'Gece Cazı',
  startsAt: '2026-10-03T17:00:00.000Z',
  checkedAt: '2026-10-02T11:05:00.000Z',
  venue: 'Sahne İstanbul',
  district: 'Kadıköy',
  address: 'Kadıköy, İstanbul',
  category: 'Konser',
  price: 450,
  currency: 'TRY',
  priceKind: 'exact',
  availability: 'available',
  url: 'https://tickets.example/event-1',
  imageUrl: '',
  source: 'bubilet',
  offers: [],
};

const ndjson = (events: unknown[]) =>
  events.map((event) => JSON.stringify(event)).join('\n') + '\n';

const starterPrompt =
  'Bu hafta sonu akşam kişi başı 600 TL altı bir konser';

test.describe('plan assistant', () => {
  test('shows the Istanbul afternoon forecast without crowding the composer', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-12-18T10:00:00Z'));
    await page.route('**/api/weather', (route) => route.fulfill({ json: { forecast } }));
    await page.goto('/');
    const weather = page.getByLabel('İstanbul hava durumu');
    await expect(weather).toContainText('Bugün · 12.00–23.00');
    await expect(weather).toContainText('9–15 °C');
    await expect(weather).toContainText('Yağmurlu');
    await expect(weather).toContainText('Yağış ihtimali en çok %65');
    await expect(weather).toContainText('Kapalı mekân önerilir');
    await expect(weather.locator('.forecast')).toHaveAttribute('data-weather', 'rain');
    await expect(weather.locator('.forecast-reading svg')).toBeVisible();
    await expect(weather.locator('.forecast-scene .rainfall')).toBeVisible();
    await expect(page.getByLabel('Mesajın')).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });

  test('animates each reported sky and keeps a static scene with reduced motion', async ({ page }) => {
    const scenes = [
      ['cloudy', 'clouds'], ['rain', 'rainfall'], ['clear', 'sunbeams'],
      ['snow', 'snowfall'], ['fog', 'mist'], ['thunderstorm', 'lightning'],
    ];
    const forecasts = scenes.map(([kind], index) => ({
      ...forecast, date: `2026-12-${19 + index}`, district: 'kadıköy', conditions: [kind],
      ...(kind === 'cloudy' ? { minTemperatureC: 12, maxTemperatureC: 14, maxPrecipitationProbability: 3, outdoorAdvice: 'good' } : {}),
    }));
    await page.route('**/api/agent', (route) => route.fulfill({
      contentType: 'application/x-ndjson',
      body: ndjson([{ type: 'done', forecasts }]),
    }));
    await page.goto('/');
    await page.getByLabel('Mesajın').fill('Kadıköy hava durumu');
    await page.keyboard.press('Enter');
    const cards = page.locator('.agent-reply .forecast');
    await expect(cards).toHaveCount(scenes.length);
    for (const [index, [kind, layer]] of scenes.entries()) {
      const card = cards.nth(index);
      await expect(card).toHaveAttribute('data-weather', kind);
      const sky = card.locator('svg.forecast-scene[aria-hidden="true"]');
      await expect(sky.locator('.' + layer)).toBeVisible();
      await expect(sky).toHaveCSS('pointer-events', 'none');
      expect(await sky.evaluate((svg) => svg.getAnimations({ subtree: true }).length)).toBeGreaterThan(0);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect.poll(() => page.evaluate(() => document.getAnimations().length)).toBe(0);
    await expect(cards.locator('.forecast-scene:visible')).toHaveCount(scenes.length);
  });

  test('drops the previous day at Istanbul midnight even if the next forecast is missing', async ({ page }) => {
    await page.clock.install({ time: new Date('2026-12-18T20:59:30Z') });
    let requests = 0;
    await page.route('**/api/weather', (route) => route.fulfill({
      json: { forecast: ++requests === 1 ? forecast : null },
    }));
    await page.goto('/');
    const weather = page.getByLabel('İstanbul hava durumu');
    await expect(weather).toBeVisible();
    await page.clock.fastForward(31_000);
    await expect(weather).toBeHidden();
    await expect.poll(() => requests).toBe(2);
  });

  test('offline weather stays hidden and reduced motion leaves starter controls usable', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.route('**/api/weather', (route) => route.abort());
    const failed = page.waitForEvent('requestfailed', (req) => req.url().endsWith('/api/weather'));
    await page.goto('/');
    await failed;
    await expect(page.getByLabel('İstanbul hava durumu')).toBeHidden();
    const starter = page.getByRole('button', { name: /Konser · Bütçe/ });
    await starter.click();
    await expect(starter).toHaveAttribute('data-selected', 'true');
    await expect(page.getByLabel('Mesajın')).toBeFocused();
    expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
  });

  test('uses the tool forecast for the reply and copies only answer text', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', {
        value: { writeText: async (value: string) => sessionStorage.setItem('copied', value) },
      });
    });
    await page.route('**/api/agent', (route) => route.fulfill({
      contentType: 'application/x-ndjson',
      body: ndjson([
        { type: 'tool', name: 'get_weather' },
        { type: 'text', text: 'Kapalı bir yer seçelim.' },
        { type: 'done', forecasts: [{ ...forecast, district: 'kadıköy' }] },
      ]),
    }));
    await page.goto('/');
    await page.getByLabel('Mesajın').fill('Kadıköy hava durumu');
    await page.keyboard.press('Enter');
    const weather = page.locator('.agent-reply .forecast');
    await expect(weather).toContainText('Kadıköy · 18 Ara · 12.00–23.00');
    await expect(weather).toContainText('9–15 °C');
    await expect(weather).toContainText('Yağış en çok %65');
    await expect(weather.locator('[data-advice="poor"]')).toHaveText('Kapalı mekân önerilir');
    await expect(weather.getByRole('link', { name: 'Open-Meteo' })).toHaveAttribute('href', 'https://open-meteo.com/');
    await expect(page.getByRole('article')).toHaveCount(0);
    await page.getByRole('button', { name: 'Yanıtı kopyala' }).click();
    await expect(page.getByText('Kopyalandı')).toBeVisible();
    expect(await page.evaluate(() => sessionStorage.getItem('copied'))).toBe('Kapalı bir yer seçelim.');
  });

  test('keeps partial forecasts honest and separates the reply, map and picks', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.route('**/api/agent', (route) => route.fulfill({
      contentType: 'application/x-ndjson',
      body: ndjson([
        { type: 'tool', name: 'search_events' },
        { type: 'tool', name: 'get_weather' },
        { type: 'text', text: '**Friday**\n- Jazz in Kadıköy' },
        { type: 'cards', tool: 'search_events', cards: [
          card, { ...card, id: 'other', district: '', address: '' },
        ] },
        { type: 'done', forecasts: [
          { ...forecast, district: 'kadıköy', outdoorAdvice: 'risky', maxPrecipitationProbability: 35 },
          { ...forecast, district: 'beşiktaş', conditions: [], maxPrecipitationProbability: null },
        ] },
      ]),
    }));
    await page.goto('/');
    await page.getByLabel('Mesajın').fill('Show me jazz events and the weather');
    await page.keyboard.press('Enter');
    const reply = page.locator('.agent-reply');
    const strips = reply.locator('.forecast');
    await expect(strips).toHaveCount(2);
    await expect(strips.first().locator('[data-advice="risky"]')).toHaveText('Risky outdoors');
    await expect(strips.last()).toContainText('Beşiktaş · 18 Dec');
    await expect(strips.last()).toContainText('9–15 °C');
    await expect(strips.last().locator('.forecast-note')).toHaveCount(0);
    await expect(strips.last().locator('.forecast-scene')).toHaveCount(0);
    await expect(strips.last()).not.toHaveAttribute('data-weather');
    await expect(page.locator('.agent-reply + .event-map + .event-picks h2')).toHaveText('Event picks 2');
    const summary = page.locator('.event-map summary');
    await expect(summary).toContainText('1 district · 1 event');
    await expect(summary).toContainText('1 without a confirmed district');
    expect(await strips.first().evaluate((strip) =>
      strip.getBoundingClientRect().width === strip.parentElement!.getBoundingClientRect().width,
    )).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
  });

  test('streams tool status, text and cards from tool results', async ({
    page,
  }) => {
    const bodies: unknown[] = [];
    await page.route('**/api/agent', async (route) => {
      bodies.push(route.request().postDataJSON());
      await route.fulfill({
        status: 200,
        contentType: 'application/x-ndjson',
        body: ndjson([
          { type: 'tool', name: 'search_events' },
          { type: 'tool', name: 'search_events' },
          { type: 'cards', tool: 'search_events', cards: [card] },
          { type: 'text', text: 'Gece Cazı cumartesi akşamı için uygun.' },
          { type: 'done' },
        ]),
      });
    });
    await page.goto('/');
    await page.getByLabel('Mesajın').fill('Cumartesi Kadıköy konser');
    await page.getByRole('button', { name: 'Gönder' }).click();
    await expect(
      page.getByText('Gece Cazı cumartesi akşamı için uygun.'),
    ).toBeVisible();
    await expect(page.getByText('Etkinlikler aranıyor')).toBeVisible();
    await expect(page.getByText('Etkinlikler aranıyor')).toHaveCount(1);
    await expect(page.locator('.event-map summary')).toContainText('1 ilçe · 1 etkinlik');
    await expect(page.locator('.map-counts small')).toHaveCount(0);
    await expect(
      page.getByRole('heading', { name: 'Gece Cazı' }),
    ).toBeVisible();
    await expect(page.getByText(/Kontrol edildi: 2 Eki/)).toBeVisible();
    await expect(page.getByRole('link', { name: /Bubilet/ })).toHaveAttribute(
      'href',
      card.url,
    );

    await page.getByLabel('Mesajın').fill('daha ucuz olsun');
    await page.keyboard.press('Enter');
    await expect.poll(() => bodies.length).toBe(2);
    const [first, second] = bodies as { sessionId: string; message: string }[];
    expect(second.sessionId).toBe(first.sessionId);
    expect(second.message).toBe('daha ucuz olsun');
  });

  test('a starter fills and focuses the composer before the first turn', async ({ page }) => {
    const requests: unknown[] = [];
    await page.route('**/api/agent', async (route) => {
      requests.push(route.request().postDataJSON());
      await route.fulfill({
        status: 200,
        contentType: 'application/x-ndjson',
        body: ndjson([{ type: 'text', text: 'Tamam.' }, { type: 'done' }]),
      });
    });

    await page.goto('/');
    const composer = page.getByLabel('Mesajın');
    await page.getByRole('button', { name: /Konser · Bütçe/ }).click();
    await expect(composer).toHaveValue(starterPrompt);
    await expect(composer).toBeFocused();
    expect(requests).toHaveLength(0);
    await composer.press('Enter');
    await expect(page.getByText('Tamam.', { exact: true })).toBeVisible();
    expect(requests).toEqual([expect.objectContaining({ message: starterPrompt })]);
    await expect(page.getByRole('button', { name: /Konser · Bütçe/ })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Plan asistanı' })).toBeVisible();
  });

  test('renders tool posters and fills the composer from card and follow-up actions', async ({ page }) => {
    const posterUrl = 'https://tickets.example/poster.svg';
    const brokenUrl = 'https://tickets.example/missing-poster.svg';
    await page.route(posterUrl, (route) => route.fulfill({
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="10"><rect width="16" height="10" fill="green"/></svg>',
    }));
    await page.route(brokenUrl, (route) => route.fulfill({ status: 404 }));
    let requests = 0;
    await page.route('**/api/agent', (route) => {
      requests++;
      return route.fulfill({
        status: 200,
        contentType: 'application/x-ndjson',
        body: ndjson([
          { type: 'tool', name: 'search_events' },
          {
            type: 'cards',
            tool: 'search_events',
            cards: [
              { ...card, imageUrl: posterUrl },
              { ...card, id: 'event-2', title: 'Sahne Cazı' },
              { ...card, id: 'event-3', title: 'Caz Gecesi', imageUrl: brokenUrl },
            ],
          },
          { type: 'text', text: 'Üç seçenek buldum.' },
          { type: 'done' },
        ]),
      });
    });

    await page.goto('/');
    const composer = page.getByLabel('Mesajın');
    await composer.fill('Kadıköy konser');
    await page.getByRole('button', { name: 'Gönder' }).click();

    const eventCard = page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Gece Cazı' }) });
    const poster = eventCard.locator('.agent-card-poster img');
    await poster.scrollIntoViewIfNeeded();
    await expect(poster).toHaveAttribute('src', posterUrl);
    await expect(poster).toHaveAttribute('loading', 'lazy');
    await expect(poster).toHaveAttribute('decoding', 'async');
    await expect(poster).toHaveAttribute('referrerpolicy', 'no-referrer');
    await expect.poll(() => poster.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBe(16);

    const withoutImage = page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Sahne Cazı' }) });
    await expect(withoutImage.locator('.agent-card-poster img')).toHaveCount(0);
    await expect(withoutImage.locator('.agent-card-fallback svg')).toBeVisible();
    const withBrokenImage = page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Caz Gecesi' }) });
    await withBrokenImage.locator('.agent-card-poster').scrollIntoViewIfNeeded();
    await expect(withBrokenImage.locator('.agent-card-poster img')).toHaveCount(0);
    await expect(withBrokenImage.locator('.agent-card-fallback svg')).toBeVisible();

    await eventCard.getByRole('button', { name: 'Plana ekle' }).click();
    await expect(composer).toHaveValue('"Gece Cazı" etkinliğinin ayrıntılarını göster ve akşam planına ekle');
    await expect(composer).toBeFocused();
    await page.getByRole('button', { name: 'Daha ucuz seçenekler' }).click();
    await expect(composer).toHaveValue('Daha ucuz seçenekler');
    await expect(composer).toBeFocused();
    expect(requests).toBe(1);
  });

  test('shows a clear message when the assistant is not configured', async ({
    page,
  }) => {
    await page.route('**/api/agent', (route) =>
      route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({ code: 'agent_unavailable', error: 'x' }),
      }),
    );
    await page.goto('/');
    await page.getByLabel('Mesajın').fill('konser');
    await page.getByRole('button', { name: 'Gönder' }).click();
    await expect(page.getByRole('alert')).toHaveText(
      'Asistan henüz yapılandırılmadı.',
    );
    await expect(page.getByLabel('Mesajın')).toBeEnabled();
  });

  test('sorts result cards by price and by date without a new request', async ({ page }) => {
    let requests = 0;
    await page.route('**/api/agent', (route) => {
      requests++;
      return route.fulfill({
        status: 200,
        contentType: 'application/x-ndjson',
        body: ndjson([
          {
            type: 'cards',
            tool: 'search_events',
            cards: [
              { ...card, id: 'a', title: 'Pahalı Konser', price: 900, startsAt: '2026-10-03T17:00:00.000Z' },
              { ...card, id: 'b', title: 'Fiyatsız Konser', price: null, priceKind: null, startsAt: '2026-10-01T17:00:00.000Z' },
              { ...card, id: 'c', title: 'Ucuz Konser', price: 150, startsAt: '2026-10-02T17:00:00.000Z' },
            ],
          },
          { type: 'done' },
        ]),
      });
    });
    await page.goto('/');
    await page.getByLabel('Mesajın').fill('konser');
    await page.getByRole('button', { name: 'Gönder' }).click();
    const titles = page.locator('.agent-card h3');
    await expect(titles).toHaveText(['Pahalı Konser', 'Fiyatsız Konser', 'Ucuz Konser']);
    const priceSort = page.getByRole('button', { name: 'Fiyat', exact: true });
    await priceSort.click();
    await expect(titles).toHaveText(['Ucuz Konser', 'Pahalı Konser', 'Fiyatsız Konser']);
    await expect(priceSort).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: 'Tarih' }).click();
    await expect(titles).toHaveText(['Fiyatsız Konser', 'Ucuz Konser', 'Pahalı Konser']);
    expect(requests).toBe(1);
  });

  test('keeps the original suggestion, plan and free cues when sorting', async ({ page }) => {
    const planned = { ...card, id: 'second', price: 50 };
    const other = { ...card, id: 'third', price: 0, priceKind: 'starting_at' };
    await page.route('**/api/agent', (route) => route.fulfill({
      contentType: 'application/x-ndjson',
      body: ndjson([
        { type: 'cards', tool: 'search_events', cards: [card, planned, other, { ...card, id: 'free', price: 0 }] },
        { type: 'cards', tool: 'plan_outing', cards: [planned, { ...card, id: 'fourth' }] },
        { type: 'cards', tool: 'get_event_details', cards: [planned] },
        { type: 'done' },
      ]),
    }));
    await page.goto('/');
    await page.getByLabel('Mesajın').fill('konser');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('article')).toHaveCount(5);
    await page.getByRole('button', { name: 'Fiyat', exact: true }).click();
    const green = 'rgb(225, 241, 228)';
    const featured = page.locator('[data-event-id="event-1"]');
    await expect(featured).toContainText('Öne çıkan');
    await expect(featured).toHaveCSS('background-color', green);
    for (const id of ['second', 'fourth']) {
      const item = page.locator('[data-event-id="' + id + '"]');
      await expect(item).toContainText('Planda');
      await expect(item).toHaveCSS('background-color', green);
    }
    await expect(page.locator('[data-event-id="free"]')).toHaveCSS('background-color', green);
    await expect(page.locator('[data-event-id="third"]')).not.toHaveCSS('background-color', green);
  });

  test('omits the map when only text and venue names mention a district', async ({ page }) => {
    await page.route('**/api/agent', (route) => route.fulfill({
      contentType: 'application/x-ndjson',
      body: ndjson([
        { type: 'text', text: 'Kadıköy' },
        { type: 'cards', tool: 'get_event_details', cards: [
          { ...card, venue: 'Kadıköy Sahne', district: 'İstanbul Anadolu', address: '' },
        ] },
        { type: 'done' },
      ]),
    }));
    await page.goto('/');
    await page.getByLabel('Mesajın').fill('Show me a jazz concert');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('article')).toBeVisible();
    await expect(page.locator('.event-map, .agent-card-cue')).toHaveCount(0);
  });

  test('maps only supported districts and links pins to the cards in this turn', async ({ page }) => {
    const other = { ...card, id: 'second', title: 'Rock', district: '', address: '34340 Beşiktaş/İstanbul' };
    const unknown = { ...card, id: 'unknown', district: 'İstanbul Avrupa', address: '' };
    await page.route('**/api/agent', (route) => route.fulfill({
      contentType: 'application/x-ndjson',
      body: ndjson([
        { type: 'tool', name: 'get_weather' },
        { type: 'cards', tool: 'search_events', cards: [
          card, other, { ...other, id: 'third', title: 'Folk', price: 0 }, unknown,
        ] },
        { type: 'done', forecasts: [{
          ...forecast, district: 'beşiktaş', conditions: ['cloudy'], outdoorAdvice: 'good',
          minTemperatureC: 11, maxTemperatureC: 14, maxPrecipitationProbability: 5,
        }] },
      ]),
    }));
    await page.goto('/');
    await page.getByLabel('Mesajın').fill('konser');
    await page.keyboard.press('Enter');
    const map = page.locator('.event-map');
    await expect(page.locator('[data-advice="good"]')).toHaveText('Açık hava için uygun');
    await expect(map.locator('summary')).toContainText('2 ilçe · 3 etkinlik');
    await expect(map.locator('summary')).toContainText('1 kayıtta ilçe doğrulanamadı');
    await expect(page.locator('.event-picks h2')).toHaveText('Etkinlik önerileri 4');
    await expect(map.locator('.map-canvas > svg')).toBeVisible();
    await expect(map.locator('.map-pin')).toHaveCount(2);
    const pin = map.getByRole('button', { name: 'Beşiktaş · 2 etkinlik' });
    await pin.focus();
    await expect(pin).toHaveAttribute('aria-pressed', 'true');
    const info = map.locator('.map-info');
    await expect(info.locator('li')).toHaveCount(2);
    await expect(info).toContainText('Rock');
    await expect(info).toContainText('Sahne İstanbul');
    await expect(info).toContainText('20:00');
    await expect(info).toContainText('Ücretsiz');
    await expect(info.getByRole('link').first()).toHaveAttribute('href',
      'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent('Sahne İstanbul, 34340 Beşiktaş/İstanbul, İstanbul'));
    await pin.click();
    const selected = page.locator('[data-event-id="second"]');
    await expect(selected).toHaveAttribute('data-map-selected', 'true');
    await expect(selected).toBeInViewport();
    await info.getByRole('button', { name: 'Folk' }).click();
    await expect(page.locator('[data-event-id="third"]')).toHaveAttribute('data-map-selected', 'true');
    await page.locator('[data-event-id="event-1"] .ticket-link').focus();
    await expect(map.getByRole('button', { name: /Kadıköy/ })).toHaveAttribute('data-hovered', 'true');
    await map.locator('summary').click();
    await expect(info).toBeHidden();
    await map.locator('summary').click();
    await expect(info).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });

  test('stops a running answer and keeps the composer usable', async ({ page }) => {
    await page.route('**/api/agent', async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 5_000));
      await route
        .fulfill({ status: 200, contentType: 'application/x-ndjson', body: ndjson([{ type: 'done' }]) })
        .catch(() => undefined);
    });
    await page.goto('/');
    await page.getByLabel('Mesajın').fill('konser');
    await page.getByRole('button', { name: 'Gönder' }).click();
    const shell = page.locator('.agent-form');
    const ring = (property: string) => shell.evaluate((form, name) =>
      getComputedStyle(form, '::after').getPropertyValue(name), property);
    await expect(shell).toHaveAttribute('aria-busy', 'true');
    await expect.poll(() => ring('animation-name')).toBe('composer-light');
    expect(await ring('animation-play-state')).toBe('running');
    await expect.poll(() => ring('opacity')).toBe('1');
    expect(await ring('background-image')).toContain('conic-gradient');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect.poll(() => ring('animation-name')).toBe('none');
    expect(await ring('background-color')).toBe('rgb(33, 113, 97)');
    await page.getByRole('button', { name: 'Durdur' }).click();
    await expect(shell).toHaveAttribute('aria-busy', 'false');
    await expect.poll(() => ring('opacity')).toBe('0');
    await expect(page.getByText('Yanıtı durdurdun.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Gönder' })).toBeEnabled();
    await expect(page.getByLabel('Mesajın')).toBeEnabled();
  });

  test('retries the last message after a failure', async ({ page }) => {
    const messages: string[] = [];
    await page.route('**/api/agent', (route) => {
      messages.push((route.request().postDataJSON() as { message: string }).message);
      return messages.length === 1
        ? route.fulfill({
            status: 429,
            contentType: 'application/json',
            body: JSON.stringify({ code: 'rate_limited', error: 'x' }),
          })
        : route.fulfill({
            status: 200,
            contentType: 'application/x-ndjson',
            body: ndjson([{ type: 'text', text: 'Tamam.' }, { type: 'done' }]),
          });
    });
    await page.goto('/');
    await page.getByLabel('Mesajın').fill('caz');
    await page.getByRole('button', { name: 'Gönder' }).click();
    await expect(page.getByRole('alert')).toHaveText('Çok fazla istek gönderildi. Biraz sonra yeniden dene.');
    await page.getByRole('button', { name: 'Yeniden dene' }).click();
    await expect(page.getByText('Tamam.', { exact: true })).toBeVisible();
    await expect(page.getByRole('alert')).toHaveCount(0);
    expect(messages).toEqual(['caz', 'caz']);
    await expect(page.locator('.agent-turn-user')).toHaveCount(1);
  });

  test('a new conversation uses a new session', async ({ page }) => {
    const sessions: string[] = [];
    await page.route('**/api/agent', async (route) => {
      sessions.push(
        (route.request().postDataJSON() as { sessionId: string }).sessionId,
      );
      await route.fulfill({
        status: 200,
        contentType: 'application/x-ndjson',
        body: ndjson([{ type: 'text', text: 'Tamam.' }, { type: 'done' }]),
      });
    });
    await page.goto('/');
    await page.getByLabel('Mesajın').fill('konser');
    await page.keyboard.press('Enter');
    await expect(page.getByText('Tamam.')).toBeVisible();
    await page.getByRole('button', { name: 'Yeni sohbet' }).click();
    await expect(page.getByText('Tamam.')).toHaveCount(0);
    await page.getByLabel('Mesajın').fill('tiyatro');
    await page.keyboard.press('Enter');
    await expect.poll(() => sessions.length).toBe(2);
    expect(sessions[1]).not.toBe(sessions[0]);
  });

  test('renders safe assistant Markdown and English tool status', async ({
    page,
  }) => {
    await page.route('**/api/agent', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/x-ndjson',
        body: ndjson([
          { type: 'tool', name: 'search_events' },
          {
            type: 'text',
            text: '**Good options**\n* First event\n* Second event\n\n<script>alert(1)</script> <b>unsafe</b>',
          },
          { type: 'done' },
        ]),
      }),
    );
    await page.goto('/');
    await page.getByLabel('Mesajın').fill('Find jazz events');
    await page.getByRole('button', { name: 'Gönder' }).click();

    const answer = page.locator('.agent-turn-assistant');
    await expect(answer.getByText('Searching events')).toBeVisible();
    await expect(answer.locator('strong')).toHaveText('Good options');
    await expect(answer.locator('li')).toHaveCount(2);
    await expect(answer).toContainText(
      '<script>alert(1)</script> <b>unsafe</b>',
    );
    await expect(answer).not.toContainText('**Good options**');
    await expect(answer.locator('script, b')).toHaveCount(0);
  });

  test('renders ordered lists and keeps source HTML in text nodes', async ({ page }) => {
    await page.route('**/api/agent', (route) => route.fulfill({
      status: 200,
      contentType: 'application/x-ndjson',
      body: ndjson([
        {
          type: 'text',
          text: '- First option\n3. *Then* see <b>unsafe</b>\n4. Go home',
        },
        { type: 'done' },
      ]),
    }));
    await page.goto('/');
    await page.getByLabel('Mesajın').fill('Find jazz events');
    await page.getByRole('button', { name: 'Gönder' }).click();

    const answer = page.locator('.agent-turn-assistant');
    await expect(answer.locator('ul li')).toHaveText(['First option']);
    await expect(answer.locator('ol')).toHaveAttribute('start', '3');
    await expect(answer.locator('ol li')).toHaveText(['Then see <b>unsafe</b>', 'Go home']);
    await expect(answer.locator('ol em')).toHaveText('Then');
    await expect(answer.locator('b')).toHaveCount(0);
  });

  test('waits for hydration before enabling the composer', async ({ page }) => {
    let releaseScripts!: () => void;
    const scriptsReleased = new Promise<void>((resolve) => {
      releaseScripts = resolve;
    });
    let sawScript!: () => void;
    const scriptRequested = new Promise<void>((resolve) => {
      sawScript = resolve;
    });

    await page.route('**/_next/static/**/*.js', async (route) => {
      sawScript();
      await scriptsReleased;
      await route.continue();
    });

    const navigation = page.goto('/', { waitUntil: 'commit' });
    const message = page.getByRole('textbox', { name: 'Mesajın' });
    const send = page.getByRole('button', { name: 'Gönder' });
    const restart = page.getByRole('button', { name: 'Yeni sohbet' });
    const starter = page.getByRole('button', { name: /Konser · Bütçe/ });
    try {
      await navigation;
      await scriptRequested;
      await expect(message).toBeDisabled();
      await expect(send).toBeDisabled();
      await expect(restart).toBeDisabled();
      await expect(starter).toBeDisabled();
    } finally {
      releaseScripts();
    }

    await expect(message).toBeEnabled();
    await expect(send).toBeEnabled();
    await expect(restart).toBeEnabled();
    await expect(starter).toBeEnabled();
  });

  test('keeps navigation and the composer visible at 390px', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    const nav = page.getByRole('navigation', { name: 'Ana menü' });
    const link = nav.getByRole('link', { name: 'Plan asistanı' });
    await expect(link).toHaveAttribute('href', '/');
    await expect(link).toHaveAttribute('aria-current', 'page');
    await expect(link).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole('link', { name: 'Etkinlikler', exact: true })).toHaveCount(0);
    await expect(page.getByRole('textbox', { name: 'Mesajın' })).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole('button', { name: 'Gönder' })).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole('button', { name: 'Yeni sohbet' })).toBeInViewport({ ratio: 1 });
  });

  test('redirects the old /plan URL to the assistant', async ({ page }) => {
    await page.goto('/plan');
    await expect(page).toHaveURL('/');
    await expect(page.getByRole('heading', { name: 'Plan asistanı' })).toBeVisible();
    await expect(page.getByRole('textbox', { name: 'Mesajın' })).toBeEnabled();
  });

  test('shows the live catalog size and check date, with a safe fallback', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByText('İstanbul · doğrulanmış bilet kayıtları')).toBeVisible();
    await page.route('**/api/health', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          status: 'ok',
          catalog: { status: 'ready', eligible: 2301, lastCheckedAt: '2026-12-15T12:51:18.426Z' },
        }),
      }),
    );
    await page.reload();
    await expect(page.getByText('İstanbul · 2.301 güncel etkinlik · son kontrol 15 Ara')).toBeVisible();
    await expect(page.getByText('Plan an Istanbul outing in English or Turkish.', { exact: false })).toBeVisible();
  });

  test('preserves the active chat when returning from /saved until restarted', async ({ page }) => {
    await page.route('**/api/agent', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/x-ndjson',
        body: ndjson([
          { type: 'tool', name: 'search_events' },
          { type: 'cards', tool: 'search_events', cards: [card] },
          { type: 'text', text: 'Kadıköy konser önerisi hazır.' },
          { type: 'done' },
        ]),
      }),
    );
    await page.goto('/');
    await page.getByLabel('Mesajın').fill("Kadıköy'de caz");
    await page.getByRole('button', { name: 'Gönder' }).click();
    await expect(page.getByText('Kadıköy konser önerisi hazır.')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Gece Cazı' })).toBeVisible();

    await page.goto('/saved');
    await expect(page).toHaveURL('/saved');
    await page.goto('/');
    await expect(page.getByText('Kadıköy konser önerisi hazır.')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Gece Cazı' })).toBeVisible();

    await page.getByRole('button', { name: 'Yeni sohbet' }).click();
    await expect(page.getByText('Kadıköy konser önerisi hazır.')).toHaveCount(0);
    await page.reload();
    await expect(page.getByText('Kadıköy konser önerisi hazır.')).toHaveCount(0);
  });
});
