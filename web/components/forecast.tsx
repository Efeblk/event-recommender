'use client';
import { memo, useEffect, useState } from 'react';
import { ArrowUpRight, Droplet, Thermometer } from 'lucide-react';
import { forecastCondition } from './forecast-condition';
import type { DayForecast } from '@/lib/weather';
import type { SupportedLanguage } from '@/lib/language';

type WeatherKind = NonNullable<ReturnType<typeof forecastCondition>>['kind'];

// Tile each depth twice so the last frame joins the first without a jump.
function Precipitation({ snow }: { snow: boolean }) {
  return (
    <g className={snow ? 'snowfall' : 'rainfall'} stroke="currentColor" strokeLinecap="round" fill="none">
      {['near', 'far'].map((depth) => (
        <g key={depth} className={depth}>
          {[0, -100].map((y) => (
            <g key={y} transform={`translate(${snow ? 0 : -y * 0.3} ${y})`}>
              {snow ? (
                <>
                  <path strokeWidth="3" d="M28 65h0M57 22h0M96 81h0M116 44h0M154 6h0M168 58h0M206 85h0M239 40h0M290 19h0M321 91h0M350 55h0" />
                  <path d="M80 49v10m-4-7 8 4m0-4-8 4M193 21v12m-5-9 10 6m0-6-10 6M270 69v10m-4-7 8 4m0-4-8 4" />
                </>
              ) : (
                <path d="M22 57l-3 10M58 9l-2 7M81 79l-3 10M99 34l-2 7M134 64l-3 10M161 19l-2 7M179 88l-2 7M198 46l-3 10M227 7l-2 7M249 72l-3 10M278 31l-3 10M302 83l-2 7M330 52l-2 7M355 13l-3 10" />
              )}
            </g>
          ))}
        </g>
      ))}
    </g>
  );
}

function ForecastScene({ kind }: { kind: WeatherKind }) {
  const wet = kind === 'rain' || kind === 'thunderstorm';
  return (
    <svg className="forecast-scene" aria-hidden="true" viewBox="0 0 360 100">
      {kind === 'clear' && (
        <g transform="translate(180 44)">
          <g className="sunbeams" fill="#fffbea">
            {Array.from({ length: 12 }, (_, i) => (
              <path key={i} transform={`rotate(${i * 30})`} d="M-2 26 2 26 11 104H-11Z" />
            ))}
          </g>
          <circle className="sun-halo" r="36" fill="#ffcc66" />
          <circle r="24" fill="#ffb94f" stroke="#fff6cd" strokeWidth="2" />
        </g>
      )}
      {kind === 'fog' && (
        <g className="mist" fill="#fffef8">
          <path d="M-60 30Q50 1 166 24T420 12V38H-60Z" />
          <path d="M-60 45Q40 67 193 42T420 47V62H-60Z" />
          <path d="M-60 83Q76 53 224 76T420 65V96H-60Z" />
        </g>
      )}
      {(kind === 'cloudy' || wet) && (
        <g className="clouds">
          <path d="M12 56Q17 45 47 44Q56 22 88 30C108 1 158 9 171 37Q201 35 212 56Z" />
          <path d="M156 43Q163 31 184 32Q194 15 214 21C238-9 282 7 287 26Q312 21 329 43Z" />
          <path d="M86 80Q94 68 117 69Q131 47 156 55C172 20 228 25 237 61Q264 53 277 70Q300 71 304 80Z" />
        </g>
      )}
      {kind === 'thunderstorm' && <path className="lightning" d="M208 24 178 59H193L171 94 216 49H199L222 24Z" />}
      {(wet || kind === 'snow') && <Precipitation snow={!wet} />}
    </svg>
  );
}

const advice = {
  tr: { good: 'Açık hava için uygun', risky: 'Açık hava riskli', poor: 'Kapalı mekân önerilir' },
  en: { good: 'Good for outdoors', risky: 'Risky outdoors', poor: 'Indoor venue advised' },
};

export const Forecast = memo(function Forecast({ day, language = 'tr', today = false }: {
  day: DayForecast;
  language?: SupportedLanguage;
  today?: boolean;
}) {
  const condition = forecastCondition(day);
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
    <div className="forecast" data-weather={condition?.kind} lang={language}>
      {condition && <ForecastScene kind={condition.kind} />}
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
