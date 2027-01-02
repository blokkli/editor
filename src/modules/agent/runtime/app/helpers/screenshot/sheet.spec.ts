import { describe, expect, it } from 'vitest'
import { MAX_EDGE } from '../images/size'
import {
  DEVICES,
  paragraphPlace,
  partInScreen,
  screenCount,
  screenLeft,
  screensPerSheet,
  sheetSize,
} from './sheet'

const { phone, tablet, desktop } = DEVICES

describe('a sheet of screens', () => {
  it('has as many screens as fit in the edge that the models take', () => {
    expect(screensPerSheet(phone)).toBe(6)
    expect(screensPerSheet(tablet)).toBe(3)
    expect(screensPerSheet(desktop)).toBe(2)
    for (const device of [phone, tablet, desktop]) {
      const full = sheetSize(device, screensPerSheet(device))
      expect(full.width).toBeLessThanOrEqual(MAX_EDGE)
      expect(full.height).toBeLessThanOrEqual(MAX_EDGE)
      // One more wouldn't.
      expect(
        sheetSize(device, screensPerSheet(device) + 1).width,
      ).toBeGreaterThan(MAX_EDGE)
    }
  })

  it('is the screens side by side, with a gutter between two', () => {
    expect(sheetSize(phone, 1)).toEqual({ width: 390, height: 844 })
    expect(sheetSize(phone, 6)).toEqual({ width: 2400, height: 844 })
    expect(sheetSize(tablet, 3)).toEqual({ width: 2328, height: 1024 })
    expect(sheetSize(desktop, 2)).toEqual({ width: 2572, height: 900 })
    expect([0, 1, 2].map((index) => screenLeft(phone, index))).toEqual([
      0, 402, 804,
    ])
  })
})

describe('the screenshot of a paragraph', () => {
  it('starts a little above it, and has all of it', () => {
    // 80 px of the page above stay in view.
    expect(paragraphPlace(phone, 1000, 300)).toEqual({ start: 920, screens: 1 })
    // 80 + 764 is one window, one px more is two.
    expect(paragraphPlace(phone, 1000, 764).screens).toBe(1)
    expect(paragraphPlace(phone, 1000, 765).screens).toBe(2)
    expect(paragraphPlace(desktop, 1000, 5000)).toEqual({
      start: 920,
      screens: 6,
    })
  })

  it('starts at the top of the page for a paragraph near it', () => {
    expect(paragraphPlace(phone, 30, 300)).toEqual({ start: 0, screens: 1 })
    expect(paragraphPlace(phone, 0, 844).screens).toBe(1)
    expect(paragraphPlace(phone, 30.4, 844).screens).toBe(2)
  })
})

describe('how many screens a screenshot takes', () => {
  it('is one without a paragraph, or what was asked for', () => {
    expect(screenCount(phone, { skip: 0 })).toBe(1)
    expect(screenCount(phone, { skip: 3 })).toBe(1)
    expect(screenCount(phone, { skip: 0, screens: 4 })).toBe(4)
  })

  it('is never more than a picture holds', () => {
    expect(screenCount(phone, { skip: 0, screens: 9 })).toBe(6)
    expect(screenCount(desktop, { skip: 0, screens: 5 })).toBe(2)
    expect(screenCount(phone, { skip: 0, paragraphScreens: 8 })).toBe(6)
  })

  it('is as many as show all of the paragraph', () => {
    expect(screenCount(phone, { skip: 0, paragraphScreens: 3 })).toBe(3)
    expect(screenCount(tablet, { skip: 0, paragraphScreens: 1 })).toBe(1)
  })

  // The next call for a long paragraph: not the screens below it too.
  it('is what is left of the paragraph after the skipped screens', () => {
    expect(screenCount(phone, { skip: 6, paragraphScreens: 8 })).toBe(2)
    expect(screenCount(phone, { skip: 2, paragraphScreens: 3 })).toBe(1)
    // Past its end: the screen that follows it.
    expect(screenCount(phone, { skip: 9, paragraphScreens: 8 })).toBe(1)
  })

  it('is what was asked for, whatever the paragraph takes', () => {
    expect(
      screenCount(phone, { skip: 6, screens: 3, paragraphScreens: 8 }),
    ).toBe(3)
  })
})

describe("a paragraph's part of a screen", () => {
  it('is its box where the window has all of it', () => {
    expect(
      partInScreen(phone, { top: 80, bottom: 400, left: 16, right: 374 }),
    ).toEqual({ top: 80, bottom: 400, left: 16, right: 374 })
  })

  it('ends at the window for a box that goes on beyond it', () => {
    expect(
      partInScreen(phone, { top: -300, bottom: 2000, left: -10, right: 500 }),
    ).toEqual({ top: 0, bottom: 844, left: 0, right: 390 })
    expect(
      partInScreen(phone, {
        top: 80.4,
        bottom: 399.6,
        left: 15.5,
        right: 374.4,
      }),
    ).toEqual({ top: 80, bottom: 400, left: 16, right: 374 })
  })

  it('is nothing above or below the window, or with a sliver in it', () => {
    expect(
      partInScreen(phone, { top: -500, bottom: -20, left: 0, right: 390 }),
    ).toBeNull()
    expect(
      partInScreen(phone, { top: 900, bottom: 1200, left: 0, right: 390 }),
    ).toBeNull()
    expect(
      partInScreen(phone, { top: 835, bottom: 1200, left: 0, right: 390 }),
    ).toBeNull()
  })

  // The next slide of a carousel: at the screen's height, but not in it.
  it('is nothing beside the window', () => {
    expect(
      partInScreen(phone, { top: 100, bottom: 500, left: 1300, right: 2500 }),
    ).toBeNull()
    expect(
      partInScreen(phone, { top: 100, bottom: 500, left: 390, right: 780 }),
    ).toBeNull()
    expect(
      partInScreen(phone, { top: 100, bottom: 500, left: -390, right: 0 }),
    ).toBeNull()
    // And nothing without a width.
    expect(
      partInScreen(phone, { top: 100, bottom: 500, left: 20, right: 20 }),
    ).toBeNull()
  })
})
