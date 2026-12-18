import assert from 'node:assert/strict';
import test from 'node:test';
import { forecastCondition } from '../components/forecast-condition.ts';
import { weatherKind } from '../lib/weather.ts';

await test('forecast scenes use the most severe reported weather in either hourly order', () => {
  const conditions: string[] = [];
  for (const code of [0, 3, 45, 61, 71, 95]) {
    const kind = weatherKind(code);
    conditions.push(kind);
    assert.equal(forecastCondition({ conditions })?.kind, kind);
    assert.equal(forecastCondition({ conditions: [...conditions].reverse() })?.kind, kind);
  }
});

await test('missing and unrecognized weather do not imply a clear sky', () => {
  assert.equal(forecastCondition({ conditions: [] }), undefined);
  assert.equal(forecastCondition({ conditions: ['unknown'] }), undefined);
});
