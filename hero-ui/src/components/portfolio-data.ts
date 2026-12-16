export type SectionId = 'about' | 'projects' | 'background' | 'stack'

export type Section = {
  id: SectionId
  label: string
  body: string
}

export const SECTIONS: Section[] = [
  {
    id: 'about',
    label: 'о себе',
    body: 'Я занимаюсь интерфейсами на стыке дизайна и кода. Люблю, когда страница отвечает на движение, говорит простым языком и не тормозит.',
  },
  {
    id: 'projects',
    label: 'проекты',
    body: 'Сайты, промо-страницы и продуктовые интерфейсы. Здесь — избранные работы с задачами, решениями и результатом.',
  },
  {
    id: 'background',
    label: 'бэграунд',
    body: 'Продуктовый дизайн и фронтенд: от исследования и прототипа до вёрстки и запуска. Работал с небольшими и большими командами.',
  },
  {
    id: 'stack',
    label: 'Стэк',
    body: 'React, TypeScript, Vite, Tailwind, three.js, GSAP и Blender. Для 3D-сцен и анимаций — WebGL и шейдеры.',
  },
]

export const COUNT = SECTIONS.length
