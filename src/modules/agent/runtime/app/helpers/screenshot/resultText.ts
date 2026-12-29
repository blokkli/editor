import { screenLeft, screensPerSheet } from './sheet'
import type { Device, Sheet } from './sheet'

// What a screenshot shows, as the text that the model reads after its
// pictures. The pictures are named by their place ("Picture 1"), as the
// server names them when it sends them.

/** The paragraphs of a screen that the text lists at most. */
const MAX_PARAGRAPHS = 30

export type ScreenshotsTextOptions = {
  /** The type of a paragraph of the page. None for one it doesn't have. */
  bundleOf: (uuid: string) => string | undefined
  /** The paragraph that was asked for. */
  paragraph?: string
  /** How many screens were asked for. */
  screens?: number
  /** How many screens were skipped. */
  skip?: number
  /**
   * The devices that no picture was taken on, each with the reason. Without
   * one: the time ran out.
   */
  notTaken: { device: Device; reason?: string }[]
}

const plural = (count: number, one: string, many: string) =>
  `${count} ${count === 1 ? one : many}`

function sheetText(
  sheet: Sheet,
  index: number,
  options: ScreenshotsTextOptions,
): string {
  const { device, screens, first } = sheet
  const last = first + screens.length - 1
  const total = Math.ceil(sheet.pageHeight / device.height)
  const lines = [
    `Picture ${index + 1}: ${device.name}, a window of ${device.width} × ${device.height} px. ` +
      (screens.length > 1
        ? `Screens ${first} to ${last}, side by side from left to right, each one window further down the page than the one before it.`
        : `Screen ${first}.`) +
      ` At this width the page is ${sheet.pageHeight} px tall: ${total === 1 ? '1 screen' : `${total} screens from its top`}.`,
  ]

  screens.forEach((screen, at) => {
    const where = [`page scrolled to ${screen.scrollY} px`]
    if (screens.length > 1) {
      where.push(`on the picture from x ${screenLeft(device, at)}`)
    }
    if (screen.repeated) {
      where.push(
        `the page ends in it, so its upper ${screen.repeated} px show again what screen ${first + at - 1} ends with`,
      )
    }
    const paragraphs = screen.paragraphs
      .flatMap((paragraph) => {
        const bundle = options.bundleOf(paragraph.uuid)
        if (!bundle) return []
        const mark =
          paragraph.uuid !== options.paragraph
            ? ''
            : paragraph.hidden
              ? ' (the one asked for, not drawn here, as it is hidden or fully transparent)'
              : ' (the one asked for)'
        return [
          `  - ${bundle} ${paragraph.uuid}${mark}: y ${paragraph.top} to ${paragraph.bottom}, x ${paragraph.left} to ${paragraph.right}`,
        ]
      })
      .slice(0, MAX_PARAGRAPHS)
    lines.push(
      `Screen ${first + at} (${where.join('; ')}), its paragraphs with where they are in the screen:`,
      ...(paragraphs.length ? paragraphs : ['  - none']),
    )
  })

  // More screens than the picture has: of the paragraph, or asked for.
  const max = screensPerSheet(device)
  if (sheet.paragraphScreens && sheet.paragraphScreens > last) {
    lines.push(
      `The paragraph asked for takes ${sheet.paragraphScreens} screens of a ${device.name}. This picture has ${first} to ${last}: \`skip: ${last}\` shows the next ones.`,
    )
  } else if (
    options.screens &&
    options.screens > max &&
    screens.length === max &&
    // The page goes on below the picture's last screen.
    screens.at(-1)!.scrollY + device.height < sheet.pageHeight
  ) {
    lines.push(
      `A picture holds ${max} screens of a ${device.name}: \`skip: ${last}\` shows the next ones.`,
    )
  }

  if (sheet.overflowWidth) {
    lines.push(
      `Measured: the page's content is ${sheet.overflowWidth} px wide, wider than the window. Visitors can scroll sideways.`,
    )
  }

  const { images, frames } = sheet.undrawn
  const undrawn = [
    ...(images ? [plural(images, 'image', 'images')] : []),
    ...(frames ? [plural(frames, 'embedded frame', 'embedded frames')] : []),
  ]
  if (undrawn.length) {
    lines.push(
      `Not in the picture: ${undrawn.join(' and ')} from another server. ${images + frames === 1 ? 'It is' : 'They are'} blank here, not for visitors.`,
    )
  }
  return lines.join('\n')
}

/** The text of a call's screenshots: a part for each picture. */
export function screenshotsText(
  sheets: Sheet[],
  options: ScreenshotsTextOptions,
): string {
  const parts = sheets.map((sheet, index) => sheetText(sheet, index, options))
  for (const { device, reason } of options.notTaken) {
    if (reason) parts.push(`No picture on a ${device.name}: ${reason}`)
  }
  const late = options.notTaken.filter(({ reason }) => !reason)
  if (late.length) {
    parts.push(
      `No picture on: ${late.map(({ device }) => device.name).join(', ')}. The page took too long to draw. Call again for them alone.`,
    )
  }
  return parts.join('\n\n')
}
