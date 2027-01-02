import { MAX_EDGE } from '../images/size'
import type { Size } from '../images/size'

// A screenshot is a sheet of screens: the browser's window at one scroll
// position each, side by side, one window further down the page from left to
// right. Every screen is what a visitor sees at that position.

export type DeviceName = 'phone' | 'tablet' | 'desktop'

/** A window that a screenshot is taken in, in CSS px. */
export type Device = Size & { name: DeviceName }

export const DEVICES: Record<DeviceName, Device> = {
  phone: { name: 'phone', width: 390, height: 844 },
  tablet: { name: 'tablet', width: 768, height: 1024 },
  desktop: { name: 'desktop', width: 1280, height: 900 },
}

/** Between two screens of a sheet, in px. */
export const GUTTER = 12

/** How much of the page above a paragraph its screenshot shows, in px. */
export const ABOVE = 80

/** Less of a paragraph in a screen says nothing about it, in px. */
const SLIVER = 16

/** Where a paragraph is in a screen, in px: the part of it that the screen has. */
export type ScreenParagraph = {
  uuid: string
  top: number
  bottom: number
  left: number
  right: number
  /**
   * The page doesn't draw it. Only the paragraph that was asked for: a
   * screen lists no other that isn't drawn.
   */
  hidden?: true
}

export type Screen = {
  /** How far the page is scrolled, in px. */
  scrollY: number
  paragraphs: ScreenParagraph[]
  /**
   * How much of its top the screen before it has too, in px: the page ends
   * in this screen, and the browser doesn't scroll past the page's end.
   */
  repeated?: number
}

/** What a sheet shows, without its picture. */
export type Sheet = {
  device: Device
  /**
   * The number of its first screen. Screen 1 is where the screenshot starts
   * without `skip`: at the page's top, or at the paragraph asked for.
   */
  first: number
  screens: Screen[]
  /** How tall the page is at the device's width, in px. */
  pageHeight: number
  /** How wide the page's content is, if wider than the window. */
  overflowWidth?: number
  /** What is in the screens and not in the picture: from another origin. */
  undrawn: { images: number; frames: number }
  /** How many screens show all of the paragraph asked for. */
  paragraphScreens?: number
}

/**
 * How many screens of a device a sheet holds: as many as fit in the longest
 * edge that the models take without scaling the picture down.
 */
export function screensPerSheet(device: Device): number {
  return Math.max(1, Math.floor((MAX_EDGE + GUTTER) / (device.width + GUTTER)))
}

/** The size of a sheet of this many screens. */
export function sheetSize(device: Device, screens: number): Size {
  return {
    width: screens * device.width + (screens - 1) * GUTTER,
    height: device.height,
  }
}

/** Where a screen is on its sheet: its left edge. */
export function screenLeft(device: Device, index: number): number {
  return index * (device.width + GUTTER)
}

/**
 * How many screens a screenshot takes: those asked for, else what is left of
 * the paragraph after the skipped ones, else one. Never more than a sheet
 * holds.
 */
export function screenCount(
  device: Device,
  asked: {
    screens?: number
    skip: number
    /** How many screens show all of the paragraph asked for. */
    paragraphScreens?: number
  },
): number {
  const count =
    asked.screens ??
    (asked.paragraphScreens ? asked.paragraphScreens - asked.skip : 1)
  return Math.max(1, Math.min(count, screensPerSheet(device)))
}

/**
 * The part of a box that a screen has, in px. Null when it has none of it,
 * or a sliver: a box above, below or beside the window, as the next slide
 * of a carousel is.
 */
export function partInScreen(
  device: Device,
  box: { top: number; bottom: number; left: number; right: number },
): Pick<ScreenParagraph, 'top' | 'bottom' | 'left' | 'right'> | null {
  const top = Math.max(0, Math.round(box.top))
  const bottom = Math.min(device.height, Math.round(box.bottom))
  const left = Math.max(0, Math.round(box.left))
  const right = Math.min(device.width, Math.round(box.right))
  if (bottom - top < SLIVER || right - left < 1) return null
  return { top, bottom, left, right }
}

/**
 * Where the screenshot of a paragraph starts on the page, and how many
 * screens show all of it. `top` is the paragraph's place on the page.
 */
export function paragraphPlace(
  device: Device,
  top: number,
  height: number,
): { start: number; screens: number } {
  const start = Math.max(0, Math.round(top) - ABOVE)
  return {
    start,
    screens: Math.max(
      1,
      Math.ceil((Math.round(top) - start + height) / device.height),
    ),
  }
}
