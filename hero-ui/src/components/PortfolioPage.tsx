import { GlassButton } from '@/components/liquid-glass'
import { ProjectsCase } from './ProjectsCase'
import { COUNT, type Section } from './portfolio-data'

const backIcon = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M14.5 5.5 8 12l6.5 6.5" />
  </svg>
)

type PortfolioPageProps = {
  section: Section
  index: number
  open: boolean
  onBack: () => void
}

/** Placeholder inner page rendered inside the stretched menu panel. */
export function PortfolioPage({ section, index, open, onBack }: PortfolioPageProps) {
  const isProjects = section.id === 'projects'

  return (
    <div
      className={`portfolio-page ${open ? 'is-open' : 'is-leaving'}`}
      role="region"
      aria-label={`Раздел «${section.label}»`}
      aria-hidden={open ? undefined : 'true'}
      inert={!open ? true : undefined}
    >
      <header className="portfolio-page__top">
        <GlassButton
          material="clear"
          tint={0.04}
          size="lg"
          icon={backIcon}
          iconPosition="start"
          pull={false}
          className="portfolio-page__back"
          aria-label="Вернуться к меню"
          onClick={onBack}
        >
          назад
        </GlassButton>
        <span className="portfolio-page__counter" aria-hidden="true">
          <span className="portfolio-page__counter-value">{String(index + 1).padStart(2, '0')}</span>
          <span> / {String(COUNT).padStart(2, '0')}</span>
        </span>
      </header>

      <main className={`portfolio-page__content${isProjects ? ' is-case' : ''}`}>
        <div className="portfolio-page__intro">
          <h1 className="portfolio-page__title">{section.label}</h1>
          <p className="portfolio-page__body">{section.body}</p>
        </div>

        {isProjects ? (
          <ProjectsCase />
        ) : (
          <div className="portfolio-page__slots" aria-hidden="true">
            <div className="portfolio-slot portfolio-slot--wide">
              <span className="portfolio-slot__line portfolio-slot__line--short" />
              <span className="portfolio-slot__line portfolio-slot__line--title" />
              <span className="portfolio-slot__line" />
            </div>
            <div className="portfolio-slot">
              <span className="portfolio-slot__orb" />
              <span className="portfolio-slot__line portfolio-slot__line--short" />
              <span className="portfolio-slot__line" />
            </div>
            <div className="portfolio-slot">
              <span className="portfolio-slot__line portfolio-slot__line--title" />
              <span className="portfolio-slot__line" />
              <span className="portfolio-slot__line portfolio-slot__line--short" />
            </div>
          </div>
        )}
      </main>
    </div>
  )
}
