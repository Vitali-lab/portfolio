import { useEffect, useRef, useState } from 'react'
import { ensureWeatherLoaded, getWeatherState, subscribeWeather, type WeatherKind } from '../lib/weather'

type Particle = {
  x: number
  y: number
  r: number
  vy: number
  phase: number
  sway: number
  len: number
  alpha: number
}

function prefersReducedMotion(): boolean {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches
  } catch {
    return false
  }
}

function effectKindFor(kind: WeatherKind): 'snow' | 'rain' | null {
  if (kind === 'snow') return 'snow'
  if (kind === 'rain' || kind === 'storm') return 'rain'
  return null
}

/**
 * Single lightweight full-viewport weather effect (snow or rain — never both at
 * once). Sits inside the portfolio layer above the 3D scene but below the menu
 * panels; respects prefers-reduced-motion, caps particle counts on phones, and
 * pauses while the tab is hidden or the phone menu / a section page covers it.
 */
export function WeatherEffects() {
  const [kind, setKind] = useState<WeatherKind>(() => getWeatherState().kind)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const effect = prefersReducedMotion() ? null : effectKindFor(kind)

  useEffect(() => {
    const sync = () => setKind(getWeatherState().kind)
    const unsubscribe = subscribeWeather((next) => setKind(next.kind))
    // Fetch after mount, off the critical path: never blocks the 3D scene.
    const id = window.setTimeout(() => { void ensureWeatherLoaded() }, 400)
    sync()
    return () => {
      window.clearTimeout(id)
      unsubscribe()
    }
  }, [])

  useEffect(() => {
    if (!effect) return
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    let raf = 0
    let width = 0
    let height = 0
    let dpr = 1
    let particles: Particle[] = []
    let last = 0

    const isMobile = window.innerWidth < 760
    const count = effect === 'snow'
      ? (isMobile ? 34 : 64)
      : (isMobile ? 44 : 84)

    const spawn = (initial: boolean): Particle => {
      const snow = effect === 'snow'
      return {
        x: Math.random() * width,
        y: initial ? Math.random() * height : (snow ? -12 : -30),
        r: snow ? 1.1 + Math.random() * 2.1 : 0.8 + Math.random() * 0.8,
        vy: snow ? 22 + Math.random() * 34 : 480 + Math.random() * 420,
        phase: Math.random() * Math.PI * 2,
        sway: snow ? 10 + Math.random() * 22 : 0,
        len: snow ? 0 : 10 + Math.random() * 16,
        alpha: snow ? 0.55 + Math.random() * 0.4 : 0.18 + Math.random() * 0.24,
      }
    }

    const resize = () => {
      width = window.innerWidth
      height = window.innerHeight
      dpr = Math.min(2, window.devicePixelRatio || 1)
      canvas.width = Math.max(1, Math.round(width * dpr))
      canvas.height = Math.max(1, Math.round(height * dpr))
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      particles = Array.from({ length: count }, () => spawn(true))
    }

    const shouldPause = () => {
      if (document.hidden) return true
      const host = document.getElementById('portfolio-ui')
      if (host && !host.classList.contains('is-open')) return true
      if (document.querySelector('.phone-menu-layer.is-open, .portfolio-page-layer.is-open, .game-page-layer.is-open')) return true
      return false
    }

    const tick = (now: number) => {
      raf = window.requestAnimationFrame(tick)
      if (!last) last = now
      const dt = Math.min(0.05, Math.max(0, (now - last) / 1000))
      last = now
      if (shouldPause()) {
        ctx.clearRect(0, 0, width, height)
        return
      }
      ctx.clearRect(0, 0, width, height)
      const t = now / 1000
      if (effect === 'snow') {
        for (const p of particles) {
          p.y += p.vy * dt
          p.x += Math.sin(t * 0.9 + p.phase) * p.sway * dt
          if (p.y > height + 8) { Object.assign(p, spawn(false)); p.x = Math.random() * width }
          if (p.x < -10) p.x = width + 8
          else if (p.x > width + 10) p.x = -8
          ctx.beginPath()
          ctx.fillStyle = `rgba(255, 255, 255, ${p.alpha})`
          ctx.strokeStyle = 'rgba(130, 165, 200, 0.28)'
          ctx.lineWidth = 0.7
          ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2)
          ctx.fill()
          ctx.stroke()
        }
      } else {
        const slant = -0.18
        ctx.lineCap = 'round'
        for (const p of particles) {
          p.y += p.vy * dt
          p.x += p.vy * dt * slant
          if (p.y > height + p.len || p.x < -40) { Object.assign(p, spawn(false)); p.x = Math.random() * (width + 60); p.y = -20 - Math.random() * 40 }
          ctx.beginPath()
          ctx.strokeStyle = `rgba(118, 158, 200, ${p.alpha})`
          ctx.lineWidth = p.r
          ctx.moveTo(p.x, p.y)
          ctx.lineTo(p.x + p.len * slant, p.y + p.len)
          ctx.stroke()
        }
      }
    }

    resize()
    window.addEventListener('resize', resize)
    raf = window.requestAnimationFrame(tick)
    return () => {
      window.cancelAnimationFrame(raf)
      window.removeEventListener('resize', resize)
    }
  }, [effect])

  if (!effect) return null
  return (
    <canvas
      ref={canvasRef}
      className="weather-fx"
      data-weather-fx={effect}
      aria-hidden="true"
    />
  )
}
