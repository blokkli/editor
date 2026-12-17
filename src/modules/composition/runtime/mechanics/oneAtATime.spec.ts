import { describe, expect, test } from 'vitest'
import { initialIndex, keyTarget } from './oneAtATime'

describe('initialIndex', () => {
  test('the item of the value, or the first', () => {
    expect(initialIndex(['fri', 'sat', 'sun'], 'sat')).toBe(1)
    expect(initialIndex(['fri', 'sat', 'sun'], 'mon')).toBe(0)
    expect(initialIndex(['fri', 'sat', 'sun'], undefined)).toBe(0)
  })
})

describe('keyTarget', () => {
  test('arrows, Home and End', () => {
    const loop = { loop: true }
    expect(keyTarget(0, 3, 'ArrowRight', loop)).toBe(1)
    expect(keyTarget(1, 3, 'ArrowLeft', loop)).toBe(0)
    expect(keyTarget(1, 3, 'Home', loop)).toBe(0)
    expect(keyTarget(0, 3, 'End', loop)).toBe(2)
    expect(keyTarget(0, 3, 'Enter', loop)).toBeNull()
    expect(keyTarget(0, 0, 'ArrowRight', loop)).toBeNull()
  })

  test('the ends wrap with loop, and stop without it', () => {
    expect(keyTarget(2, 3, 'ArrowRight', { loop: true })).toBe(0)
    expect(keyTarget(0, 3, 'ArrowLeft', { loop: true })).toBe(2)
    expect(keyTarget(2, 3, 'ArrowRight', { loop: false })).toBe(2)
    expect(keyTarget(0, 3, 'ArrowLeft', { loop: false })).toBe(0)
  })

  test('up and down move only with both arrows', () => {
    expect(keyTarget(0, 3, 'ArrowDown', { loop: true })).toBeNull()
    expect(keyTarget(0, 3, 'ArrowDown', { loop: true, arrows: 'both' })).toBe(1)
    expect(keyTarget(0, 3, 'ArrowUp', { loop: true, arrows: 'both' })).toBe(2)
  })

  test('the arrows swap from right to left', () => {
    const rtl = { loop: false, rtl: true }
    expect(keyTarget(0, 3, 'ArrowLeft', rtl)).toBe(1)
    expect(keyTarget(1, 3, 'ArrowRight', rtl)).toBe(0)
  })
})
