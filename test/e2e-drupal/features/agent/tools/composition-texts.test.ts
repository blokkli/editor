import { setup } from '@nuxt/test-utils/e2e'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import type { Page } from 'playwright-core'
import { openSidebar } from '../../../support/sidebar'
import { runAgentTool } from '../../../support/agent'
import { doubleClick } from '../../../support/blocks'
import {
  editableOverlay,
  nextEditableOpen,
  plaintextEditor,
  saveByClickAway,
  storedFieldValue,
} from '../../../support/editable'
import { compositionText } from '../../../support/composition'
import { currentMutationIndex } from '../../../support/history'
import { countMutations, nextMutation } from '../../../support/mutations'
import { afterDoubleClickTime } from '../../../support/pointer'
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
 * Double-click the element of the composition that shows these words: the text
 * with this key opens. Found by its words, since the field name that the
 * element is marked with is what's being tested.
 */
async function opensText(
  page: Page,
  words: string,
  key: string,
  uuid = COMPOSITION,
) {
  const opened = nextEditableOpen(page)
  await doubleClick(
    page,
    page.locator(`[data-bk-uuid="${uuid}"]`).getByText(words, { exact: true }),
  )
  expect(await opened).toBe(compositionText(key))
  await plaintextEditor(page).waitFor({ state: 'visible' })
  expect(await plaintextEditor(page).inputValue()).toBe(words)
  // Unchanged: nothing is saved.
  await saveByClickAway(page)
  await editableOverlay(page).waitFor({ state: 'detached' })
  await afterDoubleClickTime(page)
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
  let version: string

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
    version = read.version
  })

  test('refuses a reference without a text, and a text without a reference', async () => {
    const sent = countMutations(page, 'pbUpdateComposition')
    const error = errorOf(
      await runAgentTool(page, 'update_composition', {
        uuid: COMPOSITION,
        version,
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
          version,
          source,
          texts: { note: '' },
        }),
      ),
    ).toContain('The source refers to texts.note, which has no text')
    expect(sent()).toBe(0)
  })

  test('after an edit, and after its undo, each element opens the text that it shows', async () => {
    const index = await currentMutationIndex(page)
    const result = await runAgentTool(page, 'edit_composition', {
      uuid: COMPOSITION,
      edits: [
        // A text before another: the elements after it show other texts.
        {
          old_string: '<p>{{ texts.note }}</p>',
          new_string: '<p>{{ texts.lead }}</p>\n    <p>{{ texts.note }}</p>',
        },
        // Another key for a label, whose old one is gone.
        {
          old_string: ':label="texts.firstTab"',
          new_string: ':label="texts.startTab"',
        },
      ],
      texts: { lead: 'A lead', startTab: 'Start' },
    })
    expect(result).toMatchObject({ success: true })

    await opensText(page, 'A lead', 'lead')
    await opensText(page, 'Only in English', 'note')
    await opensText(page, 'Start', 'startTab')

    await undo(page)
    await expect.poll(() => currentMutationIndex(page)).toBe(index)
    await opensText(page, 'Only in English', 'note')
    await opensText(page, 'First', 'firstTab')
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

  test('writes a text in several places once, and gives one of them a key of its own', async () => {
    const parent = await withApp(page, (app) => ({
      type: app.context.value.entityType,
      uuid: app.context.value.entityUuid,
      field: 'field_paragraphs',
    }))
    const created = nextMutation(page, 'pbAddComposition')
    expect(
      await runAgentTool(page, 'create_composition', {
        parent,
        position: 'end',
        source:
          '<Tabs default="fri"><Tab value="fri" :label="texts.friday"><h3>{{ texts.friday }}</h3><p>{{ texts.hours }}</p></Tab></Tabs>',
        texts: { friday: 'Friday', hours: 'Until late' },
      }),
    ).toMatchObject({ success: true })
    expect(await created).toMatchObject({
      textKeys: '{"friday":"plain","hours":"plain"}',
      texts: '{"friday":"Friday","hours":"Until late"}',
    })
    const composition = page.locator('[data-bk-uuid]:has(> [data-bkc])').last()
    await expect
      .poll(() => composition.getByText('Friday', { exact: true }).count())
      .toBe(2)
    const uuid = (await composition.getAttribute('data-bk-uuid'))!

    // Only the tab gets other words: the heading keeps the text.
    const edited = nextMutation(page, 'pbUpdateComposition')
    const result = await runAgentTool(page, 'edit_composition', {
      uuid,
      edits: [
        {
          old_string: ':label="texts.friday"',
          new_string: ':label="texts.friday_tab"',
        },
      ],
      texts: { friday_tab: 'Fr' },
    })
    expect(result).toMatchObject({ success: true })
    expect(JSON.stringify(result)).not.toContain('is deleted')
    expect(JSON.parse((await edited).texts!)).toEqual({ friday_tab: 'Fr' })
    expect(
      (await runAgentTool(page, 'get_composition', { uuid })).texts,
    ).toEqual({ friday_tab: 'Fr', friday: 'Friday', hours: 'Until late' })

    await opensText(page, 'Fr', 'friday_tab', uuid)
    await opensText(page, 'Friday', 'friday', uuid)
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

  /** What a write returns beside `success`. */
  type Written = {
    version: string
    lines?: number
    changed?: { line: number; text: string }[]
  }
  const read = () =>
    runAgentTool(page, 'get_composition', { uuid: COMPOSITION })

  test("shows an edit's changed lines with those around them, and the new version", async () => {
    const before = await read()
    expect(before.version).toMatch(/^c[0-9a-z]+$/)

    // A long change: its first and last lines only, the model wrote the rest.
    const rows = Array.from({ length: 60 }, (_, i) => `    <p>Row ${i + 1}</p>`)
    const long = (await runAgentTool(page, 'edit_composition', {
      uuid: COMPOSITION,
      edits: [
        {
          old_string: '  </section>',
          new_string: rows.join('\n') + '\n  </section>',
        },
      ],
    })) as unknown as Written
    expect(long).toMatchObject({ success: true })
    const grown = await read()
    expect(long.version).toBe(grown.version)
    expect(long.version).not.toBe(before.version)
    expect(long.lines).toBe(grown.source.split('\n').length)
    expect(long.changed).toHaveLength(2)
    expect(long.changed![0]!.text).toContain('<p>Row 3</p>')
    expect(long.changed![0]!.text).not.toContain('<p>Row 4</p>')
    expect(long.changed![1]!.text).toContain('<p>Row 59</p>\n')
    expect(long.changed![1]!.text).not.toContain('<p>Row 58</p>')

    // A line: with the 10 before and after it, as they are in the source.
    const short = (await runAgentTool(page, 'edit_composition', {
      uuid: COMPOSITION,
      edits: [
        {
          old_string: '<p>Row 30</p>',
          new_string: '<p class="mid">Row 30</p>',
        },
      ],
    })) as unknown as Written
    const after = await read()
    const lines = after.source.split('\n')
    const at = lines.indexOf('    <p class="mid">Row 30</p>')
    expect(at).toBeGreaterThan(10)
    expect(short).toMatchObject({
      success: true,
      version: after.version,
      lines: lines.length,
      changed: [
        { line: at - 9, text: lines.slice(at - 10, at + 11).join('\n') },
      ],
    })

    // Only a text: the source and its version stay, nothing to show.
    const [key, text] = Object.entries(after.texts)[0]!
    const texts = (await runAgentTool(page, 'edit_composition', {
      uuid: COMPOSITION,
      texts: { [key]: text + ' again' },
    })) as unknown as Written
    expect(texts).toMatchObject({ success: true, version: after.version })
    expect(texts).not.toHaveProperty('changed')
    expect(texts).not.toHaveProperty('lines')
  })

  test('replaces the whole source only from its current version', async () => {
    const first = await read()
    const index = await currentMutationIndex(page)
    const sent = countMutations(page, 'pbUpdateComposition')
    const update = (source: string, version?: string) =>
      runAgentTool(page, 'update_composition', {
        uuid: COMPOSITION,
        source,
        ...(version ? { version } : {}),
      })
    const changed = first.source.replace('<p>Row 1</p>', '<p>The first row</p>')

    // Without the version of a read, or with another's: refused.
    expect(errorOf(await update(changed))).toBe(
      'Nothing was changed: give the version of the source this replaces, as get_composition returns it.',
    )
    expect(errorOf(await update(changed, 'c0'))).toBe(
      'Nothing was changed: the source is no longer the version c0 (it was changed since, or a change was undone). Call get_composition, and write from what it returns.',
    )
    expect(sent()).toBe(0)

    // An edit makes a new version, which its result names: the read's is old.
    const edited = (await runAgentTool(page, 'edit_composition', {
      uuid: COMPOSITION,
      edits: [{ old_string: '<p>Row 2</p>', new_string: '<p>Row two</p>' }],
    })) as unknown as Written
    expect(errorOf(await update(changed, first.version))).toContain(
      `the source is no longer the version ${first.version}`,
    )
    expect(sent()).toBe(1)

    // From the edit's version, without reading again.
    const next = first.source
      .replace('<p>Row 1</p>', '<p>The first row</p>')
      .replace('<p>Row 2</p>', '<p>Row two</p>')
    const written = (await update(next, edited.version)) as unknown as Written
    expect(written).toMatchObject({ success: true })
    expect(sent()).toBe(2)
    const stored = await read()
    expect(stored.source).toBe(next)
    expect(written.version).toBe(stored.version)

    // Undone: the edit's version is the current one again.
    await undo(page)
    await expect.poll(() => currentMutationIndex(page)).toBe(index + 1)
    await expect.poll(async () => (await read()).version).toBe(edited.version)
    expect(errorOf(await update(next, written.version))).toContain(
      `the source is no longer the version ${written.version}`,
    )
    expect(sent()).toBe(2)
  })

  test("puts the line's text under a message that names a line", async () => {
    const sent = countMutations(page, 'pbUpdateComposition')
    const result = await runAgentTool(page, 'edit_composition', {
      uuid: COMPOSITION,
      edits: [
        {
          old_string: '  </section>',
          new_string: '    <p onclick="x()">Bad</p>\n  </section>',
        },
      ],
    })
    expect(errorOf(result)).toMatch(
      /- Line (\d+), column \d+: [^\n]*doesn't take "onclick"[^\n]*\n {4}\1 \| <p onclick="x\(\)">Bad<\/p>(\n|$)/,
    )
    expect(sent()).toBe(0)
  })

  // Last: it leaves the page's adapter without the composition's source.
  test("names the version to write anew with when the stored source isn't the output's", async () => {
    // As after a change of the source alone, from elsewhere.
    await withApp(page, (app) => {
      app.adapter.getCompositionSource = async () => '<template></template>'
    })
    const error = errorOf(await read())
    expect(error).toContain(
      "The stored source doesn't belong to what the page shows",
    )
    const version = /update_composition \(version "(c[0-9a-z]+)"\)/.exec(
      error,
    )?.[1]
    expect(version).toBeTruthy()

    const source =
      '<template>\n  <section class="texts"><p>Written anew.</p></section>\n</template>\n'
    const sent = countMutations(page, 'pbUpdateComposition')
    expect(
      errorOf(
        await runAgentTool(page, 'update_composition', {
          uuid: COMPOSITION,
          source,
        }),
      ),
    ).toContain('give the version of the source this replaces')
    expect(sent()).toBe(0)
    expect(
      await runAgentTool(page, 'update_composition', {
        uuid: COMPOSITION,
        version,
        source,
      }),
    ).toMatchObject({ success: true })
    expect(sent()).toBe(1)
  })
})
