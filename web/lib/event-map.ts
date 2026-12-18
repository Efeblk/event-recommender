import { addressDistrict, isIstanbulDistrict, normalize, type ISTANBUL_DISTRICTS } from '../../contracts/district.ts';
import type { AgentEventCard } from '../agent/cards.ts';

type District = typeof ISTANBUL_DISTRICTS[number];

// Label and pin centre in the 720 × 378 schematic. The centre is enlarged so
// adjacent districts have separate touch targets, even on a narrow screen.
const pins: Record<District, [string, number, number]> = {
  adalar: ['Adalar', 489, 337],
  arnavutkoy: ['Arnavutköy', 190, 57],
  atasehir: ['Ataşehir', 547, 224],
  avcilar: ['Avcılar', 148, 225],
  bagcilar: ['Bağcılar', 202, 163],
  bahcelievler: ['Bahçelievler', 202, 217],
  bakirkoy: ['Bakırköy', 256, 270],
  basaksehir: ['Başakşehir', 169, 111],
  bayrampasa: ['Bayrampaşa', 310, 163],
  besiktas: ['Beşiktaş', 418, 151],
  beykoz: ['Beykoz', 516, 94],
  beylikduzu: ['Beylikdüzü', 94, 218],
  beyoglu: ['Beyoğlu', 375, 193],
  buyukcekmece: ['Büyükçekmece', 39, 182],
  catalca: ['Çatalca', 91, 93],
  cekmekoy: ['Çekmeköy', 599, 109],
  esenler: ['Esenler', 256, 163],
  esenyurt: ['Esenyurt', 94, 164],
  eyupsultan: ['Eyüpsultan', 310, 55],
  fatih: ['Fatih', 371, 249],
  gaziosmanpasa: ['Gaziosmanpaşa', 284, 109],
  gungoren: ['Güngören', 256, 217],
  kadikoy: ['Kadıköy', 486, 261],
  kagithane: ['Kağıthane', 338, 109],
  kartal: ['Kartal', 602, 300],
  kucukcekmece: ['Küçükçekmece', 148, 165],
  maltepe: ['Maltepe', 548, 278],
  pendik: ['Pendik', 656, 303],
  sancaktepe: ['Sancaktepe', 601, 181],
  sariyer: ['Sarıyer', 414, 53],
  silivri: ['Silivri', 35, 119],
  sultanbeyli: ['Sultanbeyli', 631, 237],
  sultangazi: ['Sultangazi', 230, 109],
  sile: ['Şile', 684, 77],
  sisli: ['Şişli', 392, 104],
  tuzla: ['Tuzla', 692, 348],
  umraniye: ['Ümraniye', 547, 164],
  uskudar: ['Üsküdar', 493, 199],
  zeytinburnu: ['Zeytinburnu', 310, 235],
};

export function mapDistrict(card: Pick<AgentEventCard, 'district' | 'address'>) {
  const district = normalize(card.district.trim()).replace(/\s*\/\s*(istanbul|anadolu|avrupa)$/, '');
  // Some providers use "Şişli-İstanbul", "Kadıköy İSTANBUL" or put
  // the district before the named mahalle and a 34xxx Istanbul postcode.
  const location = normalize(card.address.trim())
    .replace(/\s*\(merkez\)$/, '')
    .replace(/(?:[-/,]\s*|\s+)istanbul\s*,?$/, '/istanbul');
  const first = location.match(/^([a-z]+),\s*[^,]+ mahallesi,.*\b34\d{3}\/istanbul$/)?.[1];
  const address = addressDistrict(location) ?? (first && isIstanbulDistrict(first) ? first : null);
  if (!isIstanbulDistrict(district)) return address as District | null;
  if (address && address !== district) return null;
  return district as District;
}

export function groupMapCards(cards: AgentEventCard[]) {
  const groups = new Map<District, { name: string; x: number; y: number; cards: AgentEventCard[] }>();
  for (const card of cards) {
    const district = mapDistrict(card);
    if (!district) continue;
    const [name, x, y] = pins[district];
    const group = groups.get(district) ?? { name, x, y, cards: [] };
    group.cards.push(card);
    groups.set(district, group);
  }
  return [...groups.values()];
}
