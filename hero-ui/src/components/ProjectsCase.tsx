import { GlassLayer } from '@/components/liquid-glass'
import { SOFT_OPTICS } from './glass-optics'
import bigfood from '@/assets/bigfood-1.jpg'
import golden from '@/assets/golden-1.jpg'
import karma from '@/assets/karma.jpg'
import holly from '@/assets/holly.jpg'
import hush from '@/assets/hush.jpg'
import avtobus from '@/assets/avtobus.jpg'

const openIcon = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M7 17 17 7M8 7h9v9" />
  </svg>
)

type Project = {
  id: string
  tag: string
  title: string
  summary: string
  stack: string
  host: string
  href: string
  cover: string
  alt: string
}

const PROJECTS: Project[] = [
  {
    id: 'bigfood',
    tag: 'сайт · витрина',
    title: 'BigFoodMarket',
    summary: 'B2B-сайт поставщика фруктов и овощей для ресторанов, кафе и магазинов Минска и Беларуси.',
    stack: 'Вёрстка · Адаптив · Каталог · SEO',
    host: 'bigfoodmarket.by',
    href: 'https://bigfoodmarket.by/',
    cover: bigfood,
    alt: 'БигФудМаркет — первый экран',
  },
  {
    id: 'golden',
    tag: 'сайт · автомойка',
    title: 'Golden Motors',
    summary: 'Лендинг ручной мойки и детейлинга в Минске: 15 услуг, защита плёнкой, галерея работ и запись через WhatsApp.',
    stack: 'React · Vite · CSS · GitHub Pages · Адаптив',
    host: 'vitali-lab.github.io/golden-motors',
    href: 'https://vitali-lab.github.io/golden-motors/',
    cover: golden,
    alt: 'Golden Motors — первый экран',
  },
  {
    id: 'karma',
    tag: 'сайт · бьюти-коворкинг',
    title: 'Karma Studio',
    summary: 'Karma Studio — бьюти-коворкинг в Минске: аренда кресел, каталог мастеров и запись без посредников.',
    stack: 'Дизайн · Фронтенд · Адаптив',
    host: 'vitali-lab.github.io/karma-studio',
    href: 'https://vitali-lab.github.io/karma-studio/',
    cover: karma,
    alt: 'Karma Studio — первый экран',
  },
  {
    id: 'holly',
    tag: 'дипломный проект',
    title: 'Holly',
    summary: 'Дипломный проект: интернет-магазин одежды и аксессуаров — от структуры до последнего отступа.',
    stack: 'Дизайн · Фронтенд · Адаптив',
    host: 'vitali-lab.github.io/Holly',
    href: 'https://vitali-lab.github.io/Holly/',
    cover: holly,
    alt: 'Holly — первый экран магазина',
  },
  {
    id: 'hush',
    tag: 'сайт · лендинг',
    title: 'Hush',
    summary: 'Hush — диктовка на устройстве для macOS и Windows. Лендинг объясняет продукт, приватность и установку за один экран.',
    stack: 'Лендинг · Адаптив · Типографика',
    host: 'vitali-lab.github.io/hush-landing',
    href: 'https://vitali-lab.github.io/hush-landing/ru/',
    cover: hush,
    alt: 'Hush — первый экран лендинга',
  },
  {
    id: 'avtobus',
    tag: 'продукт · поддержка',
    title: 'Автобус 1',
    summary: 'Год коммерческой разработки в холдинге Bus1: двенадцать сайтов аренды автобусов и внутренние системы компании.',
    stack: 'Razor · CSS · JavaScript · Адаптив · C#',
    host: 'avtobus1.ru',
    href: 'https://avtobus1.ru/',
    cover: avtobus,
    alt: 'Avtobus1.ru — главная',
  },
]

export function ProjectsCase({ glassControls = true }: { glassControls?: boolean }) {
  return (
    <div className="projects-grid">
      {PROJECTS.map((project, index) => (
        <article key={project.id} className="project-card glass-card">
          <figure className="project-card__cover">
            <img src={project.cover} alt={project.alt} width={1280} height={900} loading="lazy" decoding="async" />
          </figure>

          <div className="project-card__body">
            <div className="project-card__top">
              <span className="project-card__idx" aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>
              <span className="project-card__tag">{project.tag}</span>
            </div>
            <h2 className="project-card__title">{project.title}</h2>
            <p className="project-card__summary">{project.summary}</p>
            <p className="project-card__stack">{project.stack}</p>

            <div className="project-card__foot">
              <span className="project-card__host">{project.host}</span>
              <a
                className="lg-button lg-button--compact project-card__link"
                data-glass-host=""
                href={project.href}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`${project.title} — открыть сайт`}
              >
                {glassControls && <GlassLayer material="clear" tint={0.04} pull={false} swell={false} optics={SOFT_OPTICS} except="#stage" />}
                <span>открыть сайт</span>
                <span className="lg-button__icon" aria-hidden="true">{openIcon}</span>
              </a>
            </div>
          </div>
        </article>
      ))}
    </div>
  )
}
