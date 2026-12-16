import { useRef, useState, type KeyboardEvent } from 'react'
import { GlassButton } from '@/components/liquid-glass'
import bigfood from '@/assets/bigfood-1.jpg'
import golden from '@/assets/golden-1.jpg'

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
]

export function ProjectsCase() {
  const [active, setActive] = useState(0)
  const tabs = useRef<(HTMLButtonElement | null)[]>([])
  const project = PROJECTS[active]
  const panelId = `project-panel-${project.id}`

  const onTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft' && event.key !== 'Home' && event.key !== 'End') return
    event.preventDefault()
    const count = PROJECTS.length
    const next = event.key === 'Home'
      ? 0
      : event.key === 'End'
        ? count - 1
        : (index + (event.key === 'ArrowRight' ? 1 : -1) + count) % count
    setActive(next)
    tabs.current[next]?.focus()
  }

  return (
    <div className="projects-showcase">
      <div className="projects-tabs" role="tablist" aria-label="Проекты">
        {PROJECTS.map((item, index) => {
          const isActive = index === active
          return (
            <button
              key={item.id}
              ref={(node) => { tabs.current[index] = node }}
              type="button"
              role="tab"
              id={`project-tab-${item.id}`}
              aria-selected={isActive}
              aria-controls={isActive ? panelId : undefined}
              tabIndex={isActive ? 0 : -1}
              className={`project-tab${isActive ? ' is-active' : ''}`}
              onClick={() => setActive(index)}
              onKeyDown={(event) => onTabKeyDown(event, index)}
            >
              <span className="project-tab__idx" aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>
              <span className="project-tab__name">{item.title}</span>
            </button>
          )
        })}
      </div>

      <article
        key={project.id}
        className="project-detail"
        id={panelId}
        role="tabpanel"
        aria-labelledby={`project-tab-${project.id}`}
      >
        <h2 className="sr-only">{project.title}</h2>

        <figure className="project-detail__cover">
          <img src={project.cover} alt={project.alt} width={1280} height={900} loading="lazy" decoding="async" />
        </figure>

        <div className="project-detail__info">
          <span className="project-detail__tag">{project.tag}</span>
          <p className="project-detail__scope">сайт с нуля · разработка под ключ</p>
          <p className="project-detail__summary">{project.summary}</p>
          <p className="project-detail__stack">{project.stack}</p>

          <div className="project-detail__foot">
            <span className="project-detail__host">{project.host}</span>
            <GlassButton
              asChild
              material="clear"
              tint={0.04}
              size="md"
              pull={false}
              icon={openIcon}
              className="project-detail__link"
            >
              <a href={project.href} target="_blank" rel="noopener noreferrer" aria-label={`${project.title} — открыть сайт`}>
                открыть сайт
              </a>
            </GlassButton>
          </div>
        </div>
      </article>
    </div>
  )
}
