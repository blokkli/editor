import { setup } from '@nuxt/test-utils/e2e'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import type { Page } from 'playwright-core'
import type { ClientMessage, MockScript } from '#blokkli/agent/shared/types'
import {
  getAgentTranscript,
  openAgentPanel,
  runAgentTool,
  submitAgentPrompt,
  waitForAgentReply,
} from '../../support/agent'
import { interceptAgentSocket } from '../../support/agentSocket'
import {
  resetSandbox,
  sandboxHost,
  seedUuid,
  workerSandbox,
} from '../../support/sandbox'
import { editorPath, openEditor } from '../../support/session'
import { openSidebar } from '../../support/sidebar'

// The page "Seeded composition" (content/nodes/seeded-composition.yml).
const NODE = seedUuid('node', 'seeded-composition')
const COMPOSITION = seedUuid('paragraph', 'seeded-composition')
const PARENT = { type: 'node', uuid: NODE, field: 'field_paragraphs' }

const COMPOSITION_TOOLS = [
  'create_composition',
  'edit_composition',
  'get_composition',
  'get_composition_guide',
  'get_composition_html',
  'update_composition',
]

const SOURCE = `<template>
  <section class="intro">
    <h2>A new section</h2>
  </section>
</template>

<style>
.intro {
  display: grid;
}
</style>
`

// Long enough for a refused call to be offered a retry: over 2,000
// characters.
const LONG_SOURCE = SOURCE.replace(
  '</section>',
  Array.from({ length: 80 }, (_, i) => `<p>Paragraph number ${i}.</p>`).join(
    '\n    ',
  ) + '\n  </section>',
)

const DENIAL = 'The user may not write compositions'

const SCRIPT: MockScript = [
  { type: 'routing', tools: ['create_composition'] },
  {
    type: 'agent',
    content: [
      {
        type: 'tool_use',
        id: 'tu_create',
        name: 'create_composition',
        input: { source: LONG_SOURCE, parent: PARENT, position: 'end' },
      },
    ],
  },
  { type: 'agent', content: [{ type: 'text', text: 'You may not.' }] },
]

/**
 * Every user gets the composition tools: a conversation's tools are the same
 * for everybody on a site, which is what its conversations share in the
 * provider's cache. Whether the user may write compositions is checked when a
 * tool runs. The guide and the tools that write refuse, before anything is
 * compiled; reading a composition works for whoever may edit the page.
 *
 * Jonas Weber, the restricted editor, may edit pages and not write
 * compositions. Anna Keller may.
 *
 * Page lifecycle: Jonas' page for everything; Anna's, on another page (an
 * edit state has one owner), only for the tools her editor names.
 */
describe('agent: compositions for a user who may not write them', async () => {
  const sandbox = workerSandbox()
  await setup({ host: sandboxHost(sandbox) })

  let jonas: Page
  let anna: Page
  /** The tools each editor named to the server. */
  const named: Record<'jonas' | 'anna', string[]> = { jonas: [], anna: [] }
  /** The results Jonas' editor sent for the model. */
  const results: Extract<ClientMessage, { type: 'tool_result' }>[] = []
  /** How often Jonas' editor asked the server to compile a source. */
  let compiles = 0
  /** How often it asked Drupal for a token for compositions. */
  let tokens = 0

  beforeAll(async () => {
    resetSandbox(sandbox)
    ;[jonas, anna] = await Promise.all([
      openEditor(
        sandbox,
        'Jonas Weber',
        editorPath('/en/seeded-composition', 'seeded-composition'),
        { mockScript: SCRIPT },
      ),
      openEditor(sandbox, 'Anna Keller', editorPath('/en/blank', 'blank')),
    ])
    jonas.on('request', (request) => {
      const url = request.url()
      if (url.includes('/api/blokkli/composition/compile')) {
        compiles++
      }
      // The agent asks for tokens of its own, with another purpose.
      if (
        url.includes('/mutation/paragraphsBlokkliAuthToken') &&
        request.postData()?.includes('composition')
      ) {
        tokens++
      }
    })

    await Promise.all([
      interceptAgentSocket(jonas, {
        fromEditor(message) {
          if (message.type === 'init') named.jonas = message.toolNames
          if (message.type === 'tool_result') results.push(message)
        },
      }),
      interceptAgentSocket(anna, {
        fromEditor(message) {
          if (message.type === 'init') named.anna = message.toolNames
        },
      }),
    ])
    await Promise.all([openAgentPanel(jonas), openAgentPanel(anna)])
  })

  afterAll(async () => {
    await Promise.all([jonas.close(), anna.close()])
  })

  test('names the same tools as for a user who may, the composition tools too', async () => {
    await expect.poll(() => named.jonas.length).toBeGreaterThan(0)
    await expect.poll(() => named.anna.length).toBeGreaterThan(0)

    expect(named.jonas).toEqual(expect.arrayContaining(COMPOSITION_TOOLS))
    expect([...named.jonas].sort()).toEqual([...named.anna].sort())
  })

  test('refuses a write when the model makes it, without an offer to retry', async () => {
    await submitAgentPrompt(jonas, 'Add a section about the lake.')
    await waitForAgentReply(jonas, 'You may not.')

    // The editor marks the refusal as one that no change of the call fixes.
    expect(results).toHaveLength(1)
    expect(results[0]!.error).toContain(DENIAL)
    expect(results[0]!.denied).toBe(true)
    expect(
      await jonas
        .locator('[data-test="agent-tool"]')
        .getAttribute('data-test-status'),
    ).toBe('error')

    // So the model reads the refusal and nothing else: the call's input is
    // long enough for the offer that other refusals get.
    const transcript = await getAgentTranscript(jonas)
    // The call's own result: the tool's loading has one before it.
    const [result] = transcript.messages.flatMap((row) =>
      row.seen.flatMap((block) =>
        block.type === 'tool_result' && block.tool_use_id === 'tu_create'
          ? [block]
          : [],
      ),
    )
    expect(JSON.parse(result!.content).error).toContain(DENIAL)
    expect(result!.content).not.toContain('retry_tool_call')
    expect(result!.refused).toBeUndefined()

    // Refused before anything was asked of the server: no token for
    // compositions, no compile.
    expect(tokens).toBe(0)
    expect(compiles).toBe(0)
  })

  test('refuses the guide and every tool that writes, called directly', async () => {
    await openSidebar(jonas, 'test-cases')

    const refusals = [
      await runAgentTool(jonas, 'get_composition_guide', {}),
      await runAgentTool(jonas, 'create_composition', {
        source: SOURCE,
        parent: PARENT,
        position: 'end',
      }),
      await runAgentTool(jonas, 'update_composition', {
        uuid: COMPOSITION,
        version: 'any',
        source: SOURCE,
      }),
      await runAgentTool(jonas, 'edit_composition', {
        uuid: COMPOSITION,
        edits: [{ old_string: 'A seeded composition', new_string: 'New' }],
      }),
    ]

    for (const refusal of refusals) {
      expect(refusal).toMatchObject({
        error: expect.stringContaining(DENIAL),
        denied: true,
      })
    }
    expect(tokens).toBe(0)
    expect(compiles).toBe(0)
  })

  test('reads a composition all the same', async () => {
    const read = await runAgentTool(jonas, 'get_composition', {
      uuid: COMPOSITION,
    })
    expect(read.source).toContain('<h2 class="title">A seeded composition</h2>')
    expect(Object.keys(read.paragraphs).sort()).toEqual(['more', 'picture'])

    const html = await runAgentTool(jonas, 'get_composition_html', {
      uuid: COMPOSITION,
    })
    expect(
      html.children.map((child: { key: string }) => child.key).sort(),
    ).toEqual(['more', 'picture'])
  })
})
