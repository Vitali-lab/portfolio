import { useState } from 'react'
import { GlassButton } from '@/components/liquid-glass'
import bigfood from '@/assets/bigfood-1.jpg'
import golden from '@/assets/golden-1.jpg'

const openIcon = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M7 17 17 7M8 7h9v9" />
  </svg>
)

const chevronIcon = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="m6 9 6 6 6-6" />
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
  const [active, setActive] = useState<number | null>(0)

  return (
    <div className="projects-stack">
      {PROJECTS.map((project, index) => {
        const open = active === index
        const headId = `project-head-${project.id}`
        const bodyId = `project-body-${project.id}`

        return (
          <section key={project.id} className={`project-item${open ? ' is-open' : ''}`}>
            <button
              type="button"
              id={headId}
              className="project-item__head"
              aria-expanded={open}
              aria-controls={bodyId}
              onClick={() => setActive(open ? null : index)}
            >
              <span className="project-item__idx" aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>
              <span className="project-item__name">{project.title}</span>
              <span className="project-item__tag">{project.tag}</span>
              <span className="project-item__toggle" aria-hidden="true">{chevronIcon}</span>
            </button>

            <div
              id={bodyId}
              className="project-item__body"
              role="region"
              aria-labelledby={headId}
              aria-hidden={open ? undefined : 'true'}
              inert={open ? undefined : true}
            >
              <div className="project-item__clip">
                <div className="project-item__content">
                  <figure className="project-item__cover">
                    <img src={project.cover} alt={project.alt} width={1280} height={900} loading="lazy" decoding="async" />
                  </figure>

                  <div className="project-item__info">
                    <p className="project-item__scope">сайт с нуля · разработка под ключ</p>
                    <p className="project-item__summary">{project.summary}</p>
                    <p className="project-item__stack">{project.stack}</p>

                    <div className="project-item__foot">
                      <span className="project-item__host">{project.host}</span>
                      <GlassButton
                        asChild
                        material="clear"
                        tint={0.04}
                        size="md"
                        pull={false}
                        icon={openIcon}
                        className="project-item__link"
                      >
                        <a href={project.href} target="_blank" rel="noopener noreferrer" aria-label={`${project.title} — открыть сайт`}>
                          открыть сайт
                        </a>
                      </GlassButton>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </section>
        )
      })}
    </div>
  )
}
