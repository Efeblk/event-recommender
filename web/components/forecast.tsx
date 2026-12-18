'use client';
import { memo, useEffect, useState } from 'react';
import { ArrowUpRight, Cloud, CloudFog, CloudLightning, CloudRain, CloudSnow, Droplet, Sun, Thermometer } from 'lucide-react';
import type { DayForecast } from '@/lib/weather';
import type { SupportedLanguage } from '@/lib/language';

// Show the most consequential condition in the afternoon/evening window.
const conditions = [
  { kind: 'thunderstorm', icon: CloudLightning, tr: 'Gök gürültülü', en: 'Thunderstorms' },
  { kind: 'snow', icon: CloudSnow, tr: 'Karlı', en: 'Snow' },
  { kind: 'rain', icon: CloudRain, tr: 'Yağmurlu', en: 'Rain' },
  { kind: 'fog', icon: CloudFog, tr: 'Sisli', en: 'Fog' },
  { kind: 'cloudy', icon: Cloud, tr: 'Bulutlu', en: 'Cloudy' },
  { kind: 'clear', icon: Sun, tr: 'Açık', en: 'Clear' },
];
const advice = {
  tr: { good: 'Açık hava için uygun', risky: 'Açık hava riskli', poor: 'Kapalı mekân önerilir' },
  en: { good: 'Good for outdoors', risky: 'Risky outdoors', poor: 'Indoor venue advised' },
};

export const Forecast = memo(function Forecast({ day, language = 'tr', today = false }: {
  day: DayForecast;
  language?: SupportedLanguage;
  today?: boolean;
}) {
  const condition = conditions.find(({ kind }) => day.conditions.includes(kind));
  const Icon = condition?.icon ?? Thermometer;
  const english = language === 'en';
  const district = day.district.charAt(0).toLocaleUpperCase('tr-TR') + day.district.slice(1);
  const date = new Intl.DateTimeFormat(english ? 'en-GB' : 'tr-TR', {
    day: 'numeric', month: 'short', timeZone: 'Europe/Istanbul',
  }).format(new Date(day.date));
  const { minTemperatureC: low, maxTemperatureC: high, maxPrecipitationProbability: rain } = day;
  const degrees = low !== null && high !== null
    ? [...new Set([Math.round(low), Math.round(high)])].join('–') + ' °C'
    : null;
  const rainLabel = english
    ? `Precip. up to ${rain}%`
    : `Yağış${today ? ' ihtimali' : ''} en çok %${rain}`;
  return (
    <div className="forecast" lang={language}>
      {!today && <span className="forecast-icon"><Icon size={27} aria-hidden="true" /></span>}
      <time dateTime={day.date}>{today ? 'Bugün' : district + ' · ' + date} · 12.00–23.00</time>
      {(today || degrees || condition) && (
        <div className="forecast-reading">
          {today && <Icon size={24} aria-hidden="true" />}
          {degrees && <strong>{degrees}</strong>}
          {condition?.[language]}
        </div>
      )}
      {rain !== null && (
        <div className="forecast-note">
          <span>
            {!today && <Droplet size={14} aria-hidden="true" />}
            {rainLabel}
          </span>
          {degrees && condition && <span data-advice={day.outdoorAdvice}>{advice[language][day.outdoorAdvice]}</span>}
        </div>
      )}
      <a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer">
        Open-Meteo{!today && <ArrowUpRight size={12} aria-hidden="true" />}
      </a>
    </div>
  );
});

/** Separate from chat. A slow forecast never holds up hydration or a turn. */
export function IstanbulWeather() {
  const [day, setDay] = useState<DayForecast | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      let forecast: DayForecast | null = null;
      try {
        const response = await fetch('/api/weather', {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]),
        });
        const body = response.ok ? await response.json() as { forecast: DayForecast | null } : null;
        forecast = body?.forecast ?? null;
      } catch {
        // The illustration can stand alone when offline.
      }
      if (controller.signal.aborted) return;
      const interval = 30 * 60_000;
      const midnight = forecast ? Date.parse(forecast.date + 'T00:00:00+03:00') + 86_400_000 : 0;
      const remaining = midnight - Date.now();
      const valid = forecast && remaining > 0 && Array.isArray(forecast.conditions);
      setDay(valid ? forecast : null);
      timer = setTimeout(() => {
        if (remaining <= interval) setDay(null);
        void refresh();
      }, valid ? Math.min(interval, remaining) : interval);
    }
    void refresh();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, []);

  return (
    <aside className="istanbul-weather" aria-label="İstanbul hava durumu" hidden={!day}>
      {day && <Forecast day={day} today />}
    </aside>
  );
}
