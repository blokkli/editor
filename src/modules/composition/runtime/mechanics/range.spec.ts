import { describe, it, expect } from 'vitest'
import { fraction, snap, startValue, visualValue } from './range'

describe('snap', () => {
  it('rounds to a step from min, a tie upwards', () => {
    expect(snap(1937.5, 1850, 2025, 25)).toBe(1950)
    expect(snap(1930, 1850, 2025, 25)).toBe(1925)
    expect(snap(0.25, 0, 1, 0.1)).toBe(0.3)
  })

  it('stays within min and the last step below max', () => {
    expect(snap(2030, 1850, 2030, 25)).toBe(2025)
    expect(snap(-5, 0, 100, 1)).toBe(0)
  })

  it('has no float noise, and a step of 1 for one that is not positive', () => {
    expect(snap(0.3, 0, 1, 0.1)).toBe(0.3)
    expect(snap(4.4, 0, 10, 0)).toBe(4)
  })

  it('is min on a scale without range', () => {
    expect(snap(5, 10, 10, 1)).toBe(10)
  })
})

describe('startValue', () => {
  it('is the middle without a value', () => {
    expect(startValue(0, 100, 1, undefined)).toBe(50)
    expect(startValue(1850, 2025, 25, undefined)).toBe(1950)
    expect(startValue(0, 100, 1, 30)).toBe(30)
  })
})

describe('fraction', () => {
  it('goes from 0 at min to 1 at max', () => {
    expect(fraction(1850, 1850, 2025)).toBe(0)
    expect(fraction(2025, 1850, 2025)).toBe(1)
    expect(fraction(1950, 1850, 2025)).toBe(0.5714)
  })

  it('is 0 on a scale without range', () => {
    expect(fraction(5, 5, 5)).toBe(0)
    expect(fraction(5, 10, 0)).toBe(0)
  })
})

describe('visualValue', () => {
  it('reads a place from 0 to 1, on the scale', () => {
    expect(visualValue('0.5714', 1850, 2025, 25)).toBe(1950)
    expect(visualValue(' 0', 1850, 2025, 25)).toBe(1850)
    expect(visualValue('1', 0, 100, 1)).toBe(100)
    expect(visualValue('.25', 0, 100, 1)).toBe(25)
  })

  it('is null for no value, another value, or one outside 0 to 1', () => {
    expect(visualValue('', 0, 100, 1)).toBeNull()
    expect(visualValue('1.5', 0, 100, 1)).toBeNull()
    expect(visualValue('-0.5', 0, 100, 1)).toBeNull()
    expect(visualValue('50%', 0, 100, 1)).toBeNull()
    expect(visualValue('calc(1 / 3)', 0, 100, 1)).toBeNull()
  })
})
