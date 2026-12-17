import type { Locator } from 'playwright-core'

// The table of a block's texts in its overlay: a composition's (Edit opens
// its complex option) or a fragment's (Edit opens "fragment-texts").

/** A text's row in the table. */
export function blockText(overlay: Locator, key: string): Locator {
  return overlay.locator(`[data-test="block-text-${key}"]`)
}

/** The input of a plain text in the table. */
export function blockTextInput(overlay: Locator, key: string): Locator {
  return blockText(overlay, key).locator('[data-test="block-text-input"]')
}

/**
 * The keys of the table's rows, in their order; with an attribute, those
 * whose rows have it set to `true` (`data-test-outdated`, …).
 */
export function blockTextKeys(
  overlay: Locator,
  attribute?: string,
): Promise<string[]> {
  return overlay
    .locator(
      attribute
        ? `[data-test-text-key][${attribute}="true"]`
        : '[data-test-text-key]',
    )
    .evaluateAll((rows) =>
      rows.map((row) => row.getAttribute('data-test-text-key')!),
    )
}
