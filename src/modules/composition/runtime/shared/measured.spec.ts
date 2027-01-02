import { describe, expect, it } from 'vitest'
import { MEASURED_FOR_LENGTH, measuredFor, readMeasured } from './measured'

const SIGNATURE = 'MEUCIQDx7hYQb3wO1Vf9nJkLmNoPqRsTuVwXyZaBcDeFgHiJkL'
const FOR = SIGNATURE.slice(0, MEASURED_FOR_LENGTH)

function measured(images: Record<string, unknown>, forValue: unknown = FOR) {
  return { for: forValue, images }
}

const HERO = {
  by: 'composition',
  top: 0,
  ranges: [
    { from: 0, width: [1, 0], ratio: 1.3333 },
    { from: 768, width: [1, 0], ratio: 1.7778 },
  ],
}

const PORTRAIT = {
  by: 'window',
  top: 100000,
  ranges: [
    { from: 0, width: [0.9, -48] },
    { from: 569, width: [0, 464] },
  ],
}

describe('readMeasured', () => {
  it('reads the images of the output it was measured with', () => {
    const result = readMeasured(
      measured({ hero: HERO, portrait: PORTRAIT }),
      SIGNATURE,
      ['hero', 'portrait', 'link'],
    )
    expect(result && Object.fromEntries(result)).toEqual({
      hero: HERO,
      portrait: PORTRAIT,
    })
  })

  it('names the output by the start of its signature', () => {
    expect(measuredFor(SIGNATURE)).toBe(FOR)
    expect(FOR).toHaveLength(22)
  })

  it('reads a range that is not shown, and one without a ratio', () => {
    const image = {
      by: 'composition',
      top: 12.5,
      ranges: [
        { from: 0, width: [0, 0] },
        { from: 640, width: [0.5, -12] },
      ],
    }
    expect(
      readMeasured(measured({ side: image }), SIGNATURE, ['side'])?.get('side'),
    ).toEqual(image)
  })

  it('reads a key that is a property of every object', () => {
    const result = readMeasured(measured({ constructor: HERO }), SIGNATURE, [
      'constructor',
    ])
    expect(result?.get('constructor')).toEqual(HERO)
  })

  it('keeps only what it knows of each image', () => {
    const result = readMeasured(
      measured({
        hero: {
          ...HERO,
          onload: 'alert(1)',
          ranges: [{ from: 0, width: [1, 0], style: 'x' }],
        },
      }),
      SIGNATURE,
      ['hero'],
    )
    expect(result?.get('hero')).toEqual({
      by: 'composition',
      top: 0,
      ranges: [{ from: 0, width: [1, 0] }],
    })
  })

  it('reads no images as none', () => {
    expect(readMeasured(measured({}), SIGNATURE, [])?.size).toBe(0)
  })

  it.each([
    ['nothing', undefined],
    ['a string', JSON.stringify(measured({ hero: HERO }))],
    ['no images', { for: FOR }],
    ['images in a list', { for: FOR, images: [HERO] }],
  ])('reads %s as no measurement', (_, value) => {
    expect(readMeasured(value, SIGNATURE, ['hero'])).toBeNull()
  })

  it('drops a measurement of another output', () => {
    expect(
      readMeasured(
        measured({ hero: HERO }, 'AAAAAAAAAAAAAAAAAAAAAA'),
        SIGNATURE,
        ['hero'],
      ),
    ).toBeNull()
    expect(
      readMeasured(measured({ hero: HERO }, null), SIGNATURE, ['hero']),
    ).toBeNull()
  })

  it.each([
    ['a key the tree does not place', { other: HERO }],
    ['__proto__', JSON.parse(`{"__proto__": ${JSON.stringify(HERO)}}`)],
    ['another kind of width', { hero: { ...HERO, by: 'page' } }],
    ['a negative top', { hero: { ...HERO, top: -1 } }],
    ['a top beyond any page', { hero: { ...HERO, top: 100001 } }],
    ['a top that is text', { hero: { ...HERO, top: '0' } }],
    ['no ranges', { hero: { ...HERO, ranges: [] } }],
    [
      'more than 8 ranges',
      {
        hero: {
          ...HERO,
          ranges: Array.from({ length: 9 }, (_, i) => ({
            from: i * 100,
            width: [1, 0],
          })),
        },
      },
    ],
    [
      'ranges out of order',
      {
        hero: {
          ...HERO,
          ranges: [
            { from: 768, width: [1, 0] },
            { from: 0, width: [1, 0] },
          ],
        },
      },
    ],
    [
      'two ranges from the same width',
      {
        hero: {
          ...HERO,
          ranges: [
            { from: 0, width: [1, 0] },
            { from: 0, width: [0.5, 0] },
          ],
        },
      },
    ],
    [
      'a range from beyond any window',
      { hero: { ...HERO, ranges: [{ from: 8193, width: [1, 0] }] } },
    ],
    [
      'a huge slope',
      { hero: { ...HERO, ranges: [{ from: 0, width: [1e9, 0] }] } },
    ],
    [
      'a negative slope',
      { hero: { ...HERO, ranges: [{ from: 0, width: [-1, 2000] }] } },
    ],
    [
      'a huge offset',
      { hero: { ...HERO, ranges: [{ from: 0, width: [0, 1e7] }] } },
    ],
    [
      'a width of three numbers',
      { hero: { ...HERO, ranges: [{ from: 0, width: [1, 0, 3] }] } },
    ],
    [
      'a width that is text',
      { hero: { ...HERO, ranges: [{ from: 0, width: ['1', '0'] }] } },
    ],
    [
      'a ratio too wide',
      { hero: { ...HERO, ranges: [{ from: 0, width: [1, 0], ratio: 11 }] } },
    ],
    [
      'a ratio too tall',
      {
        hero: { ...HERO, ranges: [{ from: 0, width: [1, 0], ratio: 0.09 }] },
      },
    ],
  ])('drops the whole measurement for %s', (_, images) => {
    expect(
      readMeasured(measured({ ...images, portrait: PORTRAIT }), SIGNATURE, [
        'hero',
        'portrait',
      ]),
    ).toBeNull()
  })
})
