import { setup } from '@nuxt/test-utils/e2e'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import type { Page } from 'playwright-core'
import { openSidebar } from '../../../support/sidebar'
import { runAgentTool } from '../../../support/agent'
import { storedFieldValue } from '../../../support/editable'
import { compositionText } from '../../../support/composition'
import { currentMutationIndex } from '../../../support/history'
import { countMutations, nextMutation } from '../../../support/mutations'
import {
  resetSandbox,
  sandboxHost,
  seedUuid,
  workerSandbox,
} from '../../../support/sandbox'
import { editorPath, openEditor, withApp } from '../../../support/session'
import { undo } from '../../../support/toolbar'

const COMPOSITION = seedUuid('paragraph', 'texts-composition')

/** The texts of the composition in a language, by key, as Drupal has them. */
function textsIn(
  page: Page,
  langcode: string,
): Promise<Record<string, string>> {
  return page.evaluate(
    async ({ uuid, langcode, prefix }) => {
      const rows =
        await window.__BLOKKLI__!.app!.adapter.loadTextFieldValuesForLanguage!(
          langcode,
        )
      return Object.fromEntries(
        rows
          .filter(
            (row) => row.uuid === uuid && row.fieldName.startsWith(prefix),
          )
          .map((row) => [row.fieldName.slice(prefix.length), row.value]),
      )
    },
    { uuid: COMPOSITION, langcode, prefix: compositionText('') },
  )
}

function errorOf(result: unknown): string {
  expect(result).toHaveProperty('error')
  return (result as { error: string }).error
}

/**
 * E2E for the texts of the composition tools, called directly (no model):
 * what get_composition reads, what the writes refuse, and what Drupal stores
 * in every language.
 *
 * On the composition of content/nodes/texts-composition.yml: English texts
 * "title", "hint", "note", "firstTab" and the markup text "intro"; the German
 * translation has its own but "note".
 */
describe('agent: the texts of compositions', async () => {
  const sandbox = workerSandbox()
  await setup({ host: sandboxHost(sandbox) })

  let page: Page
  let source: string

  beforeAll(async () => {
    resetSandbox(sandbox)
    page = await openEditor(
      sandbox,
      'Anna Keller',
      editorPath('/en/texts-composition', 'texts-composition'),
    )
    await openSidebar(page, 'test-cases')
  })

  afterAll(async () => {
    await page.close()
  })

  test('reads the source and its texts', async () => {
    const read = await runAgentTool(page, 'get_composition', {
      uuid: COMPOSITION,
    })
    expect(read.source).toContain(
      '<h2 :title="texts.hint">{{ texts.title }}</h2>',
    )
    expect(read.texts).toEqual({
      title: 'Words by key',
      hint: 'A hint',
      note: 'Only in English',
      firstTab: 'First',
      // A markup text: as stored, not as Drupal filters it.
      intro: expect.stringContaining('<p>An <strong>intro</strong>'),
    })
    source = read.source
  })

  test('refuses a reference without a text, and a text without a reference', async () => {
    const sent = countMutations(page, 'pbUpdateComposition')
    const error = errorOf(
      await runAgentTool(page, 'update_composition', {
        uuid: COMPOSITION,
        source: source.replace(
          '<p>{{ texts.note }}</p>',
          '<p>{{ texts.note }}</p><p>{{ texts.lead }}</p>',
        ),
        texts: { extra: 'Too much' },
      }),
    )
    expect(error).toContain(
      'The source refers to texts.lead, which has no text',
    )
    expect(error).toContain('The text "extra" has no reference in the source')

    // An empty text removes the stored one: a reference then has none.
    expect(
      errorOf(
        await runAgentTool(page, 'update_composition', {
          uuid: COMPOSITION,
          source,
          texts: { note: '' },
        }),
      ),
    ).toContain('The source refers to texts.note, which has no text')
    expect(sent()).toBe(0)
  })

  test('creates a composition with its texts', async () => {
    const parent = await withApp(page, (app) => ({
      type: app.context.value.entityType,
      uuid: app.context.value.entityUuid,
      field: 'field_paragraphs',
    }))
    const variables = nextMutation(page, 'pbAddComposition')
    const result = await runAgentTool(page, 'create_composition', {
      parent,
      position: 'end',
      source: '<p class="greeting">{{ texts.greeting }}</p>',
      texts: { greeting: 'Hello from the agent' },
    })
    expect(result).toMatchObject({ success: true })
    expect(await variables).toMatchObject({
      textKeys: '{"greeting":"plain"}',
      texts: '{"greeting":"Hello from the agent"}',
    })
    await expect
      .poll(() => page.locator('[data-bkc]').last().textContent())
      .toContain('Hello from the agent')
  })

  test('creates a composition with a markup text, which Drupal filters', async () => {
    const parent = await withApp(page, (app) => ({
      type: app.context.value.entityType,
      uuid: app.context.value.entityUuid,
      field: 'field_paragraphs',
    }))
    const variables = nextMutation(page, 'pbAddComposition')
    const result = await runAgentTool(page, 'create_composition', {
      parent,
      position: 'end',
      source: '<div class="body" v-html="texts.body" />',
      texts: {
        body: '<p>Hello <strong>in markup</strong></p><script>window.bkBodyRan = 1</script>',
      },
    })
    expect(result).toMatchObject({ success: true })
    expect(await variables).toMatchObject({ textKeys: '{"body":"markup"}' })
    const body = page.locator('[data-bkc]').last()
    await expect
      .poll(() => body.innerHTML())
      .toContain('<strong>in markup</strong>')
    expect(await body.innerHTML()).not.toContain('<script')
  })

  test('writes a new text, and deletes a dropped one in every language', async () => {
    expect((await textsIn(page, 'de')).hint).toBe('Ein Hinweis')

    const variables = nextMutation(page, 'pbUpdateComposition')
    const result = await runAgentTool(page, 'edit_composition', {
      uuid: COMPOSITION,
      edits: [
        {
          old_string: '<h2 :title="texts.hint">{{ texts.title }}</h2>',
          new_string:
            '<h2>{{ texts.title }}</h2>\n    <p class="lead">{{ texts.lead }}</p>',
        },
      ],
      texts: { lead: 'A lead' },
    })
    expect(result).toMatchObject({ success: true })
    expect((result as unknown as { warnings: string[] }).warnings).toContain(
      'The source no longer refers to texts.hint: its text is deleted in every language, also in German',
    )
    const sent = await variables
    expect(JSON.parse(sent.textKeys!)).toEqual({
      title: 'plain',
      lead: 'plain',
      note: 'plain',
      firstTab: 'plain',
      intro: 'markup',
    })
    expect(JSON.parse(sent.texts!)).toEqual({ lead: 'A lead' })

    await expect
      .poll(() => storedFieldValue(page, COMPOSITION, compositionText('lead')))
      .toBe('A lead')
    expect(
      await storedFieldValue(page, COMPOSITION, compositionText('hint')),
    ).toBeNull()
    // German keeps its own texts, and shows the source's for the rest.
    expect(await textsIn(page, 'de')).toEqual({
      title: 'Wörter nach Schlüssel',
      note: 'Only in English',
      firstTab: 'Erste',
      intro: expect.stringContaining('<p>Eine <strong>Einleitung</strong>'),
      lead: 'A lead',
    })
  })

  test('changes a text between markup and plain only with its text, and deletes its translations', async () => {
    expect((await textsIn(page, 'de')).intro).toContain('Einleitung')
    const edit = (texts?: Record<string, string>) =>
      runAgentTool(page, 'edit_composition', {
        uuid: COMPOSITION,
        edits: [
          {
            old_string: '<div class="intro" v-html="texts.intro" />',
            new_string: '<p class="intro">{{ texts.intro }}</p>',
          },
        ],
        ...(texts ? { texts } : {}),
      })

    // The stored HTML isn't a plain text.
    const sent = countMutations(page, 'pbUpdateComposition')
    expect(errorOf(await edit())).toContain(
      'The role of texts.intro changes from markup to plain: give its text in texts again, as plain text',
    )
    expect(sent()).toBe(0)

    const variables = nextMutation(page, 'pbUpdateComposition')
    const result = await edit({ intro: 'A plain intro' })
    expect(result).toMatchObject({ success: true })
    expect((result as unknown as { warnings: string[] }).warnings).toContain(
      'The role of texts.intro changes from markup to plain: its text is deleted in German',
    )
    const stored = await variables
    expect(JSON.parse(stored.textKeys!)).toMatchObject({ intro: 'plain' })
    expect(JSON.parse(stored.texts!)).toEqual({ intro: 'A plain intro' })

    await expect
      .poll(() => storedFieldValue(page, COMPOSITION, compositionText('intro')))
      .toBe('A plain intro')
    // German has no text of its own any more: it shows the source's.
    expect((await textsIn(page, 'de')).intro).toBe('A plain intro')
  })

  const readSource = async () =>
    (await runAgentTool(page, 'get_composition', { uuid: COMPOSITION })).source

  test('writes several edits and a text in one call: one mutation, one step to undo', async () => {
    const before = await readSource()
    const index = await currentMutationIndex(page)
    const sent = countMutations(page, 'pbUpdateComposition')

    const variables = nextMutation(page, 'pbUpdateComposition')
    const result = await runAgentTool(page, 'edit_composition', {
      uuid: COMPOSITION,
      edits: [
        {
          old_string: '<p>{{ texts.note }}</p>',
          new_string: '<p class="note">{{ texts.note }}</p>',
        },
        // Only there after the first edit.
        {
          old_string: 'class="note"',
          new_string: 'class="note" :title="texts.aside"',
        },
        {
          old_string: 'gap: var(--space-sm);',
          new_string: 'gap: var(--space-md);',
        },
      ],
      texts: { aside: 'An aside' },
    })
    expect(result).toMatchObject({ success: true })
    expect(JSON.parse((await variables).texts!)).toEqual({ aside: 'An aside' })
    expect(sent()).toBe(1)
    expect(await currentMutationIndex(page)).toBe(index + 1)
    expect(await readSource()).toBe(
      before
        .replace(
          '<p>{{ texts.note }}</p>',
          '<p class="note" :title="texts.aside">{{ texts.note }}</p>',
        )
        .replace('gap: var(--space-sm);', 'gap: var(--space-md);'),
    )

    // All three leave together.
    await undo(page)
    await expect.poll(() => currentMutationIndex(page)).toBe(index)
    await expect.poll(readSource).toBe(before)
  })

  test("writes none of a call's edits when one doesn't apply, and names it", async () => {
    const before = await readSource()
    const index = await currentMutationIndex(page)
    const sent = countMutations(page, 'pbUpdateComposition')

    const result = await runAgentTool(page, 'edit_composition', {
      uuid: COMPOSITION,
      edits: [
        {
          old_string: 'gap: var(--space-sm);',
          new_string: 'gap: var(--space-md);',
        },
        { old_string: '<h4>', new_string: '<h5>' },
        { old_string: 'The second panel.', new_string: 'The last panel.' },
      ],
    })
    expect(errorOf(result)).toContain(
      "Nothing was changed: 1 of 3 edits doesn't apply. Fix it and send all the edits again.\n- Edit 2: old_string was not found.",
    )
    expect(sent()).toBe(0)
    expect(await currentMutationIndex(page)).toBe(index)
    expect(await readSource()).toBe(before)
  })
})
