'use client';
import { memo, useCallback, useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react';
import {
  ArrowUp, ArrowUpRight, BookmarkCheck, CalendarPlus, CalendarRange, CircleCheck,
  Check, CloudSun, Copy, Drama, FileText, Heart, ListChecks, LoaderCircle, Music, RotateCcw,
  Route, Search, Square, Ticket, Timer,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { AgentCard } from '@/components/agent-card';
import { EventMap } from '@/components/event-map';
import { AssistantMarkdown } from '@/components/assistant-markdown';
import { SiteHeader } from '@/components/site-header';
import { Forecast, IstanbulWeather } from '@/components/forecast';
import type { DayForecast } from '@/lib/weather';
import { authHeaders, useAuth } from '@/components/auth';
import type { AgentEventCard } from '@/agent/cards';
import type { AgentStreamEvent } from '@/agent/turn';
import { detectMessageLanguage, type SupportedLanguage } from '@/lib/language';

type Turn = {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  cards: AgentEventCard[];
  featuredId?: string;
  plannedIds?: Set<string>;
  tools: string[];
  forecasts?: DayForecast[];
  language: SupportedLanguage;
  error?: string;
  /** The user stopped the answer before it finished. */
  stopped?: boolean;
  startedAt?: number;
  elapsedMs?: number;
};

type CardSort = 'suggested' | 'date' | 'price';
type FavoriteStatus = 'idle' | 'saving' | 'saved' | 'failed';

function CopyReply({ text, english }: { text: string; english: boolean }) {
  const [status, setStatus] = useState<'idle' | 'copied' | 'failed'>('idle');
  useEffect(() => {
    if (status === 'idle') return;
    const timer = setTimeout(() => setStatus('idle'), 2400);
    return () => clearTimeout(timer);
  }, [status]);
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setStatus('copied');
    } catch {
      setStatus('failed');
    }
  }
  const labels = english
    ? { idle: 'Copy answer', copied: 'Copied', failed: 'Could not copy' }
    : { idle: 'Yanıtı kopyala', copied: 'Kopyalandı', failed: 'Kopyalanamadı' };
  const Icon = status === 'copied' ? Check : Copy;
  return (
    <button className="copy-reply" type="button" onClick={copy} aria-live="polite">
      <Icon size={14} aria-hidden="true" /> {labels[status]}
    </button>
  );
}

const TOOL_LABELS: Record<SupportedLanguage, Record<string, string>> = {
  tr: {
    search_events: 'Etkinlikler aranıyor',
    get_event_details: 'Etkinlik ayrıntıları okunuyor',
    plan_outing: 'Plan kontrol ediliyor',
    plan_route: 'Yol süresi hesaplanıyor',
    get_weather: 'Hava durumuna bakılıyor',
    save_plan: 'Plan kaydediliyor',
    list_plans: 'Kayıtlı planlar okunuyor',
    save_favorite: 'Favorilere ekleniyor',
  },
  en: {
    search_events: 'Searching events',
    get_event_details: 'Checking event details',
    plan_outing: 'Checking outing plan',
    plan_route: 'Checking travel time',
    get_weather: 'Checking weather',
    save_plan: 'Saving plan',
    list_plans: 'Reading saved plans',
    save_favorite: 'Saving favorite',
  },
};
const TOOL_ICONS: Record<string, typeof Search> = {
  search_events: Search,
  get_event_details: FileText,
  plan_outing: CalendarRange,
  plan_route: Route,
  get_weather: CloudSun,
  save_plan: BookmarkCheck,
  list_plans: ListChecks,
  save_favorite: Heart,
};

const CAPABILITIES = [
  { label: 'Akıllı arama', icon: Search },
  { label: 'Rota & zamanlama', icon: Route },
  { label: 'Hava durumu', icon: CloudSun },
  { label: 'Takvim (.ics)', icon: CalendarPlus },
];

// Each starter states every hard condition (place, time, budget basis), so the
// assistant can search at once instead of asking a clarifying question.
const STARTERS = [
  {
    label: 'Konser · Bütçe',
    prompt: 'Bu hafta sonu akşam kişi başı 600 TL altı bir konser',
    language: 'tr',
    icon: Music,
  },
  {
    label: 'Stand-up · Kadıköy',
    prompt: "Bu hafta sonu Kadıköy'de stand-up",
    language: 'tr',
    icon: Drama,
  },
  {
    label: 'Evening plan · English',
    prompt: 'Plan my Saturday evening in Kadıköy: a stand-up show, then a concert nearby',
    language: 'en',
    icon: Route,
  },
  {
    label: 'Tiyatro · Hava durumu',
    prompt: 'Pazar akşamı Anadolu yakasında tiyatro öner, hava durumunu da kontrol et',
    language: 'tr',
    icon: CloudSun,
  },
];

type CatalogSummary = { eligible: number; lastCheckedAt: string };

/** Live catalog size and freshness from `/api/health`. Null until known. */
function useCatalogSummary() {
  const [summary, setSummary] = useState<CatalogSummary | null>(null);
  useEffect(() => {
    let active = true;
    fetch('/api/health', { cache: 'no-store' })
      .then((response) => (response.ok ? response.json() : null))
      .then((body: { catalog?: { status?: string; eligible?: number; lastCheckedAt?: string } } | null) => {
        const catalog = body?.catalog;
        if (
          active &&
          catalog?.status === 'ready' &&
          typeof catalog.eligible === 'number' &&
          catalog.eligible > 0 &&
          typeof catalog.lastCheckedAt === 'string'
        )
          setSummary({ eligible: catalog.eligible, lastCheckedAt: catalog.lastCheckedAt });
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);
  return summary;
}

function catalogKicker(summary: CatalogSummary | null) {
  if (!summary) return 'İstanbul · doğrulanmış bilet kayıtları';
  const checked = new Intl.DateTimeFormat('tr-TR', {
    timeZone: 'Europe/Istanbul',
    day: 'numeric',
    month: 'short',
  }).format(new Date(summary.lastCheckedAt));
  return `İstanbul · ${summary.eligible.toLocaleString('tr-TR')} güncel etkinlik · son kontrol ${checked}`;
}

const FOLLOW_UPS = {
  tr: ['Daha ucuz seçenekler', 'İki etkinlikli akşam planı yap', 'Hava durumunu kontrol et'],
  en: ['Cheaper options', 'Build an evening itinerary', 'Check the weather'],
};

const SORT_LABELS: Record<SupportedLanguage, Record<CardSort, string>> = {
  tr: { suggested: 'Önerilen', date: 'Tarih', price: 'Fiyat' },
  en: { suggested: 'Suggested', date: 'Date', price: 'Price' },
};

function EventHeader({ count, language, sort, onSort }: {
  count: number;
  language: SupportedLanguage;
  sort: CardSort;
  onSort: (key: CardSort) => void;
}) {
  const english = language === 'en';
  return (
    <header className="agent-card-summary">
      <h2 className="turn-title">
        <Ticket size={19} aria-hidden="true" />
        {english ? 'Event picks' : 'Etkinlik önerileri'}{' '}
        <span>{count}</span>
      </h2>
      {count > 2 && (
        <fieldset className="card-sort">
          <legend className="sr-only">{english ? 'Sort events' : 'Etkinlikleri sırala'}</legend>
          {(Object.keys(SORT_LABELS.tr) as CardSort[]).map((key) => (
            <button key={key} type="button" aria-pressed={sort === key} onClick={() => onSort(key)}>
              {SORT_LABELS[language][key]}
            </button>
          ))}
        </fieldset>
      )}
    </header>
  );
}

/** Sorts a copy of the cards. Cards without a price go last. */
function sortCards(cards: AgentEventCard[], sort: CardSort) {
  if (sort === 'suggested') return cards;
  const copy = [...cards];
  if (sort === 'date') copy.sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
  else copy.sort((a, b) => (a.price ?? Number.POSITIVE_INFINITY) - (b.price ?? Number.POSITIVE_INFINITY));
  return copy;
}

function formatSeconds(ms: number, language: SupportedLanguage) {
  const seconds = ms / 1000;
  const value = new Intl.NumberFormat(language === 'en' ? 'en-GB' : 'tr-TR', {
    maximumFractionDigits: seconds < 10 ? 1 : 0,
  }).format(seconds);
  return language === 'en' ? `${value} s` : `${value} sn`;
}

const FAVORITE_LABELS = {
  tr: { saving: 'Kaydediliyor…', saved: 'Kaydedildi', failed: 'Kaydedilemedi', idle: 'Favorilere ekle' },
  en: { saving: 'Saving…', saved: 'Saved', failed: 'Could not save', idle: 'Save favorite' },
};

const SESSION_KEY = 'event-rec.agent.session';
const THREAD_KEY = 'event-rec.agent.thread';
const MAX_STORED_TURNS = 40;
const MAX_MESSAGE_CHARS = 1000;

type StoredTurn = Omit<Turn, 'plannedIds'> & { plannedIds?: string[] };

function newSessionId() {
  const id = crypto.randomUUID().replace(/-/g, '');
  sessionStorage.setItem(SESSION_KEY, id);
  return id;
}

function currentSessionId() {
  const stored = sessionStorage.getItem(SESSION_KEY);
  return stored && /^[A-Za-z0-9_-]{8,64}$/.test(stored)
    ? stored
    : newSessionId();
}

const EMPTY_TURNS: Turn[] = [];
let threadSnapshot: Turn[] | null = null;
const threadListeners = new Set<() => void>();

function loadStoredTurns(): Turn[] {
  if (typeof sessionStorage === 'undefined') return EMPTY_TURNS;
  try {
    const sessionId = sessionStorage.getItem(SESSION_KEY);
    const raw = sessionStorage.getItem(THREAD_KEY);
    if (!sessionId || !raw) return EMPTY_TURNS;
    const parsed = JSON.parse(raw) as { sessionId?: unknown; turns?: unknown };
    if (parsed.sessionId !== sessionId || !Array.isArray(parsed.turns)) return EMPTY_TURNS;
    const valid = (parsed.turns as StoredTurn[])
      .filter(
        (turn): turn is StoredTurn =>
          Boolean(turn) &&
          typeof turn.id === 'string' &&
          (turn.role === 'user' || turn.role === 'assistant') &&
          typeof turn.text === 'string' &&
          Array.isArray(turn.cards) &&
          Array.isArray(turn.tools),
      )
      .slice(-MAX_STORED_TURNS)
      .map(({ plannedIds, ...rest }) => ({
        ...rest,
        plannedIds: Array.isArray(plannedIds) ? new Set(plannedIds) : undefined,
      }));
    return valid.length ? valid : EMPTY_TURNS;
  } catch {
    return EMPTY_TURNS;
  }
}

function getThreadSnapshot(): Turn[] {
  if (threadSnapshot === null) threadSnapshot = loadStoredTurns();
  return threadSnapshot;
}

function subscribeThread(listener: () => void) {
  threadListeners.add(listener);
  return () => {
    threadListeners.delete(listener);
  };
}

function setThreadTurns(next: Turn[] | ((current: Turn[]) => Turn[])) {
  const current = getThreadSnapshot();
  const resolved = typeof next === 'function' ? next(current) : next;
  threadSnapshot = resolved.length ? resolved : EMPTY_TURNS;
  for (const listener of threadListeners) listener();
}

function saveStoredTurns(turns: Turn[]) {
  try {
    if (!turns.length) {
      sessionStorage.removeItem(THREAD_KEY);
      return;
    }
    const payload: { sessionId: string; turns: StoredTurn[] } = {
      sessionId: currentSessionId(),
      turns: turns.slice(-MAX_STORED_TURNS).map(({ plannedIds, ...rest }) => ({
        ...rest,
        plannedIds: plannedIds ? [...plannedIds] : undefined,
      })),
    };
    sessionStorage.setItem(THREAD_KEY, JSON.stringify(payload));
  } catch {
    // Private browsing or storage quota limits keep the chat in memory only.
  }
}

function clearStoredTurns() {
  try {
    sessionStorage.removeItem(THREAD_KEY);
  } catch {
    // Ignore storage access failures.
  }
}

/** Reads newline-delimited JSON events from the agent route. */
async function readAgentStream(
  body: ReadableStream<Uint8Array>,
  onEvent: (event: AgentStreamEvent) => void,
) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let next = await reader.read();
  while (!next.done) {
    buffer += decoder.decode(next.value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    for (const line of lines)
      if (line.trim()) onEvent(JSON.parse(line) as AgentStreamEvent);
    next = await reader.read();
  }
}

function failureMessage(code: string | undefined) {
  return code === 'agent_unavailable'
    ? 'Asistan henüz yapılandırılmadı.'
    : code === 'rate_limited'
      ? 'Çok fazla istek gönderildi. Biraz sonra yeniden dene.'
      : code === 'invalid_token'
        ? 'Oturumun sona erdi. Yeniden giriş yap.'
        : code === 'catalog_unavailable'
          ? 'Etkinlik kataloğu hazır değil. Biraz sonra yeniden dene.'
          : 'Asistan şu anda yanıt veremiyor.';
}

function mergeCards(existing: AgentEventCard[], added: AgentEventCard[]) {
  const byId = new Map(existing.map((card) => [card.id, card]));
  for (const card of added) byId.set(card.id, card);
  return [...byId.values()];
}

/** One card with its favorite button. Memoized, so streaming text does not redraw every poster. */
const EventCardItem = memo(function EventCardItem({
  card,
  emphasis,
  mapSelected,
  index,
  language,
  onAsk,
  askDisabled,
  canFavorite,
  favoriteStatus,
  onFavorite,
}: {
  card: AgentEventCard;
  emphasis?: 'planned' | 'featured';
  mapSelected: boolean;
  index: number;
  language: SupportedLanguage;
  onAsk: (prompt: string) => void;
  askDisabled: boolean;
  canFavorite: boolean;
  favoriteStatus: FavoriteStatus;
  onFavorite: (eventId: string) => void;
}) {
  return (
    <AgentCard
      card={card}
      emphasis={emphasis}
      mapSelected={mapSelected}
      index={index}
      language={language}
      onAsk={onAsk}
      askDisabled={askDisabled}
      actions={
        canFavorite && (
          <button
            className={'quiet-button favorite-button' + (favoriteStatus === 'saved' ? ' is-saved' : '')}
            type="button"
            disabled={favoriteStatus === 'saving' || favoriteStatus === 'saved'}
            onClick={() => onFavorite(card.id)}
          >
            <Heart size={15} aria-hidden="true" />
            {FAVORITE_LABELS[language][favoriteStatus]}
          </button>
        )
      }
    />
  );
});

export default function PlanAssistant() {
  const hydrated = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
  const turns = useSyncExternalStore(
    subscribeThread,
    getThreadSnapshot,
    () => EMPTY_TURNS,
  );
  const setTurns = setThreadTurns;
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [lastFailed, setLastFailed] = useState('');
  const [favorites, setFavorites] = useState<
    Record<string, 'saving' | 'saved' | 'failed'>
  >({});
  const [sorts, setSorts] = useState<Record<string, CardSort>>({});
  const [now, setNow] = useState(() => Date.now());
  const abort = useRef<AbortController | null>(null);
  const auth = useAuth();
  const catalog = useCatalogSummary();
  const composer = useRef<HTMLTextAreaElement>(null);
  const latestUserTurn = useRef<HTMLDivElement>(null);
  const turnCount = turns.length;
  const latestUserIndex = turns.findLastIndex((turn) => turn.role === 'user');
  const controlsDisabled = !hydrated || busy;

  useEffect(() => {
    if (!hydrated || busy) return;
    saveStoredTurns(turns);
  }, [hydrated, turns, busy]);

  useEffect(() => {
    if (turnCount) latestUserTurn.current?.scrollIntoView({ block: 'start' });
  }, [turnCount]);

  // A one-second clock for the "thinking" timer. It runs only during a turn.
  useEffect(() => {
    if (!busy) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [busy]);

  // "/" focuses the composer from anywhere on the page.
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;
      event.preventDefault();
      composer.current?.focus();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const fillComposer = useCallback((prompt: string) => {
    setMessage(prompt.slice(0, MAX_MESSAGE_CHARS));
    composer.current?.focus({ preventScroll: true });
  }, []);

  function update(id: string, change: (turn: Turn) => Turn) {
    setTurns((current) =>
      current.map((turn) => (turn.id === id ? change(turn) : turn)),
    );
  }

  function restart() {
    clearStoredTurns();
    newSessionId();
    setTurns([]);
    setError('');
    setLastFailed('');
    setSorts({});
  }

  function stop() {
    abort.current?.abort();
  }

  async function send(text = message) {
    const trimmed = text.trim();
    if (!hydrated || !trimmed || busy) return;
    const answerId = crypto.randomUUID();
    const language = detectMessageLanguage(trimmed);
    const startedAt = Date.now();
    const controller = new AbortController();
    abort.current = controller;
    setTurns((current) => [
      ...current,
      {
        id: crypto.randomUUID(),
        role: 'user',
        text: trimmed,
        cards: [],
        tools: [],
        language,
      },
      {
        id: answerId,
        role: 'assistant',
        text: '',
        cards: [],
        tools: [],
        language,
        startedAt,
      },
    ]);
    setMessage('');
    setError('');
    setLastFailed('');
    setNow(startedAt);
    setBusy(true);
    try {
      const response = await fetch('/api/agent', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(await authHeaders()),
        },
        body: JSON.stringify({
          sessionId: currentSessionId(),
          message: trimmed,
        }),
        signal: controller.signal,
      });
      if (!response.ok || !response.body) {
        const body = (await response.json().catch(() => null)) as {
          code?: string;
        } | null;
        throw new Error(failureMessage(body?.code));
      }
      await readAgentStream(response.body, (event) => {
        if (event.type === 'text')
          update(answerId, (turn) => ({
            ...turn,
            text: turn.text ? `${turn.text}\n\n${event.text}` : event.text,
          }));
        else if (event.type === 'tool')
          update(answerId, (turn) => ({
            ...turn,
            tools: [...turn.tools.filter((name) => name !== event.name), event.name],
          }));
        else if (event.type === 'cards')
          update(answerId, (turn) => ({
            ...turn,
            cards: mergeCards(turn.cards, event.cards),
            featuredId: turn.featuredId ?? (event.tool === 'search_events' ? event.cards[0]?.id : undefined),
            plannedIds: event.tool === 'plan_outing'
              ? new Set(event.cards.map((card) => card.id))
              : turn.plannedIds,
          }));
        else if (event.type === 'done' && event.forecasts?.length)
          update(answerId, (turn) => ({ ...turn, forecasts: event.forecasts }));
        else if (event.type === 'error')
          update(answerId, (turn) => ({
            ...turn,
            error: 'Yanıt tamamlanamadı. Yeniden dene.',
          }));
      });
      update(answerId, (turn) => ({ ...turn, elapsedMs: Date.now() - startedAt }));
    } catch (failure) {
      if (controller.signal.aborted) {
        update(answerId, (turn) => ({ ...turn, stopped: true, elapsedMs: Date.now() - startedAt }));
      } else {
        setTurns((current) => current.filter((turn) => turn.id !== answerId));
        setLastFailed(trimmed);
        setError(
          failure instanceof Error && !(failure instanceof TypeError)
            ? failure.message
            : 'Asistan şu anda yanıt veremiyor.',
        );
      }
    } finally {
      if (abort.current === controller) abort.current = null;
      setBusy(false);
    }
  }

  function retry() {
    const text = lastFailed;
    setTurns((current) => {
      // Remove the failed user turn; send() adds it again.
      const last = current.at(-1);
      return last?.role === 'user' && last.text === text ? current.slice(0, -1) : current;
    });
    void send(text);
  }

  const favorite = useCallback(async (eventId: string) => {
    setFavorites((current) => ({ ...current, [eventId]: 'saving' }));
    try {
      const response = await fetch('/api/me/favorites', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(await authHeaders()),
        },
        body: JSON.stringify({ eventId }),
      });
      setFavorites((current) => ({
        ...current,
        [eventId]: response.ok ? 'saved' : 'failed',
      }));
    } catch {
      setFavorites((current) => ({ ...current, [eventId]: 'failed' }));
    }
  }, []);

  return (
    <div className="site-shell">
      <SiteHeader page="assistant" />
      <main className="agent-page">
        <section
          className={turnCount ? 'agent-intro agent-intro-compact' : 'agent-intro agent-hero'}
          aria-labelledby="agent-title"
        >
          {!turnCount && (
            <p className="agent-kicker">
              {catalog && <span className="live-dot" aria-hidden="true" />} {catalogKicker(catalog)}
            </p>
          )}
          <h1 id="agent-title">Plan <em>asistanı</em></h1>
          {!turnCount && (
            <>
              <p className="agent-description">
                İstanbul’da ne yapmak istersin? Semtini, tarihini ve bütçeni yaz.
                Birlikte bir plan yapalım.
              </p>
              <p className="agent-description-en" lang="en">
                Plan an Istanbul outing in English or Turkish.
              </p>
              <ul className="agent-capabilities" aria-label="Asistan özellikleri">
                {CAPABILITIES.map(({ label, icon: Icon }) => (
                  <li key={label}><Icon size={14} aria-hidden="true" /> {label}</li>
                ))}
              </ul>
              <div className="hero-landscape">
                <IstanbulWeather />
              </div>
              <div className="starter-section">
                <h2>Bir örnekle başla</h2>
                <ul className="starter-prompts">
                  {STARTERS.map(({ label, prompt, icon: Icon, language }, index) => (
                    <li key={prompt} style={{ '--card-index': index } as CSSProperties}>
                      <button
                        type="button"
                        className="starter-prompt"
                        data-selected={message === prompt || undefined}
                        disabled={controlsDisabled}
                        onClick={() => fillComposer(prompt)}
                      >
                        <span className="starter-tag">
                          <span className="starter-icon"><Icon size={16} aria-hidden="true" /></span> {label}
                          <ArrowUpRight className="starter-arrow" size={16} aria-hidden="true" />
                        </span>
                        <span className="starter-text" lang={language}>{prompt}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            </>
          )}
        </section>
        {turnCount > 0 && (
          <section className="agent-thread" aria-live="polite" aria-label="Sohbet">
            {turns.map((turn, index) => {
              if (turn.role === 'user') {
                return (
                  <div
                    key={turn.id}
                    ref={index === latestUserIndex ? latestUserTurn : null}
                    className="agent-turn agent-turn-user"
                    lang={turn.language}
                  >
                    <p className="agent-text">{turn.text}</p>
                  </div>
                );
              }

              const latest = index === turnCount - 1;
              const active = latest && busy && !turn.error;
              const thinking = active && !turn.text;
              const english = turn.language === 'en';
              const sort = sorts[turn.id] ?? 'suggested';
              const cards = sortCards(turn.cards, sort);
              const elapsed = turn.elapsedMs ?? (active && turn.startedAt ? Math.max(0, now - turn.startedAt) : null);

              return (
                <div key={turn.id} className="agent-turn agent-turn-assistant" lang={turn.language}>
                  <div className="agent-reply">
                    <div className="reply-heading">
                      <span className={active ? 'agent-avatar is-active' : 'agent-avatar'} aria-hidden="true">✳</span>
                      <h2 className="turn-title">{english ? 'Assistant' : 'Asistan'}</h2>
                      {turn.elapsedMs !== undefined && (
                        <span className="agent-duration" title={english ? 'Answer time' : 'Yanıt süresi'}>
                          <Timer size={13} aria-hidden="true" />
                          {formatSeconds(turn.elapsedMs, turn.language)}
                        </span>
                      )}
                      {turn.tools.length > 0 && (
                        <div className="agent-tools">
                          {turn.tools.map((tool, toolIndex) => {
                            const Icon = TOOL_ICONS[tool] ?? FileText;
                            const running = active && toolIndex === turn.tools.length - 1;
                            return (
                              <span key={tool} className={running ? 'tool-pill is-running' : 'tool-pill'}>
                                <Icon size={14} aria-hidden="true" />
                                {TOOL_LABELS[turn.language][tool] ?? tool}
                                {running
                                  ? <LoaderCircle className="spin" size={13} aria-hidden="true" />
                                  : !turn.error && !turn.stopped && <CircleCheck size={13} aria-hidden="true" />}
                              </span>
                            );
                          })}
                        </div>
                      )}
                    </div>
                    <div className="agent-reply-content">
                      {turn.forecasts?.map((day) => (
                        <Forecast key={day.date + day.district} day={day} language={turn.language} />
                      ))}
                      {turn.text && <AssistantMarkdown text={turn.text} />}
                      {turn.text && !active && !turn.error && !turn.stopped && (
                        <div className="reply-footer">
                          <CopyReply text={turn.text} english={english} />
                        </div>
                      )}
                      {!active && !turn.text && !turn.cards.length && !turn.forecasts?.length && !turn.error && !turn.stopped && (
                        <p className="agent-stopped">{english ? 'No answer received. Try rephrasing your request.' : 'Yanıt gelmedi. İsteğini farklı şekilde yazmayı dene.'}</p>
                      )}
                      {thinking && (
                        <p className="agent-pending">
                          <span className="thinking-dot" aria-hidden="true" />
                          {english ? 'Thinking…' : 'Düşünüyor…'}
                          {elapsed !== null && elapsed >= 2000 && (
                            <span className="agent-pending-time">{formatSeconds(Math.floor(elapsed / 1000) * 1000, turn.language)}</span>
                          )}
                        </p>
                      )}
                      {turn.stopped && (
                        <p className="agent-stopped">{english ? 'You stopped this answer.' : 'Yanıtı durdurdun.'}</p>
                      )}
                      {turn.error && <p className="error-banner" role="alert">{turn.error}</p>}
                    </div>
                  </div>
                  {thinking && turn.tools.includes('search_events') && turn.cards.length === 0 && (
                    <div className="agent-cards" aria-hidden="true">
                      <div className="agent-card-skeleton"><div /><span /><span /></div>
                      <div className="agent-card-skeleton"><div /><span /><span /></div>
                      <div className="agent-card-skeleton"><div /><span /><span /></div>
                    </div>
                  )}
                  {turn.cards.length > 0 && (
                    <>
                      <EventMap
                        cards={turn.cards}
                        language={turn.language}
                        header={
                          <EventHeader
                            count={turn.cards.length}
                            language={turn.language}
                            sort={sort}
                            onSort={(key) => setSorts((current) => ({ ...current, [turn.id]: key }))}
                          />
                        }
                      >
                        {(selectedId) => cards.map((card, cardIndex) => (
                          <EventCardItem
                            key={card.id}
                            card={card}
                            mapSelected={selectedId === card.id}
                            emphasis={turn.plannedIds?.has(card.id) ? 'planned'
                              : turn.featuredId === card.id ? 'featured' : undefined}
                            index={cardIndex}
                            language={turn.language}
                            onAsk={fillComposer}
                            askDisabled={controlsDisabled}
                            canFavorite={auth.status === 'signed_in'}
                            favoriteStatus={favorites[card.id] ?? 'idle'}
                            onFavorite={favorite}
                          />
                        ))}
                      </EventMap>
                      {latest && !busy && !turn.error && (
                        <ul className="follow-up-prompts" aria-label={english ? 'Follow-up prompts' : 'Devam önerileri'}>
                          {FOLLOW_UPS[turn.language].map((prompt) => (
                            <li key={prompt}>
                              <button className="quiet-button" type="button" onClick={() => fillComposer(prompt)}>
                                {prompt} <ArrowUpRight size={14} aria-hidden="true" />
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </>
                  )}
                </div>
              );
            })}
          </section>
        )}
        {error && (
          <div className="error-row">
            <p className="error-banner" role="alert">
              {error}
            </p>
            {lastFailed && !busy && (
              <button className="quiet-button" type="button" onClick={retry}>
                <RotateCcw size={14} aria-hidden="true" /> Yeniden dene
              </button>
            )}
          </div>
        )}
        <form
          className={busy ? 'agent-form is-busy' : 'agent-form'}
          aria-busy={busy}
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
        >
          <label className="sr-only" htmlFor="agent-message">
            Mesajın
          </label>
          <Textarea
            ref={composer}
            id="agent-message"
            value={message}
            maxLength={MAX_MESSAGE_CHARS}
            disabled={controlsDisabled}
            placeholder="İstanbul’da ne yapmak istersin?"
            aria-describedby="composer-hint"
            onChange={(e) => setMessage(e.target.value)}
            onKeyDown={(e) => {
              if (
                e.key === 'Enter' &&
                !e.shiftKey &&
                !e.nativeEvent.isComposing
              ) {
                e.preventDefault();
                void send();
              }
            }}
          />
          <div className="chat-actions">
            <div className="composer-hints">
              <p id="composer-hint">
                <kbd>Enter</kbd> gönder · <kbd>Shift</kbd>+<kbd>Enter</kbd> yeni satır · <kbd>/</kbd> yaz
                <span className="composer-model"> · Google Gemini + ADK</span>
              </p>
              {message.length >= 700 && (
                <span className="composer-count">{message.length} / {MAX_MESSAGE_CHARS} karakter</span>
              )}
            </div>
            <div className="chat-action-buttons">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={restart}
                disabled={controlsDisabled}
                aria-label="Yeni sohbet"
                title="Yeni sohbet"
              >
                <RotateCcw aria-hidden="true" />
              </Button>
              {busy ? (
                <Button
                  type="button"
                  size="icon"
                  className="stop-button"
                  onClick={stop}
                  aria-label="Durdur"
                  title="Durdur"
                >
                  <Square aria-hidden="true" />
                </Button>
              ) : (
                <Button
                  type="submit"
                  size="icon"
                  disabled={controlsDisabled}
                  aria-label="Gönder"
                  title="Gönder"
                >
                  <ArrowUp aria-hidden="true" />
                </Button>
              )}
            </div>
          </div>
        </form>
      </main>
    </div>
  );
}
