import type { Page } from 'playwright-core'

/**
 * Texts for the English readability analyzer. Each has the 15 words that it
 * needs for a score.
 */

/** A text that the analyzer finds easy to read. */
export const EASY_TEXT =
  'The town hall is open every day. You can come in and ask us for help. We are glad to see you.'

/** A text that the analyzer finds hard to read. */
export const HARD_TEXT =
  'The municipal administration subsequently determined that the comprehensive implementation of the aforementioned infrastructural modernisation necessitates considerable supplementary appropriations, notwithstanding previously communicated budgetary limitations.'

/** Sets a field of the page itself (its title, its lead) through the adapter. */
export async function setPageFieldValue(
  page: Page,
  fieldName: string,
  fieldValue: string,
): Promise<void> {
  await page.evaluate(
    ({ fieldName, fieldValue }) => {
      const app = window.__BLOKKLI__!.app!
      return app.state.mutateWithLoadingState(() =>
        app.adapter.updateEntityFieldValue!({ fieldName, fieldValue }),
      )
    },
    { fieldName, fieldValue },
  )
}
