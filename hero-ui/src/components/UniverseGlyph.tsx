import type { CSSProperties } from 'react'
import type { SectionId } from './portfolio-data'

/**
 * Pixel glyphs: one 8×8 pixel “world” mark per section, matching the pixel
 * idea for section universes without loading any raster assets. They are pure
 * CSS blocks (crisp at any DPR) and take their colours from the section palette.
 */
const GLYPHS: Record<SectionId, string[]> = {
  // About: a quiet pixel sparkle.
  about: [
    '........',
    '...bb...',
    '..bbbb..',
    '.bbabbb.',
    '.bbbbbb.',
    '..bbbb..',
    '...bb...',
    '........',
  ],
  // Projects: a pixel blueprint window.
  projects: [
    '........',
    '.bbbbbb.',
    '.b....b.',
    '.b.aa.b.',
    '.b.aa.b.',
    '.b....b.',
    '.bbbbbb.',
    '........',
  ],
  // Background: pixel steps from research to launch.
  background: [
    '........',
    '......bb',
    '.....bbb',
    '....bbbb',
    '...bbbbb',
    '..bbbbbb',
    '.bbaaaab',
    '........',
  ],
  // Stack: stacked pixel blocks.
  stack: [
    '........',
    '..bbbbbb',
    '........',
    '.aaaaaa.',
    '........',
    '..bbbbbb',
    '........',
    '........',
  ],
  // Blog: a pixel live-signal / notebook mark.
  blog: [
    '........',
    '...aa...',
    '..a..a..',
    '.a.bb.a.',
    '.a.bb.a.',
    '..a..a..',
    '...aa...',
    '........',
  ],
}

export function UniverseGlyph({ id, className = '' }: { id: SectionId; className?: string }) {
  const rows = GLYPHS[id]
  const cells = rows.flatMap((row, y) =>
    [...row].map((cell, x) => (cell === '.' ? null : (
      <i key={`${x}-${y}`} data-tone={cell} style={{ '--x': x, '--y': y } as CSSProperties} />
    ))),
  )
  return (
    <span
      className={`universe-glyph universe-glyph--${id}${className ? ` ${className}` : ''}`}
      aria-hidden="true"
    >
      {cells}
    </span>
  )
}
