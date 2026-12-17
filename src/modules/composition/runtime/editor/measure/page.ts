// The page the editor measures compositions on: the entity's own page in the
// measuring mode (`?blokkliMeasure=<uuid>`), in a frame of the editor's page,
// opened once and kept while the editor is open. The page renders as visitors
// see it (its layout, its fonts, its language), and its window takes whatever
// width the editor gives the frame.

import type { MeasureApi } from '#blokkli/types/measure'

/** How long the page may take to load: the first, in a dev server, is slow. */
const LOAD_TIMEOUT = 20_000

export type MeasurePage = {
  url: string
  frame: HTMLIFrameElement
  /** Once the page is in the measuring mode; rejects when it doesn't load. */
  api: Promise<MeasureApi>
}

let current: MeasurePage | null = null

/** The editor's page in the measuring mode: its path, its language. */
function measureUrl(entityUuid: string): string {
  const url = new URL(window.location.href)
  url.searchParams.delete('blokkliEditing')
  url.searchParams.set('blokkliMeasure', entityUuid)
  return url.pathname + url.search
}

function waitForApi(frame: HTMLIFrameElement): Promise<MeasureApi> {
  const started = Date.now()
  return new Promise((resolve, reject) => {
    const check = () => {
      if (!frame.isConnected) {
        reject(new Error('The measuring page was closed.'))
        return
      }
      const api = frame.contentWindow?.__blokkliMeasure
      if (api) {
        resolve(api)
      } else if (Date.now() - started > LOAD_TIMEOUT) {
        reject(
          new Error(`The page didn't load within ${LOAD_TIMEOUT / 1000} s.`),
        )
      } else {
        setTimeout(check, 50)
      }
    }
    check()
  })
}

/**
 * The measuring page, opened once: again when the editor's page is another
 * (another language), or when it didn't load. Off-screen, never `display:
 * none` (that would leave it without a layout), and out of reach of the
 * keyboard and screen readers.
 */
export function openMeasurePage(entityUuid: string): MeasurePage {
  const url = measureUrl(entityUuid)
  if (current?.url === url) return current
  closeMeasurePage()

  const frame = document.createElement('iframe')
  frame.setAttribute('aria-hidden', 'true')
  frame.tabIndex = -1
  frame.inert = true
  for (const [property, value] of Object.entries({
    position: 'fixed',
    left: '-10000px',
    top: '0',
    width: '1280px',
    height: '900px',
    border: '0',
    'pointer-events': 'none',
  })) {
    frame.style.setProperty(property, value)
  }
  frame.src = url
  document.body.append(frame)

  const page: MeasurePage = { url, frame, api: waitForApi(frame) }
  page.api.catch(() => {
    if (current === page) closeMeasurePage()
  })
  current = page
  return page
}

/** Removes the measuring page: when the editor closes. */
export function closeMeasurePage() {
  current?.frame.remove()
  current = null
}
