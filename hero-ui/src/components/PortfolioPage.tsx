import type { CSSProperties } from 'react'
import { GlassLayer } from '@/components/liquid-glass'
import { ProjectsCase } from './ProjectsCase'
import { BlogBoard } from './BlogBoard'
import { UniverseGlyph } from './UniverseGlyph'
import { SOFT_OPTICS } from './glass-optics'
import { COUNT, SECTIONS, type Section, type SectionId } from './portfolio-data'

const backIcon = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M14.5 5.5 8 12l6.5 6.5" />
  </svg>
)

const arrowIcon = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4.5 12h14M13 6.5l5.5 5.5-5.5 5.5" />
  </svg>
)

const traceIcon = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M5 17.5c2.6-1 3.9-2.7 4.5-5.1.8-3.2 2.6-5.3 5.8-6.1" />
    <path d="M13 5.3h3.6v3.6" />
    <circle cx="5" cy="17.5" r="1.4" fill="currentColor" stroke="none" />
  </svg>
)

const layersIcon = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="m12 4 7.5 4.2L12 12.4 4.5 8.2 12 4Z" />
    <path d="m5 12 7 4 7-4M5 15.8l7 4 7-4" />
  </svg>
)

const boltIcon = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M13.2 3.6 5.4 13h5.2l-.8 7.4L18.6 11h-5.4l.1-7.4Z" />
  </svg>
)

type PortfolioPageProps = {
  section: Section
  index: number
  open: boolean
  glassControls?: boolean
  onBack: () => void
  onNavigate: (id: SectionId) => void
}

const TRAITS = [
  { title: 'движение', text: 'страница отвечает на движение', icon: traceIcon },
  { title: 'язык', text: 'говорит простым языком', icon: layersIcon },
  { title: 'скорость', text: 'и не тормозит', icon: boltIcon },
]

const STEPS = ['Исследование', 'Прототип', 'Вёрстка', 'Запуск']

const STACK_GROUPS = [
  { label: 'интерфейс', caption: 'быстрые и доступные интерфейсы', items: ['React', 'TypeScript', 'Vite', 'Tailwind'] },
  { label: '3D и движение', caption: 'сцены, шейдеры и живая анимация', items: ['three.js', 'WebGL', 'GSAP', 'Blender', 'шейдеры'] },
]

function NextSection({ next, onNavigate, glassControls = true }: { next: Section; onNavigate: (id: SectionId) => void; glassControls?: boolean }) {
  return (
    <footer className="page-next">
      <button
        type="button"
        className="lg-button lg-button--next"
        data-glass-host=""
        onClick={() => onNavigate(next.id)}
        aria-label={`Следующий раздел: ${next.label}`}
      >
        {glassControls && <GlassLayer material="clear" tint={0.04} pull={false} swell={false} optics={SOFT_OPTICS} except="#stage" />}
        <span className="lg-button__icon" aria-hidden="true">{arrowIcon}</span>
        <span className="lg-button__text">
          <span className="lg-button__eyebrow">следующий раздел</span>
          <span className="lg-button__label">{next.label}</span>
        </span>
      </button>
    </footer>
  )
}

function SectionBoard({ section, onNavigate, glassControls = true }: { section: Section; onNavigate: (id: SectionId) => void; glassControls?: boolean }) {
  const currentIndex = SECTIONS.findIndex((item) => item.id === section.id)
  const next = SECTIONS[(currentIndex + 1) % COUNT]

  if (section.id === 'about') {
    return (
      <div className="page-board about-board">
        <div className="about-statement glass-card">
          <div className="about-statement__glow" aria-hidden="true" />
          <span className="about-statement__kicker">интерфейсы</span>
          <p className="about-statement__line">дизайн <span aria-hidden="true">×</span> код</p>
          <p className="about-statement__caption">на стыке двух ремёсел — и без лишнего шума</p>
          <div className="about-statement__bubbles" aria-hidden="true">
            <span />
            <span />
            <span />
          </div>
        </div>
        <div className="trait-grid">
          {TRAITS.map((trait) => (
            <article className="trait-card glass-card" key={trait.title}>
              <span className="trait-card__icon" aria-hidden="true">{trait.icon}</span>
              <h2 className="trait-card__title">{trait.title}</h2>
              <p className="trait-card__text">{trait.text}</p>
            </article>
          ))}
        </div>
        <NextSection next={next} onNavigate={onNavigate} glassControls={glassControls} />
      </div>
    )
  }

  if (section.id === 'background') {
    return (
      <div className="page-board background-board">
        <div className="path-card glass-card">
          <div className="path-card__head">
            <span className="path-card__eyebrow">продуктовый дизайн и фронтенд</span>
            <p className="path-card__title">от исследования до запуска</p>
          </div>
          <ol className="path-steps" aria-label="Этапы работы">
            {STEPS.map((step, i) => (
              <li className="path-step" key={step}>
                <span className="path-step__orb" aria-hidden="true">{String(i + 1).padStart(2, '0')}</span>
                <span className="path-step__label">{step}</span>
                {i < STEPS.length - 1 && <span className="path-step__link" aria-hidden="true" />}
              </li>
            ))}
          </ol>
          <div className="path-card__foot">
            <span className="glass-chip">небольшие и большие команды</span>
            <span className="glass-chip">от идеи до релиза</span>
          </div>
        </div>
        <NextSection next={next} onNavigate={onNavigate} glassControls={glassControls} />
      </div>
    )
  }

  return (
    <div className="page-board stack-board">
      <div className="stack-grid">
        {STACK_GROUPS.map((group, groupIndex) => (
          <section className={`stack-card glass-card${groupIndex === 1 ? ' stack-card--tall' : ''}`} key={group.label}>
            <div className="stack-card__head">
              <span className="stack-card__label">{group.label}</span>
              <p className="stack-card__caption">{group.caption}</p>
            </div>
            <div className="stack-pills">
              {group.items.map((tech, i) => (
                <span
                  className={`stack-pill${groupIndex === 1 ? ' stack-pill--bubble' : ''}`}
                  style={{ '--pill-i': i } as CSSProperties}
                  key={tech}
                >
                  {tech}
                </span>
              ))}
            </div>
          </section>
        ))}
      </div>
      <NextSection next={next} onNavigate={onNavigate} glassControls={glassControls} />
    </div>
  )
}

/** Section page rendered in its own liquid-glass sheet above the menu. */
export function PortfolioPage({ section, index, open, glassControls = true, onBack, onNavigate }: PortfolioPageProps) {
  const isProjects = section.id === 'projects'
  const nextSection = SECTIONS[(SECTIONS.findIndex((item) => item.id === section.id) + 1) % COUNT]

  return (
    <div
      className={`portfolio-page${open ? ' is-open' : ' is-leaving'}`}
      data-section={section.id}
      role="region"
      aria-label={`Раздел «${section.label}»`}
      aria-hidden={open ? undefined : 'true'}
      inert={!open ? true : undefined}
    >
      <header className="portfolio-page__top">
        <button
          type="button"
          className="lg-button lg-button--back portfolio-page__back"
          data-glass-host=""
          aria-label="Вернуться к меню"
          onClick={onBack}
        >
          {glassControls && <GlassLayer material="clear" tint={0.04} pull={false} swell={false} optics={SOFT_OPTICS} except="#stage" />}
          <span className="lg-button__icon" aria-hidden="true">{backIcon}</span>
          <span>назад</span>
        </button>
        <span className="portfolio-page__counter" aria-hidden="true">
          <span className="portfolio-page__counter-value">{String(index + 1).padStart(2, '0')}</span>
          <span> / {String(COUNT).padStart(2, '0')}</span>
        </span>
        <span className="portfolio-page__chapter" aria-hidden="true">{section.label}</span>
      </header>

      <main className={`portfolio-page__content${isProjects ? ' is-case' : section.id === 'blog' ? ' is-blog' : ''}`}>
        <div className="portfolio-page__intro">
          <UniverseGlyph id={section.id} className="universe-glyph--page" />
          <h1 className="portfolio-page__title">{section.label}</h1>
          <p className="portfolio-page__body">{section.body}</p>
        </div>

        {isProjects ? (
          <>
            <ProjectsCase glassControls={glassControls} />
            <NextSection next={nextSection} onNavigate={onNavigate} glassControls={glassControls} />
          </>
        ) : section.id === 'blog' ? (
          <>
            <BlogBoard />
            <NextSection next={nextSection} onNavigate={onNavigate} glassControls={glassControls} />
          </>
        ) : (
          <SectionBoard section={section} onNavigate={onNavigate} glassControls={glassControls} />
        )}
      </main>
    </div>
  )
}
