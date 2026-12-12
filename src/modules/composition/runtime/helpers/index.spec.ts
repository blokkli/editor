import { describe, it, expect } from 'vitest'
import { getSiteClasses } from './index'

describe('getSiteClasses', () => {
  it('keeps the names markup takes, with their modifiers', () => {
    expect(
      getSiteClasses({
        breakpoints: {},
        groups: {},
        classes: {
          button: {
            description: 'A call to action.',
            modifiers: { 'is-secondary': 'Outlined.', 'hover:x': 'No.' },
          },
          'md:flex': { description: 'A Tailwind variant.' },
          'bk-panel': { description: "The editor's." },
          'w-1/2': { description: 'A fraction.' },
        },
      }),
    ).toEqual({
      button: {
        description: 'A call to action.',
        modifiers: { 'is-secondary': 'Outlined.' },
      },
    })
  })

  it('is empty without classes', () => {
    expect(getSiteClasses({ breakpoints: {}, groups: {} })).toEqual({})
  })
})
