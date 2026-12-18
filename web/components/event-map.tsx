'use client';
import { memo, useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import { ArrowDown, ArrowUpRight, ChevronDown, Map as MapIcon } from 'lucide-react';
import type { AgentEventCard } from '@/agent/cards';
import type { SupportedLanguage } from '@/lib/language';
import { groupMapCards } from '@/lib/event-map';
import { formatDate, formatPrice, mapsUrl } from './agent-card';

type Groups = ReturnType<typeof groupMapCards>;

function Coastline({ english }: { english: boolean }) {
  return (
    <svg viewBox="0 0 720 378" aria-hidden="true">
      <g fill="#f7efd9" stroke="#83aaa0" strokeWidth="2" strokeLinejoin="round">
        <path d="M-5 -5H465L456 18 466 37 461 53 444 66 450 81 435 98 442 122 433 137 447 165 439 179 420 198 405 211 379 217 356 209 342 184 346 208 359 219 397 228 409 240 399 254 373 268 337 258 313 264 286 285 260 296 237 290 228 270 192 260 180 247 185 216 176 190 165 196 169 226 160 255 130 246 119 253 90 247 76 227 61 220 62 191 51 211 31 219 -5 193Z" />
        <path d="M486 -5L478 22 489 42 477 66 463 74 471 89 455 105 465 125 458 141 473 162 468 180 450 205 461 222 454 243 466 251 459 271 486 286 500 283 519 301 543 309 565 307 590 329 610 323 633 339 653 335 670 365 661 383H725V-5Z" />
        <path d="M453 310l12 5 -6 10 -10 -5Z M475 329l15 -7 11 12 -4 16 -16 -5Z M507 354l9 -7 10 14 -14 7Z M426 301l8 -3 3 9 -10 1Z" />
      </g>
      <g fill="none" strokeLinecap="round">
        <path stroke="#dbd5b9" strokeWidth="3" d="M0 170Q91 107 183 165T337 151L377 134 423 142 M0 104Q100 22 258 85T426 103 M82 225Q107 189 148 199M199 222Q263 265 322 224L342 213 M259 0Q205 95 248 183T284 273 M465 138Q573 117 611 199T728 295 M464 213Q541 180 603 235T717 315 M550 0Q496 111 559 178T704 205" />
        <path stroke="#977e60" strokeWidth="4" d="M420 119l57 -8 M429 165l54 -10 M372 214l-1 15" />
        <path stroke="#fffefa" strokeWidth="1.5" d="M420 119l57 -8 M429 165l54 -10 M372 214l-1 15" />
        <path stroke="#91bcb8" strokeWidth="2" d="M33 285q10 -8 20 0t20 0 20 0 M47 298q10 -8 20 0t20 0 M331 332q10 -8 20 0t20 0 20 0 M344 345q10 -8 20 0t20 0" />
      </g>
      <g fill="#385b50" fontSize="21" fontWeight="650" textAnchor="middle">
        <text x="115" y="30">{english ? 'European side' : 'Avrupa Yakası'}</text>
        <text x="606" y="40">{english ? 'Asian side' : 'Anadolu Yakası'}</text>
        <text x="209" y="341" fontFamily="Georgia, serif" fontStyle="italic" fontWeight="400" fontSize="26">{english ? 'Sea of Marmara' : 'Marmara Denizi'}</text>
        <text transform="translate(447 288) rotate(-70)" fontFamily="Georgia, serif" fontStyle="italic" fontWeight="400">{english ? 'Bosphorus' : 'Boğaz'}</text>
      </g>
    </svg>
  );
}

const DistrictPanel = memo(function DistrictPanel({
  groups, totalCards, language, selectedId, hoveredId, select,
}: {
  groups: Groups;
  totalCards: number;
  language: SupportedLanguage;
  selectedId?: string;
  hoveredId?: string;
  select: (id: string, scroll: boolean) => void;
}) {
  const english = language === 'en';
  const selected = groups.find((group) => group.cards.some((card) => card.id === selectedId)) ?? groups[0];
  if (!selected) return null;
  const mappedCount = groups.reduce((sum, group) => sum + group.cards.length, 0);
  const missing = totalCards - mappedCount;

  return (
    <details className="event-map" open>
      <summary>
        <MapIcon size={17} aria-hidden="true" />
        <span className="turn-title">{english ? 'Istanbul by district' : 'İlçelere göre İstanbul'}</span>
        <span className="map-counts">
          <span>
            {groups.length} {english ? (groups.length === 1 ? 'district' : 'districts') : 'ilçe'}
            {' · '}{mappedCount} {english ? (mappedCount === 1 ? 'event' : 'events') : 'etkinlik'}
          </span>
          {missing > 0 && (
            <small>{english ? `${missing} without a confirmed district` : `${missing} kayıtta ilçe doğrulanamadı`}</small>
          )}
        </span>
        <ChevronDown size={16} aria-hidden="true" />
      </summary>
      <div className="map-layout">
        <div className="map-canvas">
          <Coastline english={english} />
          {groups.map((group, index) => (
            <button
              type="button"
              className="map-pin"
              key={group.name}
              style={{ left: group.x / 720 * 100 + '%', top: group.y / 378 * 100 + '%' }}
              aria-label={group.name + ' · ' + group.cards.length + (english ? (group.cards.length === 1 ? ' event' : ' events') : ' etkinlik')}
              aria-pressed={selected === group}
              data-hovered={group.cards.some((card) => card.id === hoveredId) || undefined}
              title={group.name}
              onFocus={() => select(group.cards[0].id, false)}
              onClick={() => select(group.cards[0].id, true)}
            >
              {index + 1}
            </button>
          ))}
        </div>
        <div className="map-info">
          <h3><span>{groups.indexOf(selected) + 1}</span>{selected.name}</h3>
          <ul key={selected.name}>
            {selected.cards.map((card) => (
              <li key={card.id}>
                <button type="button" onClick={() => select(card.id, true)}>
                  {card.title} <ArrowDown size={15} aria-hidden="true" />
                </button>
                <p>{card.venue}</p>
                <time dateTime={card.startsAt}>
                  {formatDate(card.startsAt, language, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                </time> · {formatPrice(card, language)}
                <a href={mapsUrl(card)} target="_blank" rel="noopener noreferrer">
                  {english ? 'Google Maps' : 'Google Haritalar'} <ArrowUpRight size={14} aria-hidden="true" />
                </a>
              </li>
            ))}
          </ul>
          <p className="map-note">
            {english ? 'Pins show districts. Open Google Maps for the venue.'
              : 'İşaretler ilçeleri gösterir. Mekân için Google Haritalar’ı aç.'}
          </p>
        </div>
      </div>
    </details>
  );
});

// Scope links to this turn. The same session may occur in later replies.
export function EventMap({ cards, language, header, children }: {
  cards: AgentEventCard[];
  language: SupportedLanguage;
  header: ReactNode;
  children: (selectedId?: string) => ReactNode;
}) {
  const groups = useMemo(() => groupMapCards(cards), [cards]);
  const grid = useRef<HTMLDivElement>(null);
  const [selectedId, setSelectedId] = useState<string>();
  const [hoveredId, setHoveredId] = useState<string>();
  const select = useCallback((id: string, scroll: boolean) => {
    setSelectedId(id);
    if (!scroll || !grid.current) return;
    const article = Array.from(grid.current.children).find((item) => item.getAttribute('data-event-id') === id);
    article?.scrollIntoView({ block: 'nearest' });
  }, []);

  function highlight(target: EventTarget) {
    if (target instanceof Element) setHoveredId(target.closest<HTMLElement>('.agent-card')?.dataset.eventId);
  }

  return (
    <>
      <DistrictPanel groups={groups} totalCards={cards.length} language={language} selectedId={selectedId} hoveredId={hoveredId} select={select} />
      <section className="event-picks">
        {header}
        <div
          className="agent-cards"
          ref={grid}
          onPointerOver={(event) => highlight(event.target)}
          onPointerLeave={() => setHoveredId(undefined)}
          onFocus={(event) => highlight(event.target)}
          onBlur={() => setHoveredId(undefined)}
        >
          {children(selectedId)}
        </div>
      </section>
    </>
  );
}
