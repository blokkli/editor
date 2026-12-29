import { execSync } from 'node:child_process'
import { readFileSync, rmSync } from 'node:fs'
import { setup } from '@nuxt/test-utils/e2e'
import type { Page } from 'playwright-core'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import {
  CONVERSATIONS,
  ROUTING_PROBES,
} from '../../sandbox/frontend/blokkli/features/model-test/cases'
import { waitForAgentReply } from './support/agent'
import { ROOT, sandboxHost, seedUuid } from './support/sandbox'
import { openEditor } from './support/session'
import { openSidebar } from './support/sidebar'

/**
 * The panel "Model test" (sandbox/frontend/blokkli/features/model-test): a
 * prompt goes into the agent's input, and the conversation is stored as a
 * file. With a scripted reply, never the model. It only runs when it's asked
 * for, after a change to the panel or to the hooks of the agent's panel that
 * it uses:
 *
 *   MODEL_TEST_PANEL=1 bun run test:e2e-drupal test/e2e-drupal/model-test-panel.test.ts
 *
 * The panel is the dev server's only, and its cases are about the dev site's
 * content: it needs that site's template in German (`ddev bake --source=de`),
 * makes a sandbox of it, `modeltest`, and deletes it at the end.
 */
const SANDBOX = 'modeltest'
const RUN = 'panel-check'
const STRANDBAD = `/de/themen/freizeit-kultur/strandbad?blokkliEditing=${seedUuid('node', 'lakeside-pool')}`

// The full run, as the cases' file has it: a new case changes no number here.
const CASES = CONVERSATIONS.flatMap((conversation) => conversation.cases)

function drush(command: string): void {
  execSync(`ddev drush ${command}`, { cwd: ROOT, stdio: 'ignore' })
}

function remove(): void {
  try {
    drush(`blokkli-sandbox:delete ${SANDBOX} -y`)
  } catch {
    // There was none.
  }
  rmSync(`${ROOT}tmp/agent-test/${RUN}`, { recursive: true, force: true })
}

describe.skipIf(!process.env.MODEL_TEST_PANEL)(
  "The model test's panel",
  async () => {
    await setup({ host: sandboxHost(SANDBOX) })

    let page: Page

    beforeAll(async () => {
      remove()
      drush(`blokkli-sandbox:create ${SANDBOX} --source=de --premium`)
      page = await openEditor(SANDBOX, 'Anna Keller', STRANDBAD, {
        // What the routing answers, for a conversation's first message and
        // for every message that the panel asks it about; then case 1's
        // prompts, each with a reply.
        mockScript: [
          {
            type: 'routing',
            skills: ['adding-new-paragraphs'],
            tools: ['get_all_page_content'],
            language: 'de',
          },
          { type: 'user', content: 'Mach das kürzer.' },
          { type: 'agent', content: [{ type: 'text', text: 'Gekürzt.' }] },
          { type: 'user', content: 'Etwas lockerer im Ton.' },
          // With a look at the page: a picture in the conversation.
          {
            type: 'agent',
            content: [
              { type: 'text', text: 'Lockerer.' },
              {
                type: 'tool_use',
                id: 'tu_look',
                name: 'take_screenshot',
                input: { devices: ['phone'] },
              },
            ],
          },
          { type: 'agent', content: [{ type: 'text', text: 'Angesehen.' }] },
        ],
      })
      await openSidebar(page, 'model-test')
    }, 120_000)

    afterAll(async () => {
      await page?.close()
      remove()
    })

    test('lists the short run, with the conversations of this page open', async () => {
      const conversations = page.locator(
        '[data-test="model-test-conversation"]',
      )
      await conversations.first().waitFor()
      const ids = () =>
        conversations.evaluateAll((elements) =>
          elements.map((element) => element.getAttribute('data-test-id')),
        )
      expect(await ids()).toEqual([
        'strandbad-changes',
        'strandbad-declined',
        'zuzug-questions',
        'zuzug-french',
      ])
      // On the Strandbad: its conversations show their cases, the others a
      // link to their page.
      expect(
        await page
          .locator('[data-test="model-test-case"]')
          .evaluateAll((elements) =>
            elements.map((element) => element.getAttribute('data-test-id')),
          ),
      ).toEqual(['1', '3', '4', '17'])
      expect(
        await page
          .locator('[data-test="model-test-open"]')
          .evaluateAll((elements) =>
            elements.map((element) => element.getAttribute('href')),
          ),
      ).toEqual([
        `/de/themen/lebenslagen/umzug/zuzug?blokkliEditing=${seedUuid('node', 'moving-in')}`,
        `/de/themen/lebenslagen/umzug/zuzug?blokkliEditing=${seedUuid('node', 'moving-in')}`,
      ])

      await page.locator('[data-test="model-test-short"]').uncheck()
      expect((await ids()).length).toBe(CONVERSATIONS.length)
      await page.locator('[data-test="model-test-short"]').check()
    })

    test("puts a prompt into the agent's input and stores the conversation", async () => {
      await page.locator('[data-test="model-test-run"]').fill(RUN)
      const conversation = page.locator(
        '[data-test="model-test-conversation"][data-test-id="strandbad-changes"]',
      )
      await conversation.locator('[data-test="model-test-start"]').click()

      const prompts = conversation.locator(
        '[data-test="model-test-case"][data-test-id="1"] [data-test="model-test-prompt"]',
      )
      const input = page.locator('[data-test="agent-input-text"]')
      const send = async (index: number, text: string, reply: string) => {
        await prompts.nth(index).click()
        await expect.poll(() => input.inputValue()).toBe(text)
        await page.locator('[data-test="agent-submit"]').click()
        await waitForAgentReply(page, reply)
      }
      await send(0, 'Mach das kürzer.', 'Gekürzt.')
      await send(1, 'Etwas lockerer im Ton.', 'Angesehen.')

      await page.locator('[data-test="model-test-remarks"]').fill('A remark.')
      await page.locator('[data-test="model-test-store"]').click()
      const stored = page.locator('[data-test="model-test-stored"] code')
      await stored.waitFor()
      const file = (await stored.textContent()) ?? ''
      expect(file).toMatch(
        new RegExp(`^tmp/agent-test/${RUN}/\\d{6}-c01\\.json$`),
      )

      const record = JSON.parse(readFileSync(`${ROOT}${file}`, 'utf8'))
      expect(record.run).toBe(RUN)
      expect(record.cases).toEqual([1])
      expect(record.remarks).toBe('A remark.')
      expect(record.path).toBe('/de/themen/freizeit-kultur/strandbad')
      expect(record.transcript.messages.length).toBeGreaterThan(0)
      expect(record.transcript.system.length).toBeGreaterThan(0)
      // The page as the agent reads it.
      expect(JSON.stringify(record.page)).toContain('Strandbad')
      expect(record.history).toEqual([])

      // The screenshot that the agent took, as a file beside it.
      expect(record.pictures).toEqual([
        { width: 390, height: 844, name: expect.any(String) },
      ])
      expect(
        await page
          .locator('[data-test="model-test-stored"]')
          .getAttribute('data-test-pictures'),
      ).toBe('1')
      const picture = readFileSync(
        `${ROOT}${file.replace(/-c01\.json$/, '-001-390x844.jpg')}`,
      )
      // A JPEG, and more than a blank one.
      expect([...picture.subarray(0, 3)]).toEqual([0xff, 0xd8, 0xff])
      expect(picture.length).toBeGreaterThan(5000)
    })

    test('asks the routing about every case and every probe, and stores what it picked', async () => {
      // What the routing was asked with: the prompt, and the types of what
      // is selected.
      const asked: { prompt: string; selectedBundles: string[] }[] = []
      page.on('request', (request) => {
        if (new URL(request.url()).pathname === '/api/blokkli/agent/route') {
          asked.push(request.postDataJSON())
        }
      })

      await page.locator('[data-test="model-test-run"]').fill(RUN)
      await page.locator('[data-test="model-test-route"]').click()
      const stored = page.locator('[data-test="model-test-routed"] code')
      await stored.waitFor({ timeout: 60_000 })
      const file = (await stored.textContent()) ?? ''
      expect(file).toMatch(
        new RegExp(`^tmp/agent-test/${RUN}/routing/\\d{6}\\.json$`),
      )

      const record = JSON.parse(readFileSync(`${ROOT}${file}`, 'utf8'))
      expect(record.run).toBe(RUN)
      expect(record.path).toBe('/de/themen/freizeit-kultur/strandbad')
      expect(record.editMode).toBe('editing')
      expect(record.times).toBe(3)

      // Every case of the full run, whatever "Short run" shows, with its
      // first prompt and what is selected then.
      type Routed = {
        case: number | null
        probe?: string
        conversation?: string
        opens?: boolean
        text: string
        selection: string[]
        picks: { ms: number }[]
      }
      const all = record.messages as Routed[]
      const messages = all.filter((message) => message.case !== null)
      expect(messages.map((message) => message.case).toSorted()).toEqual(
        CASES.map((testCase) => testCase.id).toSorted(),
      )
      expect(messages.find((message) => message.case === 1)).toMatchObject({
        conversation: 'strandbad-changes',
        opens: true,
        text: 'Mach das kürzer.',
        // The case's first step selects the page's first text.
        selection: ['text'],
      })
      expect(messages.find((message) => message.case === 2)!.selection).toEqual(
        [],
      )

      // And the probes: prompts on a selection that no case starts with.
      expect(
        all
          .filter((message) => message.case === null)
          .map(({ probe, text, selection }) => ({ probe, text, selection })),
      ).toEqual(
        ROUTING_PROBES.map(({ id, text, selection }) => ({
          probe: id,
          text,
          selection,
        })),
      )

      // The routing itself was asked with each prompt's selection.
      expect(asked).toHaveLength(all.length * 3)
      for (const message of all) {
        expect(
          asked.filter(
            (request) =>
              request.prompt === message.text &&
              JSON.stringify(request.selectedBundles) ===
                JSON.stringify(message.selection),
          ).length,
          message.text,
        ).toBeGreaterThanOrEqual(3)
      }
      // One case opens each of the run's conversations.
      expect(messages.filter((message) => message.opens)).toHaveLength(
        CONVERSATIONS.length,
      )
      expect(messages.find((message) => message.case === 2)!.opens).toBe(false)

      // Each was asked three times, and got the script's answer, with the
      // time it took.
      for (const message of all) {
        expect(
          message.picks.map(({ ms: _, ...picked }) => picked),
          String(message.case ?? message.probe),
        ).toEqual(
          Array.from({ length: 3 }, () => ({
            skills: ['adding-new-paragraphs'],
            tools: ['get_all_page_content'],
            language: 'de',
            usage: null,
          })),
        )
        for (const picked of message.picks) {
          expect(picked.ms).toBeGreaterThan(0)
        }
      }

      // The panel's conversation is as it was: the two prompts of case 1.
      expect(
        await page.locator('[data-test="agent-user-message"]').count(),
      ).toBe(2)
    }, 90_000)
  },
)
