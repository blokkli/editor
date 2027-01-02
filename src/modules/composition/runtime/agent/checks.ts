import type { BlokkliApp } from '#blokkli/editor/types/app'
import { renderCycle } from '#blokkli/editor/helpers/vue'
import { runPageChecks } from '#blokkli/agent/app/helpers/pageChecks'
import type { Issue } from '#blokkli/agent/app/helpers/pageChecks/report'
import { headHasStyle } from '../helpers/headStyle'

/**
 * What the editor's checks flag in a composition as it renders: a write
 * returns it with its result (`issues`), as it returns the compiler's
 * warnings. Inside a composition the markup and the CSS are content, so axe
 * applies every rule there: a text's contrast, a control's name.
 */

/** How long a write waits for the composition to show what it stored. */
const SHOWN_TIMEOUT = 3000

/** A stored output, by what the page has once it shows it. */
export type WrittenOutput = {
  /** The source's version: its scope, which the renderer's wrapper names. */
  version: string
  /** Its CSS as the renderer puts it in the page's head while editing. */
  css: string
}

/**
 * Whether the composition shows this output, with its CSS. The renderer
 * verifies a new output's signature before it renders it, and its CSS reaches
 * the page's head after that: until then the page has the output before, or
 * the new markup without its styles.
 */
async function shown(
  app: BlokkliApp,
  uuid: string,
  output: WrittenOutput,
): Promise<boolean> {
  const selector = `[data-bkc="${CSS.escape(output.version)}"]`
  const deadline = performance.now() + SHOWN_TIMEOUT
  do {
    await renderCycle()
    const element = app.dom.registeredBlocks.value[uuid]
    if (
      (element?.matches(selector) || element?.querySelector(selector)) &&
      (!output.css || headHasStyle(output.css))
    ) {
      // Its texts are on the page with the next frame.
      await renderCycle()
      return true
    }
  } while (performance.now() < deadline)
  return false
}

/**
 * The findings a composition has before a write, by key: the write then
 * returns only what it brought. None when the checks can't run.
 */
export async function findingsBefore(
  app: BlokkliApp,
  uuid: string,
): Promise<Set<string>> {
  try {
    const checks = await runPageChecks(app, { uuids: [uuid] })
    return checks?.keys ?? new Set()
  } catch {
    return new Set()
  }
}

/**
 * A write's `after`: what the checks flag in the composition as it was saved,
 * without what they flagged before the write (`known`). Nothing when they flag
 * nothing, and when the composition doesn't show its new output in time.
 */
export function issuesAfter(
  app: BlokkliApp,
  uuid: string,
  output: WrittenOutput,
  known?: ReadonlySet<string>,
): () => Promise<{ issues: Issue[] } | undefined> {
  return async () => {
    if (!(await shown(app, uuid, output))) return
    const checks = await runPageChecks(app, { uuids: [uuid], known })
    const issues = checks?.report.issues ?? []
    return issues.length ? { issues } : undefined
  }
}
