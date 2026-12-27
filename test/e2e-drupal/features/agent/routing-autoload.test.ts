import { setup } from '@nuxt/test-utils/e2e'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import type { Page } from 'playwright-core'
import {
  getAgentTranscript,
  openAgentPanel,
  submitAgentPrompt,
  waitForAgentReply,
  withoutNoteRows,
} from '../../support/agent'
import { selectBlocks } from '../../support/blocks'
import {
  resetSandbox,
  sandboxHost,
  seedUuid,
  workerSandbox,
} from '../../support/sandbox'
import { BLOCKS_EDITOR_PATH, openEditor } from '../../support/session'

const ROUTE = '/api/blokkli/agent/route'

/**
 * Verifies the routing preprocess endpoint flows through end-to-end in mock
 * mode: the script's `routing` entry is forwarded to `/api/blokkli/agent/route`
 * in the request body, the server short-circuits to it (without touching the
 * configured LLM), and the listed skills and tools are loaded for the model
 * before its first turn.
 *
 * The tools of a conversation don't change: every tool is declared from its
 * first request, the ones to load deferred. So the server loads for the model
 * the way the model would: it writes calls of `load_skills` and `load_tools`
 * after the user's message, with their results.
 *
 * - **A skill**: `assess-and-fix-readability` needs three tools. Its result
 *   names them, and its text follows the result.
 * - **A tool**: `search_text` is loaded by a call of `load_tools`.
 * - **The language** the routing finds the message written in: the model is
 *   told it with the message, as the language to talk to the user in.
 * - **The selection**: the routing is asked with the types of the selected
 *   paragraphs, since "make this shorter" is about them.
 */

describe('agent: routing auto-loads skills + lazy tools', async () => {
  const sandbox = workerSandbox()
  await setup({ host: sandboxHost(sandbox) })

  let page: Page

  beforeAll(async () => {
    resetSandbox(sandbox)
    page = await openEditor(sandbox, 'Anna Keller', BLOCKS_EDITOR_PATH, {
      mockScript: [
        {
          type: 'routing',
          tools: ['search_text'],
          skills: ['assess-and-fix-readability'],
          // The user's interface is English: French comes from here.
          language: 'fr',
        },
        { type: 'user', content: 'help me clean up the page' },
        {
          type: 'agent',
          content: [{ type: 'text', text: 'Ready to help.' }],
        },
      ],
    })
  })

  afterAll(async () => {
    await page.close()
  })

  test('the skill and the tool are loaded by calls the server writes', async () => {
    await openAgentPanel(page)
    await submitAgentPrompt(page, 'help me clean up the page')
    await waitForAgentReply(page, 'Ready to help.')

    const transcript = await getAgentTranscript(page)

    // Declared from the first request, and loaded on demand.
    for (const name of [
      'search_text',
      'get_readability_issues',
      'check_readability_for_texts',
      'delegate_text_rewrite',
    ]) {
      expect(
        transcript.tools.find((t) => t.name === name)?.deferred,
        name,
      ).toBe(true)
    }

    // The user's message, then the server's two calls with their results,
    // then the model's reply.
    const rows = withoutNoteRows(transcript)
    expect(
      rows.map((row) => [
        row.type,
        row.harness ?? false,
        row.seen.map((block) => block.type),
      ]),
    ).toEqual([
      ['user', false, ['text']],
      ['agent', true, ['tool_use']],
      ['user', true, ['tool_result', 'skill']],
      ['agent', true, ['tool_use']],
      ['user', true, ['tool_result']],
      ['agent', false, ['text']],
    ])
    expect(rows[1]!.seen[0]).toMatchObject({
      name: 'load_skills',
      input: { names: ['assess-and-fix-readability'] },
    })
    expect(rows[2]!.seen).toEqual([
      expect.objectContaining({
        type: 'tool_result',
        // The tools the skill needs come with it.
        references: [
          'get_readability_issues',
          'check_readability_for_texts',
          'delegate_text_rewrite',
        ],
      }),
      expect.objectContaining({
        type: 'skill',
        name: 'assess-and-fix-readability',
      }),
    ])
    expect(rows[3]!.seen[0]).toMatchObject({
      name: 'load_tools',
      input: { tools: ['search_text'] },
    })
    expect(rows[4]!.seen[0]).toMatchObject({ references: ['search_text'] })

    // One request, which no later one rewrites.
    expect(transcript.requests).toHaveLength(1)
  })

  test("the model is told the language of the user's message", async () => {
    const transcript = await getAgentTranscript(page)
    // The conversation's opening: the editor's state, then the language.
    expect(transcript.messages[0]!.seen.at(-1)).toEqual({
      type: 'note',
      text: "The user's language is French.",
    })
  })

  // The model test's panel asks what the routing would load for each of its
  // cases (`route()` of the agent's test seam), without a conversation.
  test('the routing answers for a message that is never sent', async () => {
    await openAgentPanel(page)
    await page.waitForFunction(
      () => typeof window.__BLOKKLI_AGENT_TEST_ROUTE__ === 'function',
    )
    const asked = page.waitForRequest(
      (request) =>
        request.method() === 'POST' &&
        new URL(request.url()).pathname === ROUTE,
    )
    const answer = await page.evaluate(() =>
      window.__BLOKKLI_AGENT_TEST_ROUTE__!('find the word'),
    )
    expect(answer).toEqual({
      skills: ['assess-and-fix-readability'],
      tools: ['search_text'],
      language: 'fr',
      // The script's answer, not the model's.
      usage: null,
    })

    // Asked as a conversation's first message is: with the tools of the
    // edit mode, and the page.
    const body = (await asked).postDataJSON()
    expect(body.prompt).toBe('find the word')
    expect(body.toolNames).toContain('search_text')
    expect(body.pageContext.entityBundle).toBe('page')
    // And with what is selected: nothing, unless the caller names types.
    expect(body.selectedBundles).toEqual([])

    // Nothing of it is in the panel's conversation.
    expect(await page.locator('[data-test="agent-user-message"]').count()).toBe(
      0,
    )
    expect(await page.locator('[data-test="agent-welcome"]').count()).toBe(1)
  })

  // "Make this shorter" is about a text, an image or nothing, and only the
  // editor knows which: the routing gets the types of what is selected.
  test('a first message is routed with the types of the selected paragraphs', async () => {
    await openAgentPanel(page)
    await selectBlocks(page, [
      seedUuid('paragraph', 'first-title'),
      seedUuid('paragraph', 'first-text'),
    ])
    const asked = page.waitForRequest(
      (request) =>
        request.method() === 'POST' &&
        new URL(request.url()).pathname === ROUTE,
    )
    await submitAgentPrompt(page, 'make this shorter')
    const body = (await asked).postDataJSON()
    await waitForAgentReply(page, 'Ready to help.')
    await selectBlocks(page, [])

    expect(body.prompt).toBe('make this shorter')
    expect(body.selectedBundles.toSorted()).toEqual(['text', 'title'])
  })
})
