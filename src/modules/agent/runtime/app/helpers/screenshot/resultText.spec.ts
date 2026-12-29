import { describe, expect, it } from 'vitest'
import { screenshotsText } from './resultText'
import { DEVICES } from './sheet'
import type { Sheet } from './sheet'

const { phone, tablet, desktop } = DEVICES

const bundles: Record<string, string> = { a: 'title', b: 'table', c: 'text' }
const bundleOf = (uuid: string) => bundles[uuid]
const box = (uuid: string, top: number, bottom: number) => ({
  uuid,
  top,
  bottom,
  left: 16,
  right: 374,
})

const sheet = (values: Partial<Sheet> = {}): Sheet => ({
  device: phone,
  first: 1,
  screens: [
    { scrollY: 0, paragraphs: [box('a', 80, 140), box('b', 160, 844)] },
  ],
  pageHeight: 3000,
  undrawn: { images: 0, frames: 0 },
  ...values,
})

const text = (
  sheets: Sheet[],
  options: Partial<Parameters<typeof screenshotsText>[1]> = {},
) => screenshotsText(sheets, { bundleOf, notTaken: [], ...options })

describe('the text of a screenshot', () => {
  it('says what a picture of one screen shows', () => {
    expect(text([sheet()], { paragraph: 'b' })).toBe(
      [
        'Picture 1: phone, a window of 390 × 844 px. Screen 1. At this width the page is 3000 px tall: 4 screens from its top.',
        'Screen 1 (page scrolled to 0 px), its paragraphs with where they are in the screen:',
        '  - title a: y 80 to 140, x 16 to 374',
        '  - table b (the one asked for): y 160 to 844, x 16 to 374',
      ].join('\n'),
    )
  })

  // A screen lists what it shows. The one asked for is listed either way:
  // the picture was taken at its place.
  it("says that the paragraph asked for isn't drawn", () => {
    const result = text(
      [
        sheet({
          screens: [
            {
              scrollY: 0,
              paragraphs: [
                box('a', 80, 140),
                { ...box('b', 160, 844), hidden: true },
              ],
            },
          ],
        }),
      ],
      { paragraph: 'b' },
    )
    expect(result).toContain(
      '  - table b (the one asked for, not drawn here, as it is hidden or fully transparent): y 160 to 844, x 16 to 374',
    )
  })

  it('says that a page is no taller than the window', () => {
    expect(
      text([
        sheet({ pageHeight: 844, screens: [{ scrollY: 0, paragraphs: [] }] }),
      ]),
    ).toBe(
      [
        'Picture 1: phone, a window of 390 × 844 px. Screen 1. At this width the page is 844 px tall: 1 screen.',
        'Screen 1 (page scrolled to 0 px), its paragraphs with where they are in the screen:',
        '  - none',
      ].join('\n'),
    )
  })

  it('says where each screen of a sheet is, on the picture and on the page', () => {
    const result = text([
      sheet({
        device: desktop,
        first: 3,
        pageHeight: 4000,
        screens: [
          { scrollY: 1800, paragraphs: [box('a', 0, 900)] },
          { scrollY: 2700, paragraphs: [] },
        ],
      }),
    ])
    expect(result).toBe(
      [
        'Picture 1: desktop, a window of 1280 × 900 px. Screens 3 to 4, side by side from left to right, each one window further down the page than the one before it. At this width the page is 4000 px tall: 5 screens from its top.',
        'Screen 3 (page scrolled to 1800 px; on the picture from x 0), its paragraphs with where they are in the screen:',
        '  - title a: y 0 to 900, x 16 to 374',
        'Screen 4 (page scrolled to 2700 px; on the picture from x 1292), its paragraphs with where they are in the screen:',
        '  - none',
      ].join('\n'),
    )
  })

  // The browser can't scroll past the page's end: the last screen then
  // starts earlier than one window after the one before.
  it('says how much a screen at the end of the page repeats', () => {
    const result = text([
      sheet({
        pageHeight: 2000,
        screens: [
          { scrollY: 0, paragraphs: [] },
          { scrollY: 844, paragraphs: [] },
          { scrollY: 1156, paragraphs: [], repeated: 532 },
        ],
      }),
    ])
    expect(result).toContain(
      'Screen 2 (page scrolled to 844 px; on the picture from x 402), its',
    )
    expect(result).toContain(
      'Screen 3 (page scrolled to 1156 px; on the picture from x 804; the page ends in it, so its upper 532 px show again what screen 2 ends with), its',
    )
  })

  // With `skip`, the screen before it is in no picture of this call.
  it('says it of a first screen that was skipped to, too', () => {
    expect(
      text([
        sheet({
          first: 2,
          pageHeight: 1387,
          screens: [{ scrollY: 543, paragraphs: [], repeated: 301 }],
        }),
      ]),
    ).toContain(
      'Screen 2 (page scrolled to 543 px; the page ends in it, so its upper 301 px show again what screen 1 ends with), its',
    )
  })

  it('leaves out a paragraph that the editor does not know', () => {
    const result = text([
      sheet({
        screens: [{ scrollY: 0, paragraphs: [box('x', 0, 100)] }],
      }),
    ])
    expect(result).toContain('  - none')
    expect(result).not.toContain(' x:')
  })

  it('numbers the pictures as the model gets them', () => {
    const result = text([sheet(), sheet({ device: tablet })])
    expect(result.split('\n\n').map((part) => part.slice(0, 17))).toEqual([
      'Picture 1: phone,',
      'Picture 2: tablet',
    ])
  })

  it('says what was measured', () => {
    expect(text([sheet({ overflowWidth: 620 })])).toContain(
      "Measured: the page's content is 620 px wide, wider than the window. Visitors can scroll sideways.",
    )
    expect(text([sheet()])).not.toContain('Measured')
  })

  it('says in one line what the picture leaves blank', () => {
    const line = (images: number, frames: number) =>
      text([sheet({ undrawn: { images, frames } })])
        .split('\n')
        .find((l) => l.startsWith('Not in the picture'))
    expect(line(0, 0)).toBeUndefined()
    expect(line(1, 0)).toBe(
      'Not in the picture: 1 image from another server. It is blank here, not for visitors.',
    )
    expect(line(3, 0)).toBe(
      'Not in the picture: 3 images from another server. They are blank here, not for visitors.',
    )
    expect(line(0, 1)).toBe(
      'Not in the picture: 1 embedded frame from another server. It is blank here, not for visitors.',
    )
    expect(line(2, 1)).toBe(
      'Not in the picture: 2 images and 1 embedded frame from another server. They are blank here, not for visitors.',
    )
  })

  describe('of more screens than a picture holds', () => {
    it('says how tall the paragraph is, and how to see the rest', () => {
      const six = Array.from({ length: 6 }, (_, index) => ({
        scrollY: 920 + index * 844,
        paragraphs: [box('b', 0, 844)],
      }))
      expect(
        text([sheet({ screens: six, paragraphScreens: 9 })], {
          paragraph: 'b',
        }),
      ).toContain(
        'The paragraph asked for takes 9 screens of a phone. This picture has 1 to 6: `skip: 6` shows the next ones.',
      )
      // The next call's picture has the rest.
      expect(
        text(
          [
            sheet({
              first: 7,
              screens: six.slice(0, 3),
              paragraphScreens: 9,
            }),
          ],
          { paragraph: 'b', skip: 6 },
        ),
      ).not.toContain('takes 9 screens')
    })

    it('says how many screens a picture holds when more were asked for', () => {
      const two = [
        { scrollY: 0, paragraphs: [] },
        { scrollY: 900, paragraphs: [] },
      ]
      expect(
        text([sheet({ device: desktop, screens: two })], { screens: 4 }),
      ).toContain(
        'A picture holds 2 screens of a desktop: `skip: 2` shows the next ones.',
      )
      expect(
        text([sheet({ device: desktop, screens: two })], { screens: 2 }),
      ).not.toContain('A picture holds')
      // The page ended before the picture was full.
      expect(
        text([sheet({ device: desktop, screens: two.slice(0, 1) })], {
          screens: 4,
        }),
      ).not.toContain('A picture holds')
      // The page ends with the picture's last screen: nothing follows.
      expect(
        text([sheet({ device: desktop, screens: two, pageHeight: 1800 })], {
          screens: 4,
        }),
      ).not.toContain('A picture holds')
    })
  })

  it('names the devices that it took no picture on', () => {
    expect(
      text([sheet()], { notTaken: [{ device: tablet }, { device: desktop }] }),
    ).toContain(
      'No picture on: tablet, desktop. The page took too long to draw. Call again for them alone.',
    )
  })

  // A paragraph that the page hides at one width has a picture at the other.
  it('says why a device has no picture when the others have one', () => {
    const parts = text([sheet()], {
      notTaken: [
        {
          device: desktop,
          reason:
            'The page ends before that: at this width it is 900 px tall, 1 screen.',
        },
        { device: tablet },
      ],
    }).split('\n\n')
    expect(parts.slice(1)).toEqual([
      'No picture on a desktop: The page ends before that: at this width it is 900 px tall, 1 screen.',
      'No picture on: tablet. The page took too long to draw. Call again for them alone.',
    ])
  })
})
