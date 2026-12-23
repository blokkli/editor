import { setup } from '@nuxt/test-utils/e2e'
import type { Page } from 'playwright-core'
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest'
import { MAX_SOCKET_MESSAGE } from '../../../../src/modules/agent/runtime/shared/types'
import type { ClientMessage, MockScript } from '#blokkli/agent/shared/types'
import {
  getAgentTranscript,
  openAgentPanel,
  provideImages,
  submitAgentPrompt,
  waitForAgentReply,
  withoutNoteRows,
} from '../../support/agent'
import {
  interceptAgentSocket,
  type AgentSocket,
} from '../../support/agentSocket'
import { nextMutation } from '../../support/mutations'
import { dismissMessages, shownMessages } from '../../support/overlays'
import { resetSandbox, sandboxHost, workerSandbox } from '../../support/sandbox'
import {
  editorPath,
  openEditor,
  waitForEditorReady,
  withApp,
} from '../../support/session'
import { openSidebar } from '../../support/sidebar'

const PATH = editorPath('/en/empty', 'empty')

const LOST = "[An image was here. It's no longer available.]"

const reply = (text: string): MockScript[number] => ({
  type: 'agent',
  content: [{ type: 'text', text }],
})

/** Restored after a reload, as a page without a script does it. */
const script: MockScript = [
  { type: 'restore' },
  reply('Reply one.'),
  reply('Reply two.'),
  reply('Reply three.'),
]

/** An image in the browser's database, decoded. */
type KeptImage = {
  conversation: string
  type: string
  width: number
  height: number
}

/**
 * Runs in the page: what the database has of images. `change` empties it, or
 * makes everything in it 31 days older.
 */
function database(change?: 'clear' | 'age'): Promise<KeptImage[]> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('blokkli-agent')
    // The editor makes it: here it's there, or the test reads nothing.
    request.onupgradeneeded = () => request.transaction!.abort()
    request.onerror = () => resolve([])
    request.onsuccess = () => {
      const db = request.result
      const transaction = db.transaction('images', 'readwrite')
      const store = transaction.objectStore('images')
      const all = store.getAll()
      all.onsuccess = () => {
        if (change === 'clear') store.clear()
        if (change === 'age') {
          for (const image of all.result) {
            image.storedAt -= 31 * 24 * 60 * 60 * 1000
            store.put(image)
          }
        }
      }
      transaction.onerror = () => reject(transaction.error)
      transaction.oncomplete = async () => {
        db.close()
        resolve(
          await Promise.all(
            all.result.map(async ({ conversation, blob }) => {
              const { width, height } = await createImageBitmap(blob)
              return { conversation, type: blob.type, width, height }
            }),
          ),
        )
      }
    }
  })
}

/**
 * Images in the conversation. The user pastes or drops them; the model looks
 * at them. The conversation only names them: the bytes are in the browser,
 * and go to the server with the message and with a restore. The mock model
 * refuses a request that names an image whose bytes the server doesn't have,
 * so a reply says that they arrived.
 */
describe('agent: images in the conversation', async () => {
  const sandbox = workerSandbox()
  await setup({ host: sandboxHost(sandbox) })

  let page: Page
  let socket: AgentSocket
  /** What the editor sent the server, in the current test. */
  let sent: ClientMessage[] = []
  /** The prompts that the routing was asked about, in the current test. */
  let routed: string[] = []

  const input = () => page.locator('[data-test="agent-input"]')
  const chips = () => input().locator('[data-test="agent-image"]')
  const messages = () => page.locator('[data-test="agent-user-message"]')
  const starts = () => sent.filter((message) => message.type === 'start')

  /** What the model has of the user's messages: texts, and images by size. */
  async function seen(): Promise<string[][]> {
    return withoutNoteRows(await getAgentTranscript(page))
      .filter((row) => row.type === 'user' && !row.harness)
      .map((row) =>
        row.seen.flatMap((block) => {
          if (block.type === 'text') return block.text
          return block.type === 'image'
            ? `image ${block.width} × ${block.height}`
            : []
        }),
      )
  }

  async function attach(
    ...args: Parameters<typeof provideImages> extends [Page, ...infer Rest]
      ? Rest
      : never
  ): Promise<void> {
    const before = await chips().count()
    await provideImages(page, ...args)
    await expect.poll(() => chips().count()).toBe(before + args[0].length)
  }

  /** Whether the browser shows the image, and not only its place. */
  const isDrawn = (index = 0) =>
    messages()
      .locator('[data-test="agent-image"] img')
      .nth(index)
      .evaluate((image: HTMLImageElement) => image.naturalWidth > 0)

  /** Sends what is in the input, and waits until the turn is stored. */
  async function send(text: string, answer: string): Promise<string> {
    const stored = nextMutation(
      page,
      'pbAgentConversationUpsert',
      (variables) => variables.dataUser.includes(answer),
    )
    await submitAgentPrompt(page, text)
    await waitForAgentReply(page, answer)
    // The input's row of attachments leaves with a transition.
    await expect.poll(() => chips().count()).toBe(0)
    return (await stored).uuid
  }

  /**
   * Before a conversation that a reload has to find. Drupal has the time of
   * a save in seconds, and a page opens with the latest conversation: not
   * with the test's own if the one before it was saved in the same second.
   */
  const nextSecond = () => page.waitForTimeout(1000 - (Date.now() % 1000))

  /** Decoding an image waits from now on; the returned function ends that. */
  async function holdDecoding(): Promise<() => Promise<void>> {
    const release = await page.evaluateHandle(() => {
      const decode = window.createImageBitmap
      let go = () => {}
      const held = new Promise<void>((resolve) => (go = resolve))
      window.createImageBitmap = async (image: ImageBitmapSource) => {
        await held
        return decode(image)
      }
      return () => {
        window.createImageBitmap = decode
        go()
      }
    })
    return () => release.evaluate((go) => go())
  }

  /** How many images the browser keeps for a conversation. */
  const kept = async (conversation: string) =>
    (await page.evaluate(database, undefined)).filter(
      (image) => image.conversation === conversation,
    ).length

  /** The page anew, with the conversation that it had. */
  async function reload(): Promise<void> {
    await page.reload()
    await waitForEditorReady(page)
    await openSidebar(page, 'agent')
    await messages().first().waitFor()
  }

  beforeAll(async () => {
    resetSandbox(sandbox)
    page = await openEditor(sandbox, 'Anna Keller', PATH, {
      mockScript: script,
    })
    socket = await interceptAgentSocket(page, {
      fromEditor: (message) => sent.push(message),
    })
    page.on('request', (request) => {
      if (request.url().endsWith('/api/blokkli/agent/route')) {
        routed.push(request.postDataJSON().prompt)
      }
    })
  })

  beforeEach(async () => {
    await openAgentPanel(page)
    sent = []
    routed = []
  })

  afterEach(async () => {
    await dismissMessages(page)
    // One by one: the last one leaves with its row, which takes a moment.
    for (let left = await chips().count(); left > 0; left--) {
      await input()
        .locator('[data-test="agent-attachment-remove"]')
        .first()
        .click()
      await expect.poll(() => chips().count()).toBe(left - 1)
    }
  })

  afterAll(async () => {
    await page.close()
  })

  it('go to the model with the words they were pasted beside', async () => {
    await attach([{ color: 'teal' }])
    await send('What is this?', 'Reply one.')

    expect(await messages().locator('[data-test="agent-image"]').count()).toBe(
      1,
    )
    expect(await isDrawn()).toBe(true)
    // The image first: the words are about it.
    expect(await seen()).toEqual([['image 40 × 30', 'What is this?']])
  })

  it('can be a message of their own, and the first words are routed', async () => {
    const titles: string[] = []
    const stored = nextMutation(
      page,
      'pbAgentConversationUpsert',
      (variables) => {
        titles.push(variables.title)
        return variables.dataUser.includes('Reply two.')
      },
    )
    await attach([{ color: 'red' }, { color: 'blue' }])
    await send('', 'Reply one.')
    expect(await seen()).toEqual([['image 40 × 30', 'image 40 × 30']])
    expect(routed).toEqual([])

    await send('Make it shorter', 'Reply two.')
    expect(routed).toEqual(['Make it shorter'])
    // The conversation has a title before it has words.
    await stored
    expect(titles[0]).not.toBe('')
    expect(titles.at(-1)).toBe('Make it shorter')

    await send('And friendlier', 'Reply three.')
    expect(routed).toEqual(['Make it shorter'])
  })

  it('are scaled to what a model takes, and kept as JPEG', async () => {
    await attach([{ color: 'olive', width: 3000, height: 1500 }], {
      as: 'drop',
    })
    const conversation = await send('And this?', 'Reply one.')

    expect(await seen()).toEqual([['image 2576 × 1288', 'And this?']])
    const kept = await page.evaluate(database, undefined)
    expect(kept.filter((image) => image.conversation === conversation)).toEqual(
      [{ conversation, type: 'image/jpeg', width: 2576, height: 1288 }],
    )
  })

  it('can be more together than a message of the WebSocket', async () => {
    const size = { width: 2200, height: 1300 }
    await attach(
      Array.from({ length: 6 }, () => ({
        color: 'white',
        noise: true,
        ...size,
      })),
    )
    await send('Compare them', 'Reply one.')

    expect(await seen()).toEqual([
      [...Array.from({ length: 6 }, () => 'image 2200 × 1300'), 'Compare them'],
    ])
    const lengths = sent.flatMap((message) =>
      message.type === 'image' ? message.image.data.length : [],
    )
    expect(lengths.reduce((a, b) => a + b)).toBeGreaterThan(MAX_SOCKET_MESSAGE)
  })

  it('count only where the clipboard has no text beside them', async () => {
    // As Word and Excel copy a text: its picture comes along.
    await provideImages(page, [{ color: 'teal' }], {
      html: '<table><tr><td>Opening hours</td></tr></table>',
    })
    // As a browser copies an image: its markup has no text.
    await attach([{ color: 'green' }], {
      html: '<meta charset="utf-8"><img src="https://example.com/a.png" alt="A">',
    })
    expect(await chips().count()).toBe(1)
  })

  it('are attached once each, ten at most', async () => {
    const colors = Array.from({ length: 12 }, (_, i) => `rgb(${i * 20} 0 0)`)
    await attach(colors.slice(0, 2).map((color) => ({ color })))
    await provideImages(
      page,
      colors.map((color) => ({ color })),
    )
    await expect.poll(() => chips().count()).toBe(10)
    await expect
      .poll(async () => (await shownMessages(page)).map(({ text }) => text))
      .toEqual([expect.stringContaining('10')])
  })

  it('are ten at most also when they are pasted at the same time', async () => {
    const colors = Array.from({ length: 11 }, (_, i) => `rgb(0 ${i * 20} 0)`)
    await attach(colors.slice(0, 9).map((color) => ({ color })))
    const release = await holdDecoding()
    await provideImages(page, [{ color: colors[9]! }])
    await provideImages(page, [{ color: colors[10]! }])
    await release()

    await expect
      .poll(async () => (await shownMessages(page)).map(({ text }) => text))
      .toEqual([expect.stringContaining('10')])
    expect(await chips().count()).toBe(10)
  })

  it('say so when the browser cannot read a file', async () => {
    await provideImages(
      page,
      [
        { color: 'red', name: 'photo.heic', broken: true },
        { color: 'navy', name: 'good.png' },
      ],
      { as: 'drop' },
    )
    await expect.poll(() => chips().count()).toBe(1)
    await expect
      .poll(async () => (await shownMessages(page)).map(({ text }) => text))
      .toEqual([expect.stringMatching(/photo\.heic$/)])
  })

  it('are waited for by the message', async () => {
    const release = await holdDecoding()
    const submit = page.locator('[data-test="agent-submit"]')
    await input().locator('textarea').fill('What is this?')
    expect(await submit.isEnabled()).toBe(true)

    await provideImages(page, [{ color: 'teal' }])
    await expect.poll(() => submit.isEnabled()).toBe(false)
    await release()
    await expect.poll(() => submit.isEnabled()).toBe(true)
    expect(await chips().count()).toBe(1)
    await input().locator('textarea').fill('')
  })

  it('are still there after a reload', async () => {
    await nextSecond()
    await attach([{ color: 'teal' }])
    await send('What is this?', 'Reply one.')
    sent = []
    await reload()

    expect(await isDrawn()).toBe(true)
    // The server has no earlier session: it gets the bytes before the
    // restore, each in a message of its own.
    expect(
      sent.map(({ type }) => type).filter((type) => type !== 'ping'),
    ).toEqual(['init', 'image', 'restore_conversation'])
    await send('And its colour?', 'Reply two.')
    expect(await seen()).toEqual([
      ['image 40 × 30', 'What is this?'],
      ['And its colour?'],
    ])
  })

  it.each(['clear', 'age'] as const)(
    'are told as gone when the browser no longer has them (%s)',
    async (change) => {
      await nextSecond()
      await attach([{ color: 'teal' }])
      await send('What is this?', 'Reply one.')
      await page.evaluate(database, change)
      await reload()

      expect(
        await messages().locator('[data-test="agent-image-missing"]').count(),
      ).toBe(1)
      await send('And its colour?', 'Reply two.')
      expect(await seen()).toEqual([
        [LOST, 'What is this?'],
        ['And its colour?'],
      ])

      // Sent once more, still without it.
      const message = messages().first()
      await message.hover()
      await message.locator('[data-test="agent-message-retry"]').click()
      await expect.poll(seen).toEqual([[LOST, 'What is this?']])
      await waitForAgentReply(page, 'Reply one.')
    },
  )

  it('stay with a message that is sent again or edited', async () => {
    await attach([{ color: 'teal' }])
    await send('What is this?', 'Reply one.')
    const message = messages().first()

    await message.hover()
    await message.locator('[data-test="agent-message-retry"]').click()
    await expect.poll(() => starts().length).toBe(2)
    await waitForAgentReply(page, 'Reply one.')
    expect(await seen()).toEqual([['image 40 × 30', 'What is this?']])

    await message.hover()
    await message.locator('[data-test="agent-message-edit"]').click()
    await page
      .locator('[data-test="agent-message-edit-input"]')
      .fill('Describe it')
    await page.locator('[data-test="agent-message-edit-save"]').click()
    await expect.poll(seen).toEqual([['image 40 × 30', 'Describe it']])
    await waitForAgentReply(page, 'Reply one.')
    expect(await isDrawn()).toBe(true)
  })

  it('are deleted with their conversation', async () => {
    await attach([{ color: 'teal' }])
    const conversation = await send('What is this?', 'Reply one.')
    expect(await kept(conversation)).toBe(1)

    await page.locator('[data-test="agent-more"]').click()
    await page.locator('[data-test="agent-show-conversations"]').click()
    const item = page.locator(`[data-test-uuid="${conversation}"]`)
    const deleteItem = async () => {
      await item.hover()
      await item.locator('[data-test="agent-conversation-delete"]').click()
    }

    // Drupal couldn't delete it: the conversation is still there, with them.
    const DELETE = '**/mutation/pbAgentConversationDelete*'
    await page.route(DELETE, (route) =>
      route.fulfill({ json: { data: { result: { success: false } } } }),
    )
    const listed = page.waitForResponse(/query\/pbAgentConversations\b/)
    await deleteItem()
    await listed
    await item.waitFor()
    expect(await kept(conversation)).toBe(1)

    await page.unroute(DELETE)
    await deleteItem()
    await item.waitFor({ state: 'detached' })
    await page.locator('[data-test="panel-sheet-close"]').click()
    await expect.poll(() => kept(conversation)).toBe(0)
  })

  it('are deleted after a month, also when no image is needed', async () => {
    await attach([{ color: 'teal' }])
    const conversation = await send('What is this?', 'Reply one.')
    await page.locator('[data-test="agent-new-conversation"]').click()
    await nextSecond()
    await send('Something else', 'Reply one.')
    await page.evaluate(database, 'age' as const)
    expect(await kept(conversation)).toBe(1)

    await reload()
    expect(await page.locator('[data-test="agent-image"]').count()).toBe(0)
    await expect.poll(() => kept(conversation)).toBe(0)
  })

  describe('that are still being read', () => {
    /** Reading an image waits from now on; the returned function lets it go. */
    async function holdReading(): Promise<() => Promise<void>> {
      const held = await page.evaluateHandle(() => {
        const read = FileReader.prototype.readAsDataURL
        const waiting: (() => void)[] = []
        FileReader.prototype.readAsDataURL = function (blob) {
          waiting.push(() => read.call(this, blob))
        }
        return {
          count: () => waiting.length,
          release: () => {
            FileReader.prototype.readAsDataURL = read
            for (const go of waiting) go()
          },
        }
      })
      await attach([{ color: 'teal' }])
      await submitAgentPrompt(page, 'What is this?')
      await expect.poll(() => held.evaluate((h) => h.count())).toBe(1)
      return () => held.evaluate((h) => h.release())
    }

    it('are not sent after a stop', async () => {
      const release = await holdReading()
      // Before the server has answered the stop.
      const letThrough = socket.holdServer()
      await page.locator('[data-test="agent-cancel"]').click()
      await release()
      letThrough()

      await page.locator('[data-test="agent-submit"]').waitFor()
      // The conversation goes on: what was stopped never reached it.
      await send('Something else', 'Reply one.')
      expect(starts().map((start) => start.prompt)).toEqual(['Something else'])
    })

    it('are not sent into another conversation', async () => {
      const release = await holdReading()
      await page.locator('[data-test="agent-new-conversation"]').click()
      await release()

      await send('Something else', 'Reply one.')
      expect(starts().map((start) => start.prompt)).toEqual(['Something else'])
      expect(await seen()).toEqual([['Something else']])
    })
  })

  // Last: the page has no database from here on.
  it('are sent without the database, and gone after a reload', async () => {
    await page.addInitScript(() => {
      IDBFactory.prototype.open = () => {
        throw new DOMException('Refused.', 'SecurityError')
      }
    })
    await page.reload()
    await waitForEditorReady(page)
    await openAgentPanel(page)
    await nextSecond()
    await attach([{ color: 'purple' }])
    await send('What is this?', 'Reply one.')
    expect(await seen()).toEqual([['image 40 × 30', 'What is this?']])

    await reload()
    expect(
      await messages().locator('[data-test="agent-image-missing"]').count(),
    ).toBe(1)
  })
})

/**
 * A summary replaces the messages before it, with their images: the panel
 * still shows them, the server no longer needs them.
 */
describe('agent: images from before a summary', async () => {
  const sandbox = workerSandbox()
  await setup({ host: sandboxHost(sandbox) })

  const withTokens = (text: string, inputTokens: number) => ({
    ...reply(text),
    usage: { inputTokens, outputTokens: 5 },
  })

  it('are shown after a reload, and not sent again', async () => {
    resetSandbox(sandbox)
    const page = await openEditor(sandbox, 'Anna Keller', PATH, {
      mockScript: [
        { type: 'restore' },
        { type: 'ceiling', tokens: 1000 },
        { type: 'summary', content: 'The user sent a picture.' },
        withTokens('Reply one.', 300),
        withTokens('Reply two.', 1100),
        reply('Reply three.'),
      ] as MockScript,
    })
    let isReloaded = false
    const restores: ClientMessage[] = []
    await interceptAgentSocket(page, {
      fromEditor(message) {
        if (isReloaded && message.type !== 'ping') restores.push(message)
      },
    })
    await openAgentPanel(page)

    await provideImages(page, [{ color: 'teal' }])
    const image = page.locator('[data-test="agent-image"]')
    await image.waitFor()
    await submitAgentPrompt(page, 'What is this?')
    await waitForAgentReply(page, 'Reply one.')
    await submitAgentPrompt(page, 'And its colour?')
    await waitForAgentReply(page, 'Reply two.')
    const stored = nextMutation(
      page,
      'pbAgentConversationUpsert',
      (variables) => variables.dataUser.includes('Reply three.'),
    )
    await submitAgentPrompt(page, 'And its size?')
    await waitForAgentReply(page, 'Reply three.')
    await stored

    isReloaded = true
    await page.reload()
    await waitForEditorReady(page)
    await openSidebar(page, 'agent')
    await image.waitFor()
    expect(restores.map((message) => message.type)).toEqual([
      'init',
      'restore_conversation',
    ])
    await page.close()
  })
})

/** The dialog of all conversations, for who may manage them. */
describe('agent: images of a conversation deleted in the admin', async () => {
  const sandbox = workerSandbox()
  await setup({ host: sandboxHost(sandbox) })

  it('are deleted from this browser', async () => {
    resetSandbox(sandbox)
    const page = await openEditor(sandbox, 'admin', PATH, {
      mockScript: script,
    })
    await openAgentPanel(page)
    await provideImages(page, [{ color: 'teal' }])
    await page.locator('[data-test="agent-image"]').waitFor()
    const stored = nextMutation(page, 'pbAgentConversationUpsert')
    await submitAgentPrompt(page, 'What is this?')
    await waitForAgentReply(page, 'Reply one.')
    const { uuid } = await stored
    expect(await page.evaluate(database, undefined)).toHaveLength(1)

    page.on('dialog', (confirmation) => confirmation.accept())
    await withApp(page, (app) =>
      app.ui.openDialog({ id: 'agentConversations', alignment: 'center' }),
    )
    const remove = page.locator(
      `[data-test="agent-admin-conversation-delete"][data-test-uuid="${uuid}"]`,
    )
    await remove.click()
    await remove.waitFor({ state: 'detached' })
    await expect.poll(() => page.evaluate(database, undefined)).toEqual([])
    await page.close()
  })
})
