import { setup } from '@nuxt/test-utils/e2e'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import type { Page } from 'playwright-core'
import type {
  MockScript,
  SystemPromptScope,
  Transcript,
} from '#blokkli/agent/shared/types'
import {
  getAgentTranscript,
  openAgentPanel,
  submitAgentPrompt,
  waitForAgentReply,
} from '../../support/agent'
import { resetSandbox, sandboxHost, workerSandbox } from '../../support/sandbox'
import { editorPath, openEditor } from '../../support/session'

const SCRIPT: MockScript = [
  { type: 'user', content: 'hello' },
  { type: 'agent', content: [{ type: 'text', text: 'Scripted reply.' }] },
]

/** The sections of a scope, as the model reads them. */
const part = (transcript: Transcript, scope: SystemPromptScope) =>
  JSON.stringify(transcript.system.filter((s) => s.scope === scope))

const tools = (transcript: Transcript) => JSON.stringify(transcript.tools)

/** The scopes in the system prompt's order. */
const SCOPES: SystemPromptScope[] = ['site', 'skills', 'pageType', 'page']

const pageUuid = (transcript: Transcript) =>
  /UUID "([0-9a-f-]{36})"/.exec(
    transcript.system.find((s) => s.id === 'page-context')!.content,
  )![1]!

/**
 * What the conversations of a site share: a provider's cache reads the
 * beginning of a request that is the same as an earlier request's, and a
 * request begins with the tools and the system prompt. So the tools and the
 * system prompt's first part (the sections of the scope `site`) are the same
 * on every page and for every user, the list of skills on the pages with the
 * same skills, the part of the page's type on the pages of that type, and
 * only the last part is a page's own.
 *
 * Anna Keller, an editor, on a detail page and on an editorial page, which
 * have other paragraph types. Jonas Weber, the restricted editor, on another
 * editorial page: he may not write compositions (and has the composition
 * tools all the same).
 *
 * Page lifecycle: three pages, each with a conversation of one message. The
 * first test makes them, the others read their transcripts.
 */
describe('agent: what the conversations of a site share', async () => {
  const sandbox = workerSandbox()
  await setup({ host: sandboxHost(sandbox) })

  let pages: [Page, Page, Page]
  /** Anna's detail page. */
  let detail: Transcript
  /** Anna's editorial page. */
  let editorial: Transcript
  /** Jonas' editorial page. */
  let restricted: Transcript

  async function conversation(page: Page): Promise<Transcript> {
    await openAgentPanel(page)
    await submitAgentPrompt(page, 'hello')
    await waitForAgentReply(page, 'Scripted reply.')
    return getAgentTranscript(page)
  }

  beforeAll(async () => {
    resetSandbox(sandbox)
    pages = await Promise.all([
      openEditor(sandbox, 'Anna Keller', editorPath('/en/empty', 'empty'), {
        mockScript: SCRIPT,
      }),
      openEditor(sandbox, 'Anna Keller', editorPath('/en/blank', 'blank'), {
        mockScript: SCRIPT,
      }),
      openEditor(
        sandbox,
        'Jonas Weber',
        editorPath('/en/seeded-composition', 'seeded-composition'),
        { mockScript: SCRIPT },
      ),
    ])
  }, 60000)

  afterAll(async () => {
    await Promise.all(pages.map((page) => page.close()))
  })

  // The tests after this one read its transcripts.
  test('puts what more conversations share first', async () => {
    ;[detail, editorial, restricted] = await Promise.all([
      conversation(pages[0]),
      conversation(pages[1]),
      conversation(pages[2]),
    ])

    for (const transcript of [detail, editorial, restricted]) {
      // Each conversation made its request with this head.
      expect(transcript.requests).toHaveLength(1)
      const scopes = transcript.system.map((s) => s.scope)
      expect(scopes).toEqual(
        scopes.toSorted((a, b) => SCOPES.indexOf(a) - SCOPES.indexOf(b)),
      )
      expect(new Set(scopes)).toEqual(new Set(SCOPES))
    }
  })

  test("is the same on two types of page but for the type's and the page's part", () => {
    // Another type of page, with other paragraph types.
    expect(part(editorial, 'pageType')).not.toBe(part(detail, 'pageType'))
    expect(part(editorial, 'page')).not.toBe(part(detail, 'page'))

    expect(tools(editorial)).toBe(tools(detail))
    expect(part(editorial, 'site')).toBe(part(detail, 'site'))
    expect(part(editorial, 'skills')).toBe(part(detail, 'skills'))
  })

  // The section that names the page is the last one, and the only one that
  // two pages of a type don't share: a request reads the rest from the
  // provider's cache.
  test('is the same on two pages of a type but for the part of the page', () => {
    expect(pageUuid(restricted)).not.toBe(pageUuid(editorial))
    expect(part(restricted, 'pageType')).toBe(part(editorial, 'pageType'))
    expect(part(restricted, 'page')).not.toBe(part(editorial, 'page'))

    for (const transcript of [detail, editorial, restricted]) {
      expect(
        transcript.system
          .filter((s) => s.scope === 'pageType')
          .map((s) => s.id),
      ).toEqual(['paragraph-bundles', 'fragments', 'search'])
      expect(
        transcript.system.filter((s) => s.scope === 'page').map((s) => s.id),
      ).toEqual(['page-context'])
      expect(part(transcript, 'pageType')).not.toContain(pageUuid(transcript))
    }
  })

  test('is the same for a user who may do less', () => {
    // The tools aren't a user's: one that needs a permission refuses when
    // it's called.
    expect(tools(restricted)).toBe(tools(detail))
    expect(restricted.tools.map((tool) => tool.name)).toEqual(
      expect.arrayContaining(['create_composition', 'load_skills']),
    )
    expect(part(restricted, 'site')).toBe(part(detail, 'site'))
    expect(part(restricted, 'skills')).toBe(part(detail, 'skills'))
  })

  // A paragraph for the page needs the name of a field of the page: with it
  // in the head, the model needs no call to learn it.
  test("names the page's fields for paragraphs, with the types they take", () => {
    const field = (transcript: Transcript, name: string) =>
      transcript.system
        .find((s) => s.id === 'page-context')!
        .content.split('\n')
        .find((line) => line.startsWith(`- \`${name}\``))

    // A detail page has a sidebar, and takes no sections.
    expect(field(detail, 'field_paragraphs')).toMatch(/: takes .*\btext\b/)
    expect(field(detail, 'field_paragraphs')).not.toMatch(/\bsection\b/)
    expect(field(detail, 'field_aside')).toMatch(/: takes /)
    expect(field(editorial, 'field_paragraphs')).toMatch(/\bsection\b/)
    expect(field(editorial, 'field_aside')).toBeUndefined()
    // In an E2E sandbox, blökkli doesn't manage a detail page's related
    // topics: nothing can be added to them.
    expect(field(detail, 'field_related')).toBeUndefined()

    // The parent of a paragraph directly in the page, with a field's name.
    for (const transcript of [detail, editorial, restricted]) {
      const page = transcript.system.find((s) => s.id === 'page-context')!
      expect(page.content).toContain(
        `{"type": "node", "uuid": "${pageUuid(transcript)}", "field": "field_paragraphs"}`,
      )
    }
  })

  test("has nothing of the page or the user in the site's part", () => {
    const site = part(detail, 'site')
    // The list of the tools to load is the site's, and its last section.
    expect(detail.system.findLast((s) => s.scope === 'site')!.id).toBe(
      'available-tools',
    )
    for (const transcript of [detail, editorial, restricted]) {
      expect(site).not.toContain(pageUuid(transcript))
    }
  })
})
