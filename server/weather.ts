// Live weather in the city, from Open-Meteo (free, no key). Cached for 15 minutes per 0.05° cell;
// if the service is down the game just keeps its own weather.
//   GET /api/weather?lat=&lon=  -> LiveWeather
import type { Express, Request, Response } from 'express';
import { inNewYork } from '../shared/nyc.ts';

export interface LiveWeather {
  stale?: boolean;
  tempC: number;
  windKmh: number;
  windDir: number; // degrees the wind blows FROM
  cloudCover: number; // 0..1
  precip: number; // mm/h
  kind: 'clear' | 'cloudy' | 'rain' | 'snow' | 'storm' | 'fog';
  code: number; // WMO weather code
}

const cache = new Map<string, { at: number; w: LiveWeather }>();

/** WMO weather interpretation codes -> the handful of looks the game has. */
function kindOf(code: number, cloud: number, tempC: number, precip: number): LiveWeather['kind'] {
  if (code >= 95) return 'storm';
  if (code === 45 || code === 48) return 'fog';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82) || precip > 0.1) return tempC < 0 ? 'snow' : 'rain';
  if (code === 3 || cloud > 0.75) return 'cloudy';
  return 'clear';
}

export async function liveWeather(lat: number, lon: number): Promise<LiveWeather | null> {
  // (Asked for the middle of the cell: nobody has to know which street you are in.)
  const at = [lat, lon].map((v) => (Math.round(v * 20) / 20).toFixed(2)), key = at.join();
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < 15 * 60_000) return hit.w;
  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${at[0]}&longitude=${at[1]}`
      + '&current=temperature_2m,precipitation,weather_code,cloud_cover,wind_speed_10m,wind_direction_10m';
    const res = await fetch(url, { headers: { 'User-Agent': 'OpenWorldHQ/0.1 (local open-world game)' }, signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(String(res.status));
    const c = ((await res.json()) as { current?: Record<string, number> }).current ?? {};
    if (![c.temperature_2m, c.cloud_cover, c.weather_code, c.precipitation, c.wind_speed_10m, c.wind_direction_10m].every(Number.isFinite)) throw Error('Incomplete weather report');
    const tempC = c.temperature_2m ?? 15, cloud = (c.cloud_cover ?? 30) / 100, precip = c.precipitation ?? 0, code = c.weather_code ?? 0;
    const w: LiveWeather = {
      tempC, windKmh: c.wind_speed_10m ?? 8, windDir: c.wind_direction_10m ?? 270, cloudCover: cloud, precip, code,
      kind: kindOf(code, cloud, tempC, precip),
    };
    cache.set(key, { at: Date.now(), w });
    return w;
  } catch {
    return hit ? { ...hit.w, stale: true } : null;
  }
}

export function registerWeather(app: Express) {
  app.get('/api/weather', async (req: Request, res: Response) => {
    const lat = Number(req.query.lat), lon = Number(req.query.lon);
    if (!inNewYork({ lat, lon })) {
      res.status(400).json({ error: 'lat and lon in New York City are required' });
      return;
    }
    const w = await liveWeather(lat, lon);
    if (!w) { res.status(503).json({ error: 'weather unavailable' }); return; }
    res.json(w);
  });
}
