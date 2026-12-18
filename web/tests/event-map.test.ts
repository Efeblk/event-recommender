import assert from 'node:assert/strict';
import test from 'node:test';
import { ISTANBUL_DISTRICTS, normalize } from '../../contracts/district.ts';
import { eventCard } from '../agent/cards.ts';
import { groupMapCards, mapDistrict } from '../lib/event-map.ts';

const card = eventCard({
  id: 'a', title: 'Jazz', description: '', category: 'Konser',
  district: 'KADIKÖY', address: 'Moda, Kadikoy / Istanbul', city: 'İstanbul', venue: 'Sahne',
  startsAt: '2026-10-03T17:00:00Z', checkedAt: '2026-10-02T11:05:00Z',
  price: 450, currency: 'TRY', availability: 'available', imageUrl: '', url: 'https://example.org/a',
});

await test('the schematic has one distinct, named pin for each Istanbul district', () => {
  const groups = groupMapCards(ISTANBUL_DISTRICTS.map((district) => ({ ...card, id: district, district, address: '' })));
  assert.deepEqual(groups.map(({ name }) => normalize(name)), ISTANBUL_DISTRICTS);
  for (const { x, y } of groups) {
    assert.ok(x >= 26 && x <= 694 && y >= 26 && y <= 352);
    assert.equal(groups.filter((pin) => Math.hypot(pin.x - x, pin.y - y) < 51).length, 1);
  }
});

await test('resolve district evidence only, with no weather or venue fallback', () => {
  assert.equal(mapDistrict(card), 'kadikoy');
  assert.equal(mapDistrict({ district: ' SISLI ', address: '' }), 'sisli');
  assert.equal(mapDistrict({ district: 'İstanbul Avrupa', address: '34427 Beyoğlu/İstanbul' }), 'beyoglu');
  assert.equal(mapDistrict({ district: '', address: 'Osmanağa Mah. No:61/4 Kadıköy İSTANBUL' }), 'kadikoy');
  assert.equal(mapDistrict({ district: '', address: 'No:18 Maltepe - İstanbul' }), 'maltepe');
  assert.equal(mapDistrict({ district: '', address: 'No:18 Maltepe / İstanbul' }), 'maltepe');
  assert.equal(mapDistrict({ district: '', address: 'No:18 Maltepe, İstanbul' }), 'maltepe');
  assert.equal(mapDistrict({ district: 'SANCAKTEPE/ANADOLU', address: '' }), 'sancaktepe');
  assert.equal(mapDistrict({ district: '', address: 'Başakşehir, Ziya Gökalp Mahallesi, No:7, 34306 İstanbul' }), 'basaksehir');
  assert.equal(mapDistrict({ district: 'Ataşehir', address: 'Kadıköy, İstanbul' }), null);
  assert.equal(mapDistrict({ district: 'İstanbul', address: 'Fatih Caddesi No: 5' }), null);
  assert.equal(mapDistrict({ district: '', address: 'Şişli/İstanbul, Fatih/İstanbul' }), null);
  assert.equal(mapDistrict({ district: 'Maltepe/Kartal', address: '' }), null);
  assert.equal(mapDistrict({ district: 'constructor', address: '' }), null);
});

await test('group the original cards in tool order and omit unsupported locations', () => {
  const other = { ...card, id: 'b', district: 'BEŞİKTAŞ', address: '' };
  const same = { ...card, id: 'c', district: '' };
  const unknown = { ...card, id: 'd', district: '', address: '', venue: 'Kadıköy Sahne' };
  const groups = groupMapCards([card, other, same, unknown]);
  assert.deepEqual(groups.map((group) => group.cards), [[card, same], [other]]);
  assert.deepEqual(groupMapCards([unknown]), []);
});
