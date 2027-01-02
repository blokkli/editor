import { setup } from '@nuxt/test-utils/e2e'
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'vitest'
import type { Locator, Page } from 'playwright-core'
import {
  doubleClick,
  nextFrames,
  pointAt,
  selectBlock,
} from '../../support/blocks'
import { commandIds } from '../../support/commands'
import { droppableList } from '../../support/droppable'
import {
  editableElement,
  editableOverlay,
  openEditableField,
  plaintextEditor,
  saveByClickAway,
} from '../../support/editable'
import { emitEvent } from '../../support/events'
import { itemActionDisabled } from '../../support/itemActions'
import { closeFormOverlay, formOverlay } from '../../support/overlays'
import { runComponentTool } from '../../support/agent'
import {
  resetSandbox,
  sandboxHost,
  seedUuid,
  workerSandbox,
} from '../../support/sandbox'
import { selectedUuids } from '../../support/selection'
import { editorPath, openEditor, withApp } from '../../support/session'
import { openSidebar } from '../../support/sidebar'

// The page "Field access" (content/nodes/field-access.yml), whose aside, right
// column and widget's title and media Tim may not edit.
const PAGE = seedUuid('node', 'field-access')
const ASIDE_TITLE = seedUuid('paragraph', 'field-access-aside-title')
const ASIDE_LINKS = seedUuid('paragraph', 'field-access-aside-links')
const ASIDE_LINK = seedUuid('paragraph', 'field-access-aside-link')
const COLUMNS = seedUuid('paragraph', 'field-access-columns')
const LEFT = seedUuid('paragraph', 'field-access-left')
const RIGHT = seedUuid('paragraph', 'field-access-right')
const WIDGET = seedUuid('paragraph', 'field-access-widget')

// The same blocks on the page "Field access control", for Anna.
const CONTROL_PAGE = seedUuid('node', 'field-access-control')
const CONTROL_ASIDE_TITLE = seedUuid(
  'paragraph',
  'field-access-control-aside-title',
)
const CONTROL_WIDGET = seedUuid('paragraph', 'field-access-control-widget')
const CONTROL_COLUMNS = seedUuid('paragraph', 'field-access-control-columns')

const RESTRICTED = '[data-test="item-actions-restricted"]'
const MOVE = '[data-test="interaction-move"]'
const LABEL = '[data-test="dragging-overlay-label"]'

/**
 * Whether a field has a drop target while a new link is dragged: a link may go
 * into the aside and both columns.
 *
 * The editor scrolls to the field's first drop target when asked
 * (`dragging:moveToDropTarget`), with the same targets that it draws, and does
 * nothing if the field has none. Ends the drag.
 */
async function hasDropTarget(
  page: Page,
  host: string,
  fieldName: string,
): Promise<boolean> {
  await page.evaluate(() => {
    window.__BLOKKLI__!.app!.eventBus.emit('dragging:start', {
      items: [
        {
          itemType: 'new',
          itemBundle: 'link',
          element: () => document.createElement('div'),
        },
      ],
      coords: { x: 10, y: 10 },
      mode: 'mouse',
    })
  })
  const label = page.locator(LABEL)
  await label.waitFor({ state: 'attached' })
  const scrolled = await page.evaluate(
    ({ host, fieldName }) => {
      const { eventBus } = window.__BLOKKLI__!.app!
      let scrolled = false
      const onScroll = () => {
        scrolled = true
      }
      eventBus.on('scrollIntoView', onScroll)
      eventBus.emit('dragging:moveToDropTarget', { host, fieldName })
      eventBus.off('scrollIntoView', onScroll)
      return scrolled
    },
    { host, fieldName },
  )
  await emitEvent(page, 'dragging:end')
  await label.waitFor({ state: 'detached' })
  return scrolled
}

/**
 * A field that the user may not edit is read-only in the editor. Drupal
 * refuses every change to it (`checkHostUpdateAccessRecursive()`,
 * `checkFieldUpdateAccess()`), so the editor offers none:
 * - a block in a read-only paragraphs field is selectable but restricted, with
 *   no actions, and a block nested in it selects it
 * - the field takes no blocks, and its blocks can't be dragged out
 * - a read-only text or reference field doesn't open
 *
 * The test module blokkli_playground_test locks the fields for Tim's role
 * (`FieldAccessHooks`). Anna, an editor, may edit them: her page is the
 * control.
 *
 * Page lifecycle: Tim on the page "Field access", Anna on the page "Field
 * access control", opened in parallel (whoever opens a page first owns its
 * edit state). Nothing is changed; `afterEach` closes what a test opened and
 * deselects.
 */
describe('Read-only fields', async () => {
  const sandbox = workerSandbox()
  await setup({ host: sandboxHost(sandbox) })

  let page: Page
  let controlPage: Page

  beforeAll(async () => {
    resetSandbox(sandbox)
    ;[page, controlPage] = await Promise.all([
      openEditor(
        sandbox,
        'Tim Fischer',
        editorPath('/en/field-access', 'field-access'),
      ),
      openEditor(
        sandbox,
        'Anna Keller',
        editorPath('/en/field-access-control', 'field-access-control'),
      ),
    ])
  })

  afterAll(async () => {
    await Promise.all([page.close(), controlPage.close()])
  })

  afterEach(async () => {
    if (await editableOverlay(page).isVisible()) {
      await saveByClickAway(page)
      await editableOverlay(page).waitFor({ state: 'detached' })
    }
    await Promise.all([
      emitEvent(page, 'select:unselect'),
      emitEvent(controlPage, 'select:unselect'),
    ])
  })

  test('the editor knows the fields that Drupal locks for the user', async () => {
    const readOnly = (p: Page) =>
      withApp(p, (app) => ({
        aside: app.permissions.isFieldReadOnly('node', 'page', 'field_aside'),
        right: app.permissions.isFieldReadOnly(
          'paragraph',
          'columns',
          'field_right',
        ),
        content: app.permissions.isFieldReadOnly(
          'node',
          'page',
          'field_paragraphs',
        ),
        title: !!app.types.editableFieldConfig.forName(
          'paragraph',
          'widget',
          'field_title',
        )?.readOnly,
        media: !!app.types.droppableFieldConfig.forName(
          'paragraph',
          'widget',
          'field_media_items',
        )?.readOnly,
      }))

    expect(await readOnly(page)).toEqual({
      aside: true,
      right: true,
      content: false,
      title: true,
      media: true,
    })
    expect(await readOnly(controlPage)).toEqual({
      aside: false,
      right: false,
      content: false,
      title: false,
      media: false,
    })
  })

  test('a block in a read-only field is restricted and has no actions', async () => {
    for (const uuid of [ASIDE_TITLE, RIGHT]) {
      await selectBlock(page, uuid)
      await page.locator(RESTRICTED).waitFor({ state: 'visible' })
      for (const action of ['delete', 'duplicate', 'edit']) {
        expect(await itemActionDisabled(page, action)).toBe(true)
      }
      // It can't be dragged out of its field.
      expect(await page.locator(MOVE).isDisabled()).toBe(true)
    }

    // The same block may be changed by an editor.
    await selectBlock(controlPage, CONTROL_ASIDE_TITLE)
    await expect
      .poll(() => itemActionDisabled(controlPage, 'delete'))
      .toBe(false)
    expect(await controlPage.locator(RESTRICTED).isVisible()).toBe(false)
  })

  test('selecting a block nested in it selects the block in the field', async () => {
    await emitEvent(page, 'select', ASIDE_LINK)
    await expect.poll(() => selectedUuids(page)).toEqual([ASIDE_LINKS])
  })

  test('the block holding a read-only field stays editable', async () => {
    await selectBlock(page, COLUMNS)
    await expect.poll(() => itemActionDisabled(page, 'delete')).toBe(false)
    expect(await itemActionDisabled(page, 'duplicate')).toBe(false)
    expect(await page.locator(MOVE).isDisabled()).toBe(false)
    expect(await page.locator(RESTRICTED).isVisible()).toBe(false)
  })

  test('a read-only field is no drop target', async () => {
    expect(await hasDropTarget(controlPage, CONTROL_PAGE, 'field_aside')).toBe(
      true,
    )
    expect(
      await hasDropTarget(controlPage, CONTROL_COLUMNS, 'field_right'),
    ).toBe(true)

    expect(await hasDropTarget(page, PAGE, 'field_aside')).toBe(false)
    expect(await hasDropTarget(page, COLUMNS, 'field_right')).toBe(false)
    expect(await hasDropTarget(page, COLUMNS, 'field_left')).toBe(true)
    expect(await hasDropTarget(page, PAGE, 'field_paragraphs')).toBe(true)
  })

  test('the editor offers no command that adds to a read-only field', async () => {
    // With nothing selected: appending to the fields of the page.
    const appendsTo = (ids: string[], field: string) =>
      ids.some(
        (id) =>
          id.startsWith('block_add_list:append_end:') && id.endsWith(field),
      )
    const ids = await commandIds(page)
    expect(appendsTo(ids, 'field_paragraphs')).toBe(true)
    expect(appendsTo(ids, 'field_aside')).toBe(false)
    expect(appendsTo(await commandIds(controlPage), 'field_aside')).toBe(true)

    // With the columns selected: inserting into their fields.
    const insertsInto = (ids: string[], field: string) =>
      ids.some((id) => id.startsWith(`block_add_list:insert:${field}:`))
    await selectBlock(page, COLUMNS)
    await selectBlock(controlPage, CONTROL_COLUMNS)
    await expect
      .poll(async () => insertsInto(await commandIds(page), 'field_left'))
      .toBe(true)
    expect(insertsInto(await commandIds(page), 'field_right')).toBe(false)
    await expect
      .poll(async () =>
        insertsInto(await commandIds(controlPage), 'field_right'),
      )
      .toBe(true)
  })

  test('a read-only text field does not open', async () => {
    // The widget's title, and the title of a block in a read-only field.
    for (const uuid of [WIDGET, ASIDE_TITLE]) {
      await openEditableField(page, 'field_title', uuid)
      await page.waitForTimeout(300)
      expect(await editableOverlay(page).count()).toBe(0)
    }

    // Another title opens.
    await openEditableField(page, 'field_title', LEFT)
    await plaintextEditor(page).waitFor({ state: 'visible' })
  })

  test('a read-only reference field does not open', async () => {
    await emitEvent(page, 'droppable:open', {
      uuid: WIDGET,
      entityType: 'paragraph',
      fieldName: 'field_media_items',
    })
    await page.waitForTimeout(300)
    expect(await droppableList(page).count()).toBe(0)
  })

  test('the pointer finds no field in a read-only one, a double click means the block', async () => {
    const targets = (p: Page, widget: string) => [
      editableElement(p, widget, 'field_title'),
      p.locator(`[data-bk-uuid="${widget}"] [data-test="widget-media-items"]`),
    ]
    const cursor = (p: Page) => withApp(p, (app) => app.animation.cursor.value)
    /** Point at an element, from a place without a field. */
    const hover = async (p: Page, target: Locator) => {
      const { x, y } = await pointAt(p, target)
      await p.mouse.move(1, 1)
      await expect.poll(() => cursor(p)).not.toBe('text')
      await p.mouse.move(x, y)
      await nextFrames(p)
    }

    // An editor can edit both where they are.
    for (const target of targets(controlPage, CONTROL_WIDGET)) {
      await hover(controlPage, target)
      await expect.poll(() => cursor(controlPage)).toBe('text')
    }

    for (const target of targets(page, WIDGET)) {
      await hover(page, target)
      expect(await cursor(page)).not.toBe('text')
      await doubleClick(page, target)
      // The block's form opens, instead of the field.
      await formOverlay(page, 'edit-form').waitFor({ state: 'visible' })
      expect(await editableOverlay(page).count()).toBe(0)
      expect(await droppableList(page).count()).toBe(0)
      await closeFormOverlay(page, 'edit-form')
    }
  })

  test('the agent can not change a read-only text field', async () => {
    await openSidebar(page, 'test-cases')
    // The tool refuses before it shows a change to approve.
    const error = await runComponentTool(page, 'update_text_fields', {
      updates: [
        { uuid: WIDGET, fieldName: 'field_title', value: 'A new title' },
      ],
    }).then(
      () => '',
      (e: Error) => e.message,
    )
    expect(error).toContain('fields that the user may not change')
    expect(error).toContain('field is read-only')
  })
})
