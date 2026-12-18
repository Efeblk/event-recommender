'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ArrowLeft, Bookmark, CalendarDays, CalendarPlus, ExternalLink, Heart, MapPin, Route, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { SiteHeader } from '@/components/site-header';
import { authHeaders, useAuth } from '@/components/auth';
import { icsFileName, planToIcs } from '@/lib/ics';
import type { SavedFavorite, SavedPlan } from '@/lib/user-store';

const formatDate = (iso: string) =>
  new Intl.DateTimeFormat('tr-TR', {
    timeZone: 'Europe/Istanbul',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(iso));

function downloadIcs(plan: SavedPlan) {
  const url = URL.createObjectURL(new Blob([planToIcs(plan)], { type: 'text/calendar;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = icsFileName(plan);
  link.click();
  URL.revokeObjectURL(url);
}

async function api<T>(path: string, method: 'GET' | 'DELETE' = 'GET'): Promise<T> {
  const response = await fetch(path, { method, headers: await authHeaders() });
  if (!response.ok) throw new Error(String(response.status));
  return (await response.json()) as T;
}

async function loadSaved() {
  const [planBody, favoriteBody] = await Promise.all([
    api<{ plans: SavedPlan[] }>('/api/me/plans'),
    api<{ favorites: SavedFavorite[] }>('/api/me/favorites'),
  ]);
  return { plans: planBody.plans, favorites: favoriteBody.favorites };
}

function SavedEmptyState({ children }: { children: string }) {
  return (
    <div className="saved-empty">
      <Bookmark size={23} aria-hidden="true" />
      <p>{children}</p>
      <Link href="/" className="ticket-link">
        <ArrowLeft size={15} aria-hidden="true" /> Plan asistanına dön
      </Link>
    </div>
  );
}

export default function SavedPage() {
  const auth = useAuth();
  const [plans, setPlans] = useState<SavedPlan[] | null>(null);
  const [favorites, setFavorites] = useState<SavedFavorite[] | null>(null);
  const [error, setError] = useState('');
  const signedIn = auth.status === 'signed_in';

  useEffect(() => {
    if (!signedIn) return;
    let active = true;
    loadSaved().then(
      (saved) => {
        if (!active) return;
        setPlans(saved.plans);
        setFavorites(saved.favorites);
        setError('');
      },
      () => active && setError('Kayıtlar yüklenemedi. Biraz sonra yeniden dene.'),
    );
    return () => {
      active = false;
    };
  }, [signedIn]);

  async function remove(kind: 'plans' | 'favorites', id: string) {
    try {
      await api(`/api/me/${kind}?id=${encodeURIComponent(id)}`, 'DELETE');
      if (kind === 'plans') setPlans((current) => current?.filter((plan) => plan.id !== id) ?? null);
      else setFavorites((current) => current?.filter((favorite) => favorite.eventId !== id) ?? null);
    } catch {
      setError('Silinemedi. Yeniden dene.');
    }
  }

  return (
    <div className="site-shell">
      <SiteHeader page="saved" />
      <main className="agent-page saved-page">
        <section className="agent-intro saved-intro">
          <h1>Kayıtlarım</h1>
          <p>Kaydettiğin planları ve favori etkinlikleri burada bulabilirsin.</p>
          {signedIn && plans && favorites && (
            <ul className="agent-capabilities saved-counts" aria-label="Kayıt sayıları">
              <li><Bookmark size={14} aria-hidden="true" /> {plans.length} plan</li>
              <li><Heart size={14} aria-hidden="true" /> {favorites.length} favori</li>
            </ul>
          )}
        </section>
        {auth.status === 'disabled' && <SavedEmptyState>Giriş bu sunucuda kapalı.</SavedEmptyState>}
        {auth.status === 'signed_out' && <SavedEmptyState>Kayıtlarını görmek için giriş yap.</SavedEmptyState>}
        {error && <p className="error-banner" role="alert">{error}</p>}
        {(auth.status === 'loading' || (signedIn && plans === null && !error)) && (
          <div className="saved-loading">
            <output className="agent-pending"><span className="thinking-dot" aria-hidden="true" /> Kayıtlar yükleniyor…</output>
            <div className="agent-card-skeleton" aria-hidden="true"><span /><span /><span /></div>
            <div className="agent-card-skeleton" aria-hidden="true"><span /><span /><span /></div>
          </div>
        )}
        {signedIn && plans && favorites && (
          <>
            <section aria-labelledby="plans-title" className="saved-section">
              <h2 id="plans-title">Planlar</h2>
              {plans.length === 0 && <SavedEmptyState>Henüz plan yok. Plan asistanına “bunu kaydet” diyebilirsin.</SavedEmptyState>}
              {plans.map((plan) => (
                <article key={plan.id} className="saved-plan">
                  <header>
                    <h3>{plan.title}</h3>
                    {plan.note && <p>{plan.note}</p>}
                  </header>
                  <ol className="saved-timeline" aria-label={plan.title + ' planının durakları'}>
                    {plan.items.map((item, index) => {
                      const leg = plan.legs.find((entry) => entry.toEventId === item.eventId);
                      return (
                        <li key={item.eventId}>
                          {index > 0 && leg?.minutes != null && (
                            <span className="saved-leg">
                              <Route size={14} aria-hidden="true" /> ↓ yaklaşık {leg.minutes} dk yol
                            </span>
                          )}
                          <div className="saved-stop">
                            <span className="saved-stop-number" aria-hidden="true">{index + 1}</span>
                            <time className="saved-time" dateTime={item.startsAt}>
                              <CalendarDays size={14} aria-hidden="true" /> {formatDate(item.startsAt)}
                            </time>
                            <h4>{item.title}</h4>
                            <p className="agent-card-venue">
                              <MapPin size={15} aria-hidden="true" />
                              <span>{item.venue}{item.district ? ' · ' + item.district : ''}</span>
                            </p>
                            <a className="ticket-link" href={item.url} target="_blank" rel="noopener noreferrer">
                              Bilet <ExternalLink size={13} aria-hidden="true" />
                            </a>
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                  <div className="saved-actions">
                    <Button type="button" size="sm" onClick={() => downloadIcs(plan)}>
                      <CalendarPlus aria-hidden="true" /> Takvime ekle (.ics)
                    </Button>
                    <Button type="button" variant="ghost" size="sm" onClick={() => void remove('plans', plan.id)}>
                      <Trash2 aria-hidden="true" /> Sil
                    </Button>
                  </div>
                </article>
              ))}
            </section>
            <section aria-labelledby="favorites-title" className="saved-section">
              <h2 id="favorites-title">Favoriler</h2>
              {favorites.length === 0 && <SavedEmptyState>Henüz favori yok.</SavedEmptyState>}
              {favorites.length > 0 && (
                <div className="agent-cards">
                  {favorites.map((favorite) => (
                    <article key={favorite.eventId} className="saved-favorite">
                      <time className="saved-time" dateTime={favorite.startsAt}>
                        <CalendarDays size={14} aria-hidden="true" /> {formatDate(favorite.startsAt)}
                      </time>
                      <h3>{favorite.title}</h3>
                      <p className="agent-card-venue">
                        <MapPin size={15} aria-hidden="true" />
                        <span>{favorite.venue}{favorite.district ? ' · ' + favorite.district : ''}</span>
                      </p>
                      <div className="saved-actions">
                        <a className="ticket-link" href={favorite.url} target="_blank" rel="noopener noreferrer">
                          Bilet <ExternalLink size={13} aria-hidden="true" />
                        </a>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => void remove('favorites', favorite.eventId)}
                          aria-label={favorite.title + ' favorisini sil'}
                        >
                          <Trash2 aria-hidden="true" />
                        </Button>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </main>
    </div>
  );
}
