import { setup } from '@nuxt/test-utils/e2e'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import type { Page } from 'playwright-core'
import { openSidebar } from '../../../support/sidebar'
import { runAgentTool } from '../../../support/agent'
import {
  resetSandbox,
  sandboxHost,
  workerSandbox,
} from '../../../support/sandbox'
import { editorPath, openEditor, withApp } from '../../../support/session'

type Finding = { paragraph?: string; field?: string; text?: string }

/** What a write of a composition returns, as far as these tests read it. */
type Written = {
  success?: boolean
  error?: string
  version: string
  newParagraphs?: { uuid: string }[]
  issues?: { status: string; findings: Finding[] }[]
}

const findings = (written: Written): Finding[] =>
  (written.issues ?? []).flatMap((issue) => issue.findings)

const TEXTS = 'field_blokkli_composition_texts'

/**
 * A write of a composition comes back with what the editor's checks flag in
 * it (`issues`): the tools called directly, no model. axe applies every rule
 * inside a composition (analyze/axe-scope.test.ts), so a text of too little
 * contrast is a finding there.
 *
 * On the page "Blank" (content/nodes/blank.yml): its only heading is the
 * title, so an H4 in a composition skips two levels.
 */
describe('agent: what the checks flag in a written composition', async () => {
  const sandbox = workerSandbox()
  await setup({ host: sandboxHost(sandbox) })

  let page: Page
  let parent: { type: string; uuid: string; field: string }
  /** The composition with the pale text, and its source's version. */
  let uuid: string
  let version: string

  const write = (name: string, params: Record<string, unknown>) =>
    runAgentTool(page, name as 'create_composition', params as never).then(
      (result) => result as unknown as Written,
    )

  beforeAll(async () => {
    resetSandbox(sandbox)
    page = await openEditor(
      sandbox,
      'Anna Keller',
      editorPath('/en/blank', 'blank'),
    )
    await openSidebar(page, 'test-cases')
    parent = await withApp(page, (app) => ({
      type: app.context.value.entityType,
      uuid: app.context.value.entityUuid,
      field: 'field_paragraphs',
    }))
  })

  afterAll(async () => {
    await page.close()
  })

  test('has no issues when the checks flag nothing', async () => {
    const written = await write('create_composition', {
      parent,
      position: 'end',
      texts: { note: 'Open daily.' },
      source: `<p class="note">{{ texts.note }}</p>
<style>
.note { padding: var(--space-md); }
</style>`,
    })

    expect(written).toMatchObject({ success: true })
    expect(written).not.toHaveProperty('issues')
  })

  test('returns what the checks flag in a new composition', async () => {
    const written = await write('create_composition', {
      parent,
      position: 'end',
      texts: { faint: 'The kiosk has new hours.', plain: 'From ten to six.' },
      source: `<section class="promo">
  <p class="faint">{{ texts.faint }}</p>
  <p class="plain">{{ texts.plain }}</p>
</section>
<style>
.promo { padding: var(--space-md); background: #ffffff; }
.faint { color: #e4e4e4; }
.plain { color: #222222; }
</style>`,
    })

    expect(written).toMatchObject({ success: true })
    uuid = written.newParagraphs![0]!.uuid
    version = written.version
    // The pale text, and only that one.
    expect(findings(written)).toEqual([
      {
        paragraph: uuid,
        field: `${TEXTS}:faint`,
        text: 'The kiosk has new hours.',
        description: expect.stringContaining('#e4e4e4'),
      },
    ])
    expect(written.issues![0]!.status).toBe('violation')
  })

  test("an edit doesn't return what was flagged before it", async () => {
    const written = await write('edit_composition', {
      uuid,
      edits: [
        {
          old_string: 'padding: var(--space-md);',
          new_string: 'padding: var(--space-sm);',
        },
      ],
    })

    expect(written).toMatchObject({ success: true })
    version = written.version
    expect(written).not.toHaveProperty('issues')
  })

  test('an edit returns what it brought', async () => {
    const written = await write('edit_composition', {
      uuid,
      texts: { head: 'New at the lake' },
      edits: [
        {
          old_string: '<section class="promo">',
          new_string: '<section class="promo">\n  <h4>{{ texts.head }}</h4>',
        },
      ],
    })

    expect(written).toMatchObject({ success: true })
    version = written.version
    // The skipped levels, by the editor's check and by axe's: not the pale
    // text, which was there before.
    const found = findings(written)
    expect(found.length).toBeGreaterThan(0)
    expect(found.map((finding) => finding.field)).toEqual(
      found.map(() => `${TEXTS}:head`),
    )
  })

  test('a whole new source returns what it brought, too', async () => {
    const written = await write('update_composition', {
      uuid,
      version,
      texts: { faint: 'The kiosk has new hours.', pale: 'Bring a towel.' },
      source: `<section class="promo">
  <p class="faint">{{ texts.faint }}</p>
  <p class="pale">{{ texts.pale }}</p>
</section>
<style>
.promo { padding: var(--space-md); background: #ffffff; }
.faint { color: #e4e4e4; }
.pale { color: #e8e8e8; }
</style>`,
    })

    expect(written).toMatchObject({ success: true })
    expect(findings(written).map((finding) => finding.field)).toEqual([
      `${TEXTS}:pale`,
    ])
  })
})
