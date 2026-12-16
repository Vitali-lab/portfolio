import { useState } from 'react'
import { GlassButton, GlassLayer } from '@/components/liquid-glass'
import bigfood from '@/assets/bigfood-1.jpg'
import golden from '@/assets/golden-1.jpg'

const openIcon = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M7 17 17 7M8 7h9v9" />
  </svg>
)

const CARD_OPTICS = { dispersion: 0 }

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

function ProjectCard({ project }: { project: Project }) {
  const [pulse, setPulse] = useState(0)

  return (
    <article
      className="project-card"
      data-glass-host=""
      aria-labelledby={`project-${project.id}`}
      onPointerDown={() => setPulse((value) => value + 1)}
    >
      <GlassLayer
        material="clear"
        tint={0.1}
        pull={false}
        pulse={pulse}
        optics={CARD_OPTICS}
        except="#stage"
      />

      <div className="project-card__inner">
        <figure className="project-card__cover">
          <img src={project.cover} alt={project.alt} width={1280} height={900} loading="lazy" decoding="async" />
        </figure>

        <div className="project-card__body">
          <span className="project-card__tag">{project.tag}</span>
          <h2 className="project-card__title" id={`project-${project.id}`}>{project.title}</h2>
          <p className="project-card__scope">сайт с нуля · разработка под ключ</p>
          <p className="project-card__summary">{project.summary}</p>
          <p className="project-card__stack">{project.stack}</p>

          <div className="project-card__foot">
            <span className="project-card__host">{project.host}</span>
            <GlassButton
              asChild
              material="clear"
              tint={0.04}
              size="md"
              pull={false}
              icon={openIcon}
              className="project-card__link"
            >
              <a href={project.href} target="_blank" rel="noopener noreferrer" aria-label={`${project.title} — открыть сайт`}>
                открыть сайт
              </a>
            </GlassButton>
          </div>
        </div>
      </div>
    </article>
  )
}

export function ProjectsCase() {
  return (
    <div className="projects-grid">
      {PROJECTS.map((project) => (
        <ProjectCard key={project.id} project={project} />
      ))}
    </div>
  )
}
