'use client';
import Link from 'next/link';
import { MapPin } from 'lucide-react';
import { useAuth } from '@/components/auth';
import { AuthControl } from '@/components/auth-control';

export function SiteHeader({ page }: { page: 'assistant' | 'saved' }) {
  const auth = useAuth();

  return (
    <header className="site-header">
      <div className="site-header-inner">
        <Link href="/" className="brand" aria-label="Event Recommender ana sayfa">
          event recommender<span aria-hidden="true">✳</span>
        </Link>
        <span className="header-city">
          <MapPin size={14} aria-hidden="true" /> İstanbul
        </span>
        <nav aria-label="Ana menü">
          <Link href="/" aria-current={page === 'assistant' ? 'page' : undefined}>
            Plan asistanı
          </Link>
          {(page === 'saved' || auth.status === 'signed_in') && (
            <Link href="/saved" aria-current={page === 'saved' ? 'page' : undefined}>
              Kayıtlarım
            </Link>
          )}
        </nav>
        <AuthControl />
      </div>
    </header>
  );
}
