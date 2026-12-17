import { describe, expect, it } from 'vitest'
import { measureTexts } from './texts'

const sanitize = (html: string) => `[sanitized]${html}`

describe('measureTexts', () => {
  it('hands over a plain text as its words', () => {
    expect(
      measureTexts({ title: 'plain' }, { title: '<b>Title</b>' }, sanitize),
    ).toEqual([{ key: 'title', value: '<b>Title</b>' }])
  })

  it('hands over a markup text only sanitized', () => {
    expect(
      measureTexts(
        { intro: 'markup' },
        { intro: '<p>Hi<img src=x onerror=alert(1)></p>' },
        sanitize,
      ),
    ).toEqual([
      {
        key: 'intro',
        value: '<p>Hi<img src=x onerror=alert(1)></p>',
        processed: '[sanitized]<p>Hi<img src=x onerror=alert(1)></p>',
      },
    ])
  })

  it('hands over the texts the source refers to, a missing one empty', () => {
    expect(
      measureTexts(
        { title: 'plain', lead: 'markup' },
        { title: 'Title', dropped: 'Not referred to' },
        sanitize,
      ),
    ).toEqual([
      { key: 'title', value: 'Title' },
      { key: 'lead', value: '', processed: '[sanitized]' },
    ])
  })

  it('reads no text from the prototype', () => {
    expect(
      measureTexts({ constructor: 'plain' as const }, {}, sanitize),
    ).toEqual([{ key: 'constructor', value: '' }])
  })
})
