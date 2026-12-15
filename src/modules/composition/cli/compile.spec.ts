import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { Server, ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { validateAuthToken } from '../../../runtime/server/helpers/authToken'
import { errorCode } from '../../../cli/shared'
import { COMPOSITION_NO_KEY_MESSAGE } from '../runtime/shared/format'
import { authSecret, compileFiles } from './compile'

// A stand-in for the app's compile route, which answers as h3 does.

const SECRET = 'cli-secret'

type Handler = (
  body: { authToken?: string; source?: string },
  res: ServerResponse,
) => void

let handler: Handler
let server: Server
let url: string

function json(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { 'content-type': 'application/json' })
  res.end(JSON.stringify(body))
}

function h3Error(
  res: ServerResponse,
  status: number,
  statusMessage: string,
  message = statusMessage,
) {
  json(res, status, { statusCode: status, statusMessage, message })
}

beforeAll(async () => {
  server = createServer((req, res) => {
    let data = ''
    req.on('data', (chunk) => (data += chunk))
    req.on('end', () => {
      if (
        req.url !== '/api/blokkli/composition/compile' ||
        req.method !== 'POST'
      ) {
        return h3Error(res, 404, 'Page Not Found')
      }
      const body = JSON.parse(data)
      if (!validateAuthToken(body.authToken, SECRET, 'composition')) {
        return h3Error(res, 401, 'Unauthorized')
      }
      handler(body, res)
    })
  })
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})

afterAll(() => {
  server.closeAllConnections()
  server.close()
})

const value = { compiled: '{}', signature: 'sig', kid: 'k1' }
const children = [{ key: 'hero', bundle: 'image', fields: { media: '1' } }]
const texts = { title: 'plain' }

const compiling: Handler = (body, res) => {
  if (body.source?.includes('<bad')) {
    return json(res, 200, {
      success: false,
      errors: [{ message: '<bad> is not allowed.', line: 2, column: 3 }],
      warnings: [],
    })
  }
  json(res, 200, {
    success: true,
    value,
    // The stand-in stores the source as it came.
    source: body.source,
    children,
    texts,
    lines: [1],
    warnings: body.source?.includes('warn')
      ? [{ message: 'Careful.', line: 1, column: 0 }]
      : [],
  })
}

function files(...sources: [string, string][]) {
  return sources.map(([path, source]) => ({ path, source }))
}

describe('compileFiles', () => {
  it('compiles each file, by its name', async () => {
    handler = compiling
    const result = await compileFiles({
      url,
      secret: SECRET,
      files: files(
        ['content/hero.composition', '<p>Hi</p>'],
        ['content/info.composition', '<p>Info</p>'],
      ),
    })
    expect(result).toEqual({
      ok: true,
      messages: [],
      // The value as the option stores it, the source as the route returned it.
      results: {
        hero: {
          value: JSON.stringify(value),
          source: '<p>Hi</p>',
          children,
          texts,
          warnings: [],
        },
        info: {
          value: JSON.stringify(value),
          source: '<p>Info</p>',
          children,
          texts,
          warnings: [],
        },
      },
    })
  })

  it("reports the compiler's errors with their place", async () => {
    handler = compiling
    const result = await compileFiles({
      url,
      secret: SECRET,
      files: files(['a.composition', '<p>\n  <bad />\n</p>']),
    })
    expect(result.ok).toBe(false)
    expect(result.results).toEqual({})
    expect(result.messages).toEqual([
      'a.composition:2:3: error: <bad> is not allowed.',
    ])
  })

  it('fails on warnings only when strict', async () => {
    handler = compiling
    const source = files(['a.composition', '<p>warn</p>'])
    const lenient = await compileFiles({ url, secret: SECRET, files: source })
    expect(lenient.ok).toBe(true)
    expect(lenient.messages).toEqual(['a.composition:1:0: warning: Careful.'])
    const strict = await compileFiles({
      url,
      secret: SECRET,
      files: source,
      strict: true,
    })
    expect(strict.ok).toBe(false)
  })

  it('refuses two files with one name', async () => {
    handler = compiling
    const result = await compileFiles({
      url,
      secret: SECRET,
      files: files(['a/x.composition', '<p />'], ['b/x.composition', '<p />']),
    })
    expect(result.ok).toBe(false)
    expect(result.messages).toEqual([
      `b/x.composition: error: its name "x" is a/x.composition's too.`,
    ])
  })

  it('says when the app refuses the token', async () => {
    handler = compiling
    const result = await compileFiles({
      url,
      secret: 'another',
      files: files(['a.composition', '<p />']),
    })
    expect(result.messages.join('\n')).toContain(
      "refused the token (401): is NUXT_BLOKKLI_AUTH_SECRET the app's?",
    )
  })

  it.each([
    [400, 'Bad Request', 'its XSS validator refuses the compile route'],
    [404, 'Page Not Found', 'is the composition module enabled there'],
    [413, 'Payload Too Large', "over the app's request size limit"],
    [
      503,
      COMPOSITION_NO_KEY_MESSAGE,
      'set NUXT_BLOKKLI_COMPOSITION_PRIVATE_KEY there',
    ],
  ])('explains a %i, and stops there', async (status, message, text) => {
    handler = (_, res) => h3Error(res, status, message)
    const result = await compileFiles({
      url,
      secret: SECRET,
      files: files(['a.composition', '<p />'], ['b.composition', '<p />']),
    })
    expect(result.ok).toBe(false)
    expect(result.messages).toHaveLength(1)
    expect(result.messages[0]).toContain(text)
  })

  it("says what came back when it isn't a compiled composition", async () => {
    handler = (_, res) => {
      res.writeHead(200, { 'content-type': 'text/html' })
      res.end('<html></html>')
    }
    const page = await compileFiles({
      url,
      secret: SECRET,
      files: files(['a.composition', '<p />']),
    })
    expect(page.messages[0]).toContain(
      'the app answered 200, not a compiled composition',
    )

    handler = (_, res) => {
      res.writeHead(302, { location: '/login' })
      res.end()
    }
    const redirect = await compileFiles({
      url,
      secret: SECRET,
      files: files(['a.composition', '<p />']),
    })
    expect(redirect.messages[0]).toContain('302, a redirect to /login')
  })

  it("shows what failed: the cause in dev, the log's place in production", async () => {
    handler = (_, res) =>
      h3Error(res, 500, 'Server Error', "Cannot find package 'turndown'")
    const dev = await compileFiles({
      url,
      secret: SECRET,
      files: files(['a.composition', '<p />']),
    })
    expect(dev.messages[0]).toContain(
      "the app failed (500: Cannot find package 'turndown'). Its server log has the details.",
    )

    handler = (_, res) => h3Error(res, 500, 'Server Error')
    const production = await compileFiles({
      url,
      secret: SECRET,
      files: files(['a.composition', '<p />']),
    })
    expect(production.messages[0]).toContain(
      'the app failed (500: Server Error). Its server log has the details.',
    )
  })

  it('tells an app that is still starting from one without a key', async () => {
    // Nuxt's dev server, while it starts.
    handler = (_, res) => {
      res.writeHead(503, {
        'content-type': 'application/json',
        'retry-after': '1',
      })
      res.end(
        JSON.stringify({
          error: true,
          status: 503,
          message: 'Starting Nuxt...',
          hint: 'Please retry once the dev server is ready.',
        }),
      )
    }
    const result = await compileFiles({
      url,
      secret: SECRET,
      files: files(['a.composition', '<p />']),
    })
    expect(result.messages).toEqual([
      "a.composition: error: the app isn't ready yet (503: Starting Nuxt...): try again once it is.",
    ])
  })

  it('says nothing answers on a closed port', async () => {
    const closed = createServer()
    await new Promise<void>((done) => closed.listen(0, '127.0.0.1', done))
    const port = (closed.address() as AddressInfo).port
    await new Promise<void>((done) => closed.close(() => done()))
    const result = await compileFiles({
      url: `http://127.0.0.1:${port}`,
      secret: SECRET,
      files: files(['a.composition', '<p />']),
    })
    expect(result.messages[0]).toContain(
      `nothing answers at http://127.0.0.1:${port}/api/blokkli/composition/compile`,
    )
  })

  it('keeps a path prefix of the URL', async () => {
    handler = compiling
    const result = await compileFiles({
      url: `${url}/prefix/`,
      secret: SECRET,
      files: files(['a.composition', '<p />']),
    })
    // The stand-in has no route under the prefix.
    expect(result.messages[0]).toContain(
      `${url}/prefix/api/blokkli/composition/compile (404)`,
    )
  })
})

describe('errorCode', () => {
  it("reads Node's code on the cause, and Bun's on the error", () => {
    expect(
      errorCode(
        Object.assign(new TypeError('fetch failed'), {
          cause: { code: 'ECONNREFUSED' },
        }),
      ),
    ).toBe('ECONNREFUSED')
    expect(
      errorCode(
        Object.assign(new TypeError('Unable to connect'), {
          code: 'ECONNREFUSED',
        }),
      ),
    ).toBe('ECONNREFUSED')
    expect(errorCode(new TypeError('fetch failed'))).toBeUndefined()
  })
})

describe('authSecret', () => {
  const NAME = 'NUXT_BLOKKLI_AUTH_SECRET'
  const outside = process.env[NAME]

  beforeEach(() => {
    Reflect.deleteProperty(process.env, NAME)
  })

  afterEach(() => {
    Reflect.deleteProperty(process.env, NAME)
    Reflect.deleteProperty(process.env, 'BK_OTHER')
    if (outside !== undefined) process.env[NAME] = outside
  })

  function project(env?: string): string {
    const dir = mkdtempSync(join(tmpdir(), 'blokkli-secret-'))
    if (env !== undefined) writeFileSync(join(dir, '.env'), env)
    return dir
  }

  it('reads it from the .env', () => {
    expect(authSecret(project(`${NAME}=from-file\n`))).toEqual({
      secret: 'from-file',
    })
  })

  it('names the directory without a .env, and --cwd', () => {
    const dir = project()
    expect(authSecret(dir)).toEqual({
      error: `${NAME} isn't set, and ${dir} has no .env: run the command in the app's directory, or name it with --cwd.`,
    })
  })

  it('names the .env without the secret', () => {
    const dir = project('BK_OTHER=1\n')
    expect(authSecret(dir)).toEqual({
      error: `${NAME} isn't set, neither in the environment nor in ${join(dir, '.env')}.`,
    })
  })
})
