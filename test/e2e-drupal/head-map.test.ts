import { execSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { setup } from '@nuxt/test-utils/e2e'
import { describe, test } from 'vitest'
import type { Transcript } from '#blokkli/agent/shared/types'
import { getAgentTranscript, openAgentPanel } from './support/agent'
import { ROOT, sandboxHost, seedUuid } from './support/sandbox'
import { openEditor, withApp, type TestUser } from './support/session'

/**
 * A measurement, not a test: the head of a conversation (its tools and its
 * system prompt) for the roles and the kinds of page of the dev site's
 * content, written to a file. It only runs when it's asked for:
 *
 *   HEAD_MAP_OUT=tmp/head-map.json bun run test:e2e-drupal test/e2e-drupal/head-map.test.ts
 *   bun run agent:head-map tmp/head-map.json
 *
 * `HEAD_MAP_USERS="Anna Keller,Jonas Weber"` takes only these users. The
 * script (`scripts/agent-head-map`) says how large each part is, what it
 * differs by, and how much two conversations share.
 *
 * It needs the dev site's template in English (`ddev bake`): it makes a
 * sandbox of it, `headmap`, and deletes it at the end.
 */
const SANDBOX = 'headmap'
const OUT = process.env.HEAD_MAP_OUT

/**
 * A page to open. The script reads a key's suffix: `@de` is the page before
 * the `@` in another language, `#2` the same page once more.
 */
type Target = { key: string; kind: string; path: string }

const edit = (path: string, entityType: string, key: string) =>
  `${path}?blokkliEditing=${seedUuid(entityType, key)}`

const BUDGET =
  '/en/topics/taxes-finances/municipal-finances/budget-and-accounts'

const TARGETS: Target[] = [
  { key: 'home', kind: 'editorial', path: edit('/en', 'node', 'home') },
  {
    key: 'administration',
    kind: 'editorial',
    path: edit('/en/administration', 'node', 'administration'),
  },
  { key: 'budget', kind: 'page', path: edit(BUDGET, 'node', 'budget') },
  {
    key: 'fees',
    kind: 'page',
    path: edit(
      '/en/topics/building-environment/water-wastewater-and-waste-fees',
      'node',
      'fees',
    ),
  },
  {
    key: 'budget-news',
    kind: 'news',
    path: edit(
      '/en/news/the-budget-a-small-deficit-and-major-investments',
      'node',
      'budget-news',
    ),
  },
  {
    key: 'flea-market',
    kind: 'event',
    path: edit('/en/events/flea-market', 'node', 'flea-market'),
  },
  {
    key: 'finance-taxes',
    kind: 'office',
    path: edit('/en/administration/finance-and-taxes', 'node', 'finance-taxes'),
  },
  {
    key: 'water-fees',
    kind: 'publication',
    path: edit(
      '/en/publications/revision-of-the-regulations-on-water-fees',
      'node',
      'water-fees',
    ),
  },
  {
    key: 'footer',
    kind: 'config:footer',
    path: edit(
      '/en/blokkli/config-page/1',
      'translatable_config_pages',
      'footer',
    ),
  },
  {
    key: 'site',
    kind: 'config:site',
    path: edit(
      '/en/blokkli/config-page/2',
      'translatable_config_pages',
      'site',
    ),
  },
  {
    key: 'template',
    kind: 'template',
    path: edit(
      '/en/blokkli/template/1',
      'blokkli_paragraph_template',
      'service-page',
    ),
  },
  {
    key: 'library-item',
    kind: 'library',
    path: edit(
      '/en/blokkli/library-item/1',
      'paragraphs_library_item',
      'waste-guide',
    ),
  },
  {
    key: 'budget@de',
    kind: 'page',
    path: edit(
      '/de/themen/steuern-finanzen/gemeindefinanzen/budget-und-rechnung',
      'node',
      'budget',
    ),
  },
  {
    key: 'budget@fr',
    kind: 'page',
    path: edit(
      '/fr/thematiques/impots-finances/finances-communales/budget-et-comptes',
      'node',
      'budget',
    ),
  },
  // Once more, in a session of its own: is a head the same twice?
  { key: 'budget#2', kind: 'page', path: edit(BUDGET, 'node', 'budget') },
]

// One user per role of the dev site's content.
const USERS: TestUser[] = [
  'Anna Keller',
  'Jonas Weber',
  'Marc Brunner',
  'Élodie Favre',
]

/** What the script reads: a head, or why there is none. */
type Capture = {
  user: string
  target: string
  kind: string
  editMode?: string
  error?: string
  system?: Transcript['system']
  tools?: Transcript['tools']
}

function drush(command: string): void {
  execSync(`ddev drush ${command}`, { cwd: ROOT, stdio: 'ignore' })
}

function remove(): void {
  try {
    drush(`blokkli-sandbox:delete ${SANDBOX} -y`)
  } catch {
    // There was none.
  }
}

const users = process.env.HEAD_MAP_USERS
  ? (process.env.HEAD_MAP_USERS.split(',') as TestUser[])
  : USERS

describe.skipIf(!OUT)('The heads of the real site', async () => {
  await setup({ host: sandboxHost(SANDBOX) })

  test(
    'are captured',
    async () => {
      const captures: Capture[] = []

      try {
        for (const user of users) {
          // A sandbox of its own: whoever opens a page first owns its edit
          // state, and the next user's editor would be read-only.
          remove()
          drush(`blokkli-sandbox:create ${SANDBOX} --premium`)
          for (const target of TARGETS) {
            const capture: Capture = {
              user,
              target: target.key,
              kind: target.kind,
            }
            try {
              const page = await openEditor(SANDBOX, user, target.path)
              try {
                capture.editMode = await withApp(
                  page,
                  (app) => app.state.editMode.value,
                )
                await openAgentPanel(page)
                const transcript = await getAgentTranscript(page)
                capture.system = transcript.system
                capture.tools = transcript.tools
              } finally {
                await page.close()
              }
            } catch (error) {
              capture.error = String(error).slice(0, 300)
            }
            captures.push(capture)
            console.log(
              `${user} / ${target.key}: ${capture.error ?? `${capture.editMode}, ${capture.tools?.length} tools, ${capture.system?.length} sections`}`,
            )
          }
        }
      } finally {
        remove()
      }

      writeFileSync(OUT!, JSON.stringify(captures, null, 1))
    },
    30 * 60_000,
  )
})
