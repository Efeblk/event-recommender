import { test as base, expect } from '@playwright/test';

// Specific test routes take priority. Keep every page, including /saved → /, offline.
export const test = base.extend({
  page: async ({ page, baseURL }, runTest) => {
    await page.route('**/*', (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== new URL(baseURL!).origin) return route.abort();
      if (url.pathname === '/api/weather') return route.fulfill({ json: { forecast: null } });
      if (url.pathname === '/api/agent') return route.abort();
      return route.continue();
    });
    await runTest(page);
  },
});
export { expect };
