'use client';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  ArrowUp, ArrowUpRight, BookmarkCheck, CalendarPlus, CalendarRange, CircleCheck,
  CloudSun, Drama, FileText, Heart, ListChecks, LoaderCircle, Music, RotateCcw,
  Route, Search, Ticket,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { AgentCard } from '@/components/agent-card';
import { AssistantMarkdown } from '@/components/assistant-markdown';
import { SiteHeader } from '@/components/site-header';
import { authHeaders, useAuth } from '@/components/auth';
import type { AgentEventCard } from '@/agent/cards';
import type { AgentStreamEvent } from '@/agent/turn';
import { detectMessageLanguage, type SupportedLanguage } from '@/lib/language';

type Turn = {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  cards: AgentEventCard[];
  tools: string[];
  language: SupportedLanguage;
  error?: string;
};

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

const FAVORITE_LABELS = {
  tr: { saving: 'Kaydediliyor…', saved: 'Kaydedildi', failed: 'Kaydedilemedi', idle: 'Favorilere ekle' },
  en: { saving: 'Saving…', saved: 'Saved', failed: 'Could not save', idle: 'Save favorite' },
};

const SESSION_KEY = 'event-rec.agent.session';
const MAX_MESSAGE_CHARS = 1000;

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

export default function PlanAssistant() {
  const hydrated = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
  const [turns, setTurns] = useState<Turn[]>([]);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [favorites, setFavorites] = useState<
    Record<string, 'saving' | 'saved' | 'failed'>
  >({});
  const auth = useAuth();
  const catalog = useCatalogSummary();
  const composer = useRef<HTMLTextAreaElement>(null);
  const latestUserTurn = useRef<HTMLDivElement>(null);
  const turnCount = turns.length;
  const latestUserIndex = turns.findLastIndex((turn) => turn.role === 'user');
  const controlsDisabled = !hydrated || busy;

  useEffect(() => {
    if (turnCount) latestUserTurn.current?.scrollIntoView({ block: 'start' });
  }, [turnCount]);

  function fillComposer(prompt: string) {
    setMessage(prompt.slice(0, MAX_MESSAGE_CHARS));
    composer.current?.focus({ preventScroll: true });
  }

  function update(id: string, change: (turn: Turn) => Turn) {
    setTurns((current) =>
      current.map((turn) => (turn.id === id ? change(turn) : turn)),
    );
  }

  function restart() {
    newSessionId();
    setTurns([]);
    setError('');
  }

  async function send(text = message) {
    const trimmed = text.trim();
    if (!hydrated || !trimmed || busy) return;
    const answerId = crypto.randomUUID();
    const language = detectMessageLanguage(trimmed);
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
      },
    ]);
    setMessage('');
    setError('');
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
          }));
        else if (event.type === 'error')
          update(answerId, (turn) => ({
            ...turn,
            error: 'Yanıt tamamlanamadı. Yeniden dene.',
          }));
      });
    } catch (failure) {
      setTurns((current) => current.filter((turn) => turn.id !== answerId));
      setError(
        failure instanceof Error
          ? failure.message
          : 'Asistan şu anda yanıt veremiyor.',
      );
    } finally {
      setBusy(false);
    }
  }

  async function favorite(eventId: string) {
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
  }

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
              <span aria-hidden="true">✳</span> {catalogKicker(catalog)}
            </p>
          )}
          <h1 id="agent-title">Plan asistanı</h1>
          {!turnCount && (
            <>
              <p className="agent-description">
                İstanbul’da ne yapmak istediğini Türkçe veya İngilizce yaz.
                Birlikte, doğrulanmış bilet kayıtlarından bir plan yapalım.
              </p>
              <p className="agent-description-en" lang="en">
                Plan an Istanbul outing in English or Turkish. The assistant answers in your language.
              </p>
              <ul className="agent-capabilities" aria-label="Asistan özellikleri">
                {CAPABILITIES.map(({ label, icon: Icon }) => (
                  <li key={label}><Icon size={14} aria-hidden="true" /> {label}</li>
                ))}
              </ul>
              <div className="starter-section">
                <h2>Bir örnekle başla</h2>
                <ul className="starter-prompts">
                  {STARTERS.map(({ label, prompt, icon: Icon, language }) => (
                    <li key={prompt}>
                      <button
                        type="button"
                        className="starter-prompt"
                        disabled={controlsDisabled}
                        onClick={() => fillComposer(prompt)}
                      >
                        <span className="starter-tag">
                          <Icon size={16} aria-hidden="true" /> {label}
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

              return (
                <div key={turn.id} className="agent-turn agent-turn-assistant" lang={turn.language}>
                  <div className="agent-reply">
                    <span className="agent-avatar" aria-hidden="true">✳</span>
                    <div className="agent-reply-content">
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
                                  : !turn.error && <CircleCheck size={13} aria-hidden="true" />}
                              </span>
                            );
                          })}
                        </div>
                      )}
                      {turn.text && <AssistantMarkdown text={turn.text} />}
                      {thinking && (
                        <p className="agent-pending">
                          <span className="thinking-dot" aria-hidden="true" />
                          {english ? 'Thinking…' : 'Düşünüyor…'}
                        </p>
                      )}
                      {turn.error && <p className="error-banner" role="alert">{turn.error}</p>}
                    </div>
                  </div>
                  {thinking && turn.tools.includes('search_events') && turn.cards.length === 0 && (
                    <div className="agent-cards" aria-hidden="true">
                      <div className="agent-card-skeleton"><div /><span /><span /></div>
                      <div className="agent-card-skeleton"><div /><span /><span /></div>
                    </div>
                  )}
                  {turn.cards.length > 0 && (
                    <>
                      <p className="agent-card-summary">
                        <Ticket size={16} aria-hidden="true" />
                        <strong>
                          {turn.cards.length} {english ? (turn.cards.length === 1 ? 'event' : 'events') : 'etkinlik'}
                        </strong>
                        <span aria-hidden="true">·</span>
                        {english ? 'From ticket records' : 'Bilet kayıtlarından'}
                      </p>
                      <div className="agent-cards">
                        {turn.cards.map((card) => {
                          const favoriteStatus = favorites[card.id] ?? 'idle';
                          return (
                            <AgentCard
                              key={card.id}
                              card={card}
                              language={turn.language}
                              onAsk={fillComposer}
                              askDisabled={controlsDisabled}
                              actions={
                                auth.status === 'signed_in' && (
                                  <button
                                    className={'quiet-button favorite-button' + (favoriteStatus === 'saved' ? ' is-saved' : '')}
                                    type="button"
                                    disabled={favoriteStatus === 'saving' || favoriteStatus === 'saved'}
                                    onClick={() => void favorite(card.id)}
                                  >
                                    <Heart size={15} aria-hidden="true" />
                                    {FAVORITE_LABELS[turn.language][favoriteStatus]}
                                  </button>
                                )
                              }
                            />
                          );
                        })}
                      </div>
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
          <div className="error-banner" role="alert">
            {error}
          </div>
        )}
        <form
          className="agent-form"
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
              <p id="composer-hint">Enter ile gönder · Shift+Enter yeni satır · Google Gemini</p>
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
              <Button
                type="submit"
                size="icon"
                disabled={controlsDisabled}
                aria-label="Gönder"
                title="Gönder"
              >
                {busy ? <LoaderCircle className="spin" aria-hidden="true" /> : <ArrowUp aria-hidden="true" />}
              </Button>
            </div>
          </div>
        </form>
      </main>
    </div>
  );
}
