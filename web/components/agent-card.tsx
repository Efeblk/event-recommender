'use client';
import { useState, type ReactNode } from 'react';
import Image from 'next/image';
import {
  ArrowUpRight, CalendarDays, CalendarPlus, CircleCheck, Drama, MapPin,
  Mic, Music, Palette, Ticket,
} from 'lucide-react';
import type { AgentEventCard } from '@/agent/cards';
import type { SupportedLanguage } from '@/lib/language';

const SOURCE_NAMES = {
  bubilet: 'Bubilet',
  biletix: 'Biletix',
  biletinial: 'Biletinial',
};

function CategoryIcon({ category }: { category: string }) {
  const style = { size: 36, strokeWidth: 1.25 };
  switch (category) {
    case 'Konser':
    case 'Festival':
      return <Music {...style} />;
    case 'Tiyatro':
    case 'Gösteri':
      return <Drama {...style} />;
    case 'Stand-up':
    case 'Söyleşi':
      return <Mic {...style} />;
    case 'Sergi':
    case 'Workshop':
    case 'Müze':
      return <Palette {...style} />;
    default:
      return <Ticket {...style} />;
  }
}

const localeFor = (language: SupportedLanguage) => language === 'en' ? 'en-GB' : 'tr-TR';

function formatDate(iso: string, language: SupportedLanguage, options: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat(localeFor(language), {
    timeZone: 'Europe/Istanbul',
    ...options,
  }).format(new Date(iso));
}

function formatPrice(
  { price, currency, priceKind }: Pick<AgentEventCard, 'price' | 'currency' | 'priceKind'>,
  language: SupportedLanguage,
) {
  if (price === null) return language === 'en' ? 'Price unavailable' : 'Fiyat bilgisi yok';
  if (price === 0 && priceKind !== 'starting_at') return language === 'en' ? 'Free' : 'Ücretsiz';
  const money = new Intl.NumberFormat(localeFor(language), {
    style: 'currency',
    currency: currency || 'TRY',
    maximumFractionDigits: 2,
  }).format(price);
  if (priceKind !== 'starting_at') return money;
  return language === 'en' ? 'From ' + money : 'Başlangıç: ' + money;
}

function EventPosterImage({ src }: { src: string }) {
  const [imageError, setImageError] = useState(false);

  if (imageError) return null;
  return (
    <Image
      src={src}
      alt=""
      fill
      unoptimized
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setImageError(true)}
    />
  );
}

/** Renders one session from an agent tool result. */
export function AgentCard({
  card,
  actions,
  language = 'tr',
  onAsk,
  askDisabled = false,
}: {
  card: AgentEventCard;
  actions?: ReactNode;
  language?: SupportedLanguage;
  onAsk?: (prompt: string) => void;
  askDisabled?: boolean;
}) {
  const english = language === 'en';
  const date = formatDate(card.startsAt, language, { day: 'numeric', month: 'short' });
  const time = formatDate(card.startsAt, language, { hour: '2-digit', minute: '2-digit' });
  const fullDate = formatDate(card.startsAt, language, {
    weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
  });
  const checked = Number.isFinite(Date.parse(card.checkedAt))
    ? formatDate(card.checkedAt, language, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
    : null;
  const isFree = card.price === 0 && card.priceKind !== 'starting_at';
  const priceClass = card.price === null ? ' is-unknown' : isFree ? ' is-free' : '';
  const offers = card.offers.length ? card.offers : [
    { source: card.source, url: card.url, price: card.price, currency: card.currency },
  ];

  return (
    <article className="agent-card" data-event-id={card.id} lang={language}>
      <div className="agent-card-poster">
        <div className="agent-card-fallback" aria-hidden="true">
          <CategoryIcon category={card.category} />
          <span>{card.district}</span>
        </div>
        {card.imageUrl && <EventPosterImage key={card.imageUrl} src={card.imageUrl} />}
        <div className="agent-card-overlays">
          <span className="agent-card-category">{card.category}</span>
          <div className="agent-card-badges">
            <time className="agent-card-date-pill" dateTime={card.startsAt}>{date} · {time}</time>
            {card.availability === 'sold_out' && (
              <span className="agent-card-warning">{english ? 'Sold out' : 'Tükendi'}</span>
            )}
          </div>
        </div>
      </div>
      <div className="agent-card-body">
        <p className="agent-card-meta">
          <CalendarDays size={15} aria-hidden="true" />
          <time dateTime={card.startsAt}>{fullDate}</time>
        </p>
        <h3>{card.title}</h3>
        <p className="agent-card-venue">
          <MapPin size={15} aria-hidden="true" />
          <span>{card.venue}{card.district ? ' · ' + card.district : ''}</span>
        </p>
        <div className="agent-card-facts">
          <p className={'agent-card-price' + priceClass}>{formatPrice(card, language)}</p>
          {checked && (
            <p className="agent-card-checked">
              <CircleCheck size={14} aria-hidden="true" />
              <span>{english ? 'Checked ' : 'Kontrol edildi: '}{checked}</span>
            </p>
          )}
        </div>
      </div>
      <div className="agent-card-footer">
        <ul className="agent-card-offers" aria-label={english ? 'Tickets for ' + card.title : card.title + ' bilet bağlantıları'}>
          {offers.map((offer) => (
            <li key={offer.url}>
              <a className="ticket-link" data-source={offer.source} href={offer.url} target="_blank" rel="noopener noreferrer">
                <span className="source-dot" aria-hidden="true" />
                <span>
                  {offer.source ? SOURCE_NAMES[offer.source] : english ? 'Ticket site' : 'Bilet sitesi'}
                  {offer.price !== null && offers.length > 1
                    ? ' · ' + formatPrice({ ...offer, priceKind: null }, language)
                    : ''}
                </span>
                <ArrowUpRight size={14} aria-hidden="true" />
              </a>
            </li>
          ))}
        </ul>
        {(onAsk || actions) && (
          <div className="agent-card-actions">
            {onAsk && (
              <button
                className="quiet-button"
                type="button"
                disabled={askDisabled}
                onClick={() => onAsk(english
                  ? 'Show details for "' + card.title + '" and add it to my evening plan'
                  : '"' + card.title + '" etkinliğinin ayrıntılarını göster ve akşam planına ekle')}
              >
                <CalendarPlus size={15} aria-hidden="true" />
                {english ? 'Add to plan' : 'Plana ekle'}
              </button>
            )}
            {actions}
          </div>
        )}
      </div>
    </article>
  );
}
