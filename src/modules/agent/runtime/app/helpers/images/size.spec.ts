import { describe, expect, it } from 'vitest'
import { fittedSize } from './size'

describe('fittedSize', () => {
  it('keeps an image that fits', () => {
    expect(fittedSize({ width: 2576, height: 1200 })).toEqual({
      width: 2576,
      height: 1200,
    })
    expect(fittedSize({ width: 16, height: 16 })).toEqual({
      width: 16,
      height: 16,
    })
  })

  it('scales by the longer edge, whichever it is', () => {
    expect(fittedSize({ width: 3000, height: 1500 })).toEqual({
      width: 2576,
      height: 1288,
    })
    expect(fittedSize({ width: 1500, height: 3000 })).toEqual({
      width: 1288,
      height: 2576,
    })
  })

  it('leaves whole pixels, at least one', () => {
    expect(fittedSize({ width: 4001, height: 2999 })).toEqual({
      width: 2576,
      height: 1931,
    })
    expect(fittedSize({ width: 9000, height: 1 })).toEqual({
      width: 2576,
      height: 1,
    })
  })
})
