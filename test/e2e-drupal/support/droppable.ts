import type { Locator, Page } from 'playwright-core'

// The dialog of a field that references several items (droppable-field-edit).

/** The dialog's list. */
export function droppableList(page: Page): Locator {
  return page.locator('[data-test="droppable-field-edit-list"]')
}

/** The IDs of the items that the dialog lists, in their order. */
export function listedIds(page: Page): Promise<(string | null)[]> {
  return droppableList(page)
    .locator('[data-test="droppable-field-edit-item"]')
    .evaluateAll((items) =>
      items.map((item) => item.getAttribute('data-test-id')),
    )
}
