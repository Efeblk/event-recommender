import { Cloud, CloudFog, CloudLightning, CloudRain, CloudSnow, Sun } from 'lucide-react';
import type { DayForecast } from '../lib/weather.ts';

// Most consequential first. The order of the hourly readings can vary.
const conditions = [
  { kind: 'thunderstorm', icon: CloudLightning, tr: 'Gök gürültülü', en: 'Thunderstorms' },
  { kind: 'snow', icon: CloudSnow, tr: 'Karlı', en: 'Snow' },
  { kind: 'rain', icon: CloudRain, tr: 'Yağmurlu', en: 'Rain' },
  { kind: 'fog', icon: CloudFog, tr: 'Sisli', en: 'Fog' },
  { kind: 'cloudy', icon: Cloud, tr: 'Bulutlu', en: 'Cloudy' },
  { kind: 'clear', icon: Sun, tr: 'Açık', en: 'Clear' },
] as const;

export function forecastCondition(day: Pick<DayForecast, 'conditions'>) {
  return conditions.find(({ kind }) => day.conditions.includes(kind));
}
