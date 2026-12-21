export type WeatherKind = 'clear' | 'cloud' | 'fog' | 'rain' | 'snow' | 'storm'

export type WeatherCity = {
  id?: string | number
  name: string
  admin1?: string
  country?: string
  countryCode?: string
  latitude: number
  longitude: number
  timezone?: string
}

export type WeatherData = {
  temperature: number
  apparentTemperature: number
  humidity: number
  cloudCover: number
  precipitation: number
  rain: number
  snowfall: number
  weatherCode: number
  windSpeed: number
  isDay: boolean
  maxTemp: number | null
  minTemp: number | null
  timezone: string
}

export type WeatherState = {
  city: WeatherCity
  data: WeatherData | null
  kind: WeatherKind
  conditionLabel: string
  icon: string
  status: 'idle' | 'loading' | 'ready' | 'error'
  error: string | null
  stale: boolean
  fetchedAt: number | null
}

type WeatherCache = {
  cityKey: string
  city: WeatherCity
  data: WeatherData
  fetchedAt: number
}

const CITY_KEY = 'vitaly-weather-city-v1'
const CACHE_KEY = 'vitaly-weather-cache-v1'
export const WEATHER_CACHE_TTL_MS = 20 * 60 * 1000

export const DEFAULT_WEATHER_CITY: WeatherCity = {
  id: 625144,
  name: 'Минск',
  admin1: 'Минск',
  country: 'Беларусь',
  countryCode: 'BY',
  latitude: 53.9006,
  longitude: 27.559,
  timezone: 'Europe/Minsk',
}

const cityKeyOf = (city: WeatherCity) => `${city.latitude.toFixed(3)},${city.longitude.toFixed(3)}`

function normalizeCity(value: unknown): WeatherCity | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as Partial<WeatherCity>
  const latitude = Number(raw.latitude)
  const longitude = Number(raw.longitude)
  const name = typeof raw.name === 'string' ? raw.name.trim() : ''
  if (!name || !Number.isFinite(latitude) || !Number.isFinite(longitude)) return null
  return {
    id: raw.id,
    name: name.slice(0, 80),
    admin1: typeof raw.admin1 === 'string' ? raw.admin1.trim().slice(0, 80) : undefined,
    country: typeof raw.country === 'string' ? raw.country.trim().slice(0, 80) : undefined,
    countryCode: typeof raw.countryCode === 'string' ? raw.countryCode.trim().slice(0, 4) : undefined,
    latitude,
    longitude,
    timezone: typeof raw.timezone === 'string' ? raw.timezone : undefined,
  }
}

function normalizeData(value: unknown): WeatherData | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as Record<string, unknown>
  const num = (key: string, fallback = 0) => {
    const n = Number(raw[key])
    return Number.isFinite(n) ? n : fallback
  }
  const code = Math.round(num('weatherCode'))
  const data: WeatherData = {
    temperature: num('temperature'),
    apparentTemperature: num('apparentTemperature', num('temperature')),
    humidity: num('humidity'),
    cloudCover: num('cloudCover'),
    precipitation: num('precipitation'),
    rain: num('rain'),
    snowfall: num('snowfall'),
    weatherCode: code,
    windSpeed: num('windSpeed'),
    isDay: raw.isDay !== false,
    maxTemp: raw.maxTemp === null || raw.maxTemp === undefined ? null : Number(raw.maxTemp),
    minTemp: raw.minTemp === null || raw.minTemp === undefined ? null : Number(raw.minTemp),
    timezone: typeof raw.timezone === 'string' ? raw.timezone : 'auto',
  }
  return data
}

export function weatherKindFromCode(code: number, rain = 0, snowfall = 0): WeatherKind {
  if (snowfall > 0 || code === 71 || code === 73 || code === 75 || code === 77 || code === 85 || code === 86) return 'snow'
  if (code >= 95) return 'storm'
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82) || rain > 0) return 'rain'
  if (code === 45 || code === 48) return 'fog'
  if (code >= 2) return 'cloud'
  return 'clear'
}

export function weatherCodeLabel(code: number): string {
  if (code === 0) return 'Ясно'
  if (code === 1 || code === 2) return 'Малооблачно'
  if (code === 3) return 'Пасмурно'
  if (code === 45 || code === 48) return 'Туман'
  if (code >= 51 && code <= 55) return 'Морось'
  if (code === 56 || code === 57) return 'Ледяная морось'
  if (code === 61 || code === 63) return 'Дождь'
  if (code === 65) return 'Сильный дождь'
  if (code === 66 || code === 67) return 'Ледяной дождь'
  if (code === 71 || code === 73) return 'Снег'
  if (code === 75) return 'Сильный снег'
  if (code === 77) return 'Снежная крупа'
  if (code === 80 || code === 81 || code === 82) return 'Ливень'
  if (code === 85 || code === 86) return 'Снегопад'
  if (code >= 95) return 'Гроза'
  return 'Погода'
}

export function weatherKindIcon(kind: WeatherKind, isDay = true): string {
  if (kind === 'clear') return isDay ? '☀️' : '🌙'
  if (kind === 'cloud') return '⛅'
  if (kind === 'fog') return '🌫️'
  if (kind === 'rain') return '🌧️'
  if (kind === 'snow') return '❄️'
  if (kind === 'storm') return '⛈️'
  return '⛅'
}

export function weatherKindLabel(kind: WeatherKind): string {
  if (kind === 'clear') return 'Ясно'
  if (kind === 'cloud') return 'Облачно'
  if (kind === 'fog') return 'Туман'
  if (kind === 'rain') return 'Дождь'
  if (kind === 'snow') return 'Снег'
  if (kind === 'storm') return 'Гроза'
  return 'Погода'
}

function defaultState(): WeatherState {
  return {
    city: DEFAULT_WEATHER_CITY,
    data: null,
    kind: 'clear',
    conditionLabel: weatherKindLabel('clear'),
    icon: weatherKindIcon('clear', true),
    status: 'idle',
    error: null,
    stale: false,
    fetchedAt: null,
  }
}

let state: WeatherState = defaultState()
let hydrated = false
let inflight: AbortController | null = null
const listeners = new Set<(next: WeatherState) => void>()

function hydrate() {
  if (hydrated || typeof window === 'undefined') return
  hydrated = true
  try {
    const rawCity = localStorage.getItem(CITY_KEY)
    const city = rawCity ? normalizeCity(JSON.parse(rawCity)) : null
    if (city) state.city = city
  } catch {}
  try {
    const rawCache = localStorage.getItem(CACHE_KEY)
    const cache = rawCache ? (JSON.parse(rawCache) as Partial<WeatherCache>) : null
    if (cache && cache.cityKey === cityKeyOf(state.city)) {
      const city = normalizeCity(cache.city)
      const data = normalizeData(cache.data)
      const fetchedAt = Number(cache.fetchedAt)
      if (city && data && Number.isFinite(fetchedAt)) {
        state.city = city
        state.data = data
        state.fetchedAt = fetchedAt
        state.stale = Date.now() - fetchedAt > WEATHER_CACHE_TTL_MS
        applyDerived(state, data)
        state.status = 'ready'
      }
    }
  } catch {}
  publish()
}

function applyDerived(target: WeatherState, data: WeatherData) {
  const kind = weatherKindFromCode(data.weatherCode, data.rain, data.snowfall)
  target.kind = kind
  target.conditionLabel = data.weatherCode === 0 || data.weatherCode === 1 || data.weatherCode === 2
    ? weatherCodeLabel(data.weatherCode)
    : weatherKindLabel(kind)
  target.icon = weatherKindIcon(kind, data.isDay)
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.weather = kind
    document.documentElement.dataset.weatherTemp = String(Math.round(data.temperature))
  }
}

function publish() {
  // Hand subscribers a fresh snapshot: React state updates bail out on the same
  // object reference, so mutating `state` in place would freeze the weather UI
  // after an in-flight refresh (e.g. while picking a new city).
  state = { ...state }
  if (typeof window !== 'undefined') {
    try {
      window.dispatchEvent(new CustomEvent('vitali:weather', { detail: state }))
    } catch {}
  }
  for (const cb of listeners) {
    try {
      cb(state)
    } catch {}
  }
}

export function getWeatherState(): WeatherState {
  hydrate()
  return state
}

export function subscribeWeather(cb: (next: WeatherState) => void): () => void {
  hydrate()
  listeners.add(cb)
  return () => listeners.delete(cb)
}

function saveCity(city: WeatherCity) {
  try {
    localStorage.setItem(CITY_KEY, JSON.stringify(city))
  } catch {}
}

function saveCache(city: WeatherCity, data: WeatherData, fetchedAt: number) {
  try {
    const payload: WeatherCache = { cityKey: cityKeyOf(city), city, data, fetchedAt }
    localStorage.setItem(CACHE_KEY, JSON.stringify(payload))
  } catch {}
}

export async function refreshWeather(): Promise<WeatherState> {
  hydrate()
  if (typeof window === 'undefined') return state
  if (inflight) return state
  const city = state.city
  const controller = new AbortController()
  inflight = controller
  if (!state.data) {
    state.status = 'loading'
    state.error = null
    publish()
  }
  const timer = window.setTimeout(() => controller.abort(), 12000)
  try {
    const params = new URLSearchParams({
      latitude: String(city.latitude),
      longitude: String(city.longitude),
      current: 'temperature_2m,apparent_temperature,relative_humidity_2m,precipitation,rain,snowfall,weather_code,cloud_cover,wind_speed_10m,is_day',
      daily: 'temperature_2m_max,temperature_2m_min',
      forecast_days: '2',
      timezone: city.timezone || 'auto',
    })
    const res = await fetch(`https://api.open-meteo.com/v1/forecast?${params.toString()}`, {
      signal: controller.signal,
      cache: 'no-store',
    })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const json = (await res.json()) as {
      current?: Record<string, unknown>
      daily?: { temperature_2m_max?: number[]; temperature_2m_min?: number[] }
      timezone?: string
    }
    const cur = json.current || {}
    const data: WeatherData = {
      temperature: Number(cur.temperature_2m) || 0,
      apparentTemperature: Number(cur.apparent_temperature ?? cur.temperature_2m) || 0,
      humidity: Number(cur.relative_humidity_2m) || 0,
      cloudCover: Number(cur.cloud_cover) || 0,
      precipitation: Number(cur.precipitation) || 0,
      rain: Number(cur.rain) || 0,
      snowfall: Number(cur.snowfall) || 0,
      weatherCode: Math.round(Number(cur.weather_code) || 0),
      windSpeed: Number(cur.wind_speed_10m) || 0,
      isDay: Number(cur.is_day ?? 1) === 1,
      maxTemp: Number.isFinite(Number(json.daily?.temperature_2m_max?.[0])) ? Number(json.daily?.temperature_2m_max?.[0]) : null,
      minTemp: Number.isFinite(Number(json.daily?.temperature_2m_min?.[0])) ? Number(json.daily?.temperature_2m_min?.[0]) : null,
      timezone: json.timezone || city.timezone || 'auto',
    }
    // City may have changed while the request was in flight.
    if (cityKeyOf(city) !== cityKeyOf(state.city)) return state
    const fetchedAt = Date.now()
    state.data = data
    state.fetchedAt = fetchedAt
    state.stale = false
    state.status = 'ready'
    state.error = null
    applyDerived(state, data)
    saveCache(state.city, data, fetchedAt)
    publish()
    return state
  } catch (err) {
    if (cityKeyOf(city) !== cityKeyOf(state.city)) return state
    if (!state.data) {
      state.status = 'error'
      state.error = 'Не удалось загрузить погоду'
      publish()
    } else {
      state.error = 'Не удалось обновить погоду'
      publish()
    }
    return state
  } finally {
    window.clearTimeout(timer)
    if (inflight === controller) inflight = null
  }
}

export function ensureWeatherLoaded(): Promise<WeatherState> {
  hydrate()
  if (state.status === 'loading' || inflight) return Promise.resolve(state)
  if (!state.data || state.stale || Date.now() - (state.fetchedAt || 0) > WEATHER_CACHE_TTL_MS) {
    return refreshWeather()
  }
  if (state.status !== 'ready') {
    state.status = 'ready'
    publish()
  }
  return Promise.resolve(state)
}

export async function setWeatherCity(city: WeatherCity): Promise<WeatherState> {
  hydrate()
  const normalized = normalizeCity(city)
  if (!normalized) return state
  if (inflight) {
    inflight.abort()
    inflight = null
  }
  saveCity(normalized)
  state.city = { ...normalized }
  state.data = null
  state.fetchedAt = null
  state.stale = false
  state.status = 'loading'
  state.error = null
  state.kind = 'clear'
  state.conditionLabel = weatherKindLabel('clear')
  state.icon = weatherKindIcon('clear', true)
  publish()
  return refreshWeather()
}

export type CitySearchResult = WeatherCity

export async function searchCities(query: string, signal?: AbortSignal): Promise<CitySearchResult[]> {
  const q = query.trim()
  if (q.length < 2) return []
  const params = new URLSearchParams({ name: q, count: '6', language: 'ru', format: 'json' })
  const res = await fetch(`https://geocoding-api.open-meteo.com/v1/search?${params.toString()}`, {
    signal,
    cache: 'no-store',
  })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const json = (await res.json()) as { results?: Array<Record<string, unknown>> }
  const out: CitySearchResult[] = []
  for (const item of Array.isArray(json.results) ? json.results : []) {
    const city = normalizeCity({
      id: item.id as number | string | undefined,
      name: item.name,
      admin1: item.admin1,
      country: item.country,
      countryCode: item.country_code,
      latitude: item.latitude,
      longitude: item.longitude,
      timezone: item.timezone,
    })
    if (city && !out.some((c) => cityKeyOf(c) === cityKeyOf(city) && c.name === city.name)) out.push(city)
  }
  return out
}

export function locateWeatherCity(): Promise<WeatherCity> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(new Error('Геолокация недоступна'))
      return
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          name: 'Моё местоположение',
          admin1: '',
          country: '',
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          timezone: 'auto',
        })
      },
      (err) => {
        const msg = err && err.code === 1 ? 'Доступ к геолокации запрещён' : 'Не удалось определить местоположение'
        reject(new Error(msg))
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 10 * 60 * 1000 },
    )
  })
}

export function weatherCityLabel(city: WeatherCity): string {
  if (city.name === 'Моё местоположение') return city.name
  if (city.admin1 && city.admin1 !== city.name && city.country) return `${city.name}, ${city.country}`
  if (city.country) return `${city.name}, ${city.country}`
  return city.name
}

// Hero's mascot dialogue reads the current forecast through this lightweight
// read-only hook (the store itself stays the single source of truth).
if (typeof window !== 'undefined') {
  ;(window as unknown as { __vitaliWeatherState?: () => WeatherState }).__vitaliWeatherState = getWeatherState
}
