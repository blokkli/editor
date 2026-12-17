// `blokkli composition compile`: compiles and signs composition sources
// through a running app's compile route, which checks them against the
// project (its components, tokens and icons) and holds the private key. The
// CLI only needs the app's auth secret, for a token.

import { readFile, writeFile } from 'node:fs/promises'
import { basename, join, resolve } from 'node:path'
import { defineCommand } from 'citty'
import { joinURL } from 'ufo'
import { createAuthToken } from '../../../runtime/server/helpers/authToken'
import {
  COMPOSITION_COMPILE_ROUTE,
  COMPOSITION_NO_KEY_MESSAGE,
} from '../runtime/shared/format'
import type {
  CompositionPlacedParagraph,
  CompositionCompileResponse,
  CompositionMessage,
  CompositionTextRole,
} from '../runtime/shared/format'
import { cwdArg, errorCode, loadEnv } from '../../../cli/shared'

/**
 * What a source compiled to: the option's value, ready to store as it is (the
 * signed output, `JSON.stringify(StoredComposition)`), the source as stored
 * beside it, and what to place.
 */
export type CompiledFile = {
  value: string
  /**
   * The route's: without the placed paragraphs' values. Its `scopeOf` is the
   * output's scope.
   */
  source: string
  children: CompositionPlacedParagraph[]
  /** The texts the source refers to, by key: the paragraph's field holds them. */
  texts: Record<string, CompositionTextRole>
  warnings: CompositionMessage[]
}

export type CompileFilesResult = {
  /** By the file's name without `.composition`. */
  results: Record<string, CompiledFile>
  /** The compiler's messages and the failures, one line each. */
  messages: string[]
  ok: boolean
}

/** The codes of a request that reached nothing (Bun before 1.4: its own). */
const UNREACHABLE = new Set([
  'ECONNREFUSED',
  'ENOTFOUND',
  'ETIMEDOUT',
  'EHOSTUNREACH',
  'ConnectionRefused',
  'FailedToOpenSocket',
])

type Answer =
  | { response: CompositionCompileResponse }
  /** The app can't compile anything: no use trying the other files. */
  | { failure: string }

async function readJson(response: Response): Promise<unknown> {
  if (!response.headers.get('content-type')?.includes('json')) return null
  try {
    return await response.json()
  } catch {
    return null
  }
}

/**
 * What the app says went wrong: h3's error answer has a `message` (in dev an
 * unhandled error's cause, in production "Server Error") and a
 * `statusMessage`; Nuxt's dev server's only a `message`.
 */
function errorMessage(body: unknown): string {
  if (!body || typeof body !== 'object') return ''
  for (const key of ['message', 'statusMessage']) {
    const value: unknown = Reflect.get(body, key)
    if (typeof value === 'string' && value.trim()) return value.trim()
  }
  return ''
}

function isCompileResponse(body: unknown): body is CompositionCompileResponse {
  return (
    !!body &&
    typeof body === 'object' &&
    'success' in body &&
    typeof body.success === 'boolean'
  )
}

async function post(
  endpoint: string,
  secret: string,
  source: string,
): Promise<Answer> {
  let response: Response
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json',
      },
      body: JSON.stringify({
        authToken: createAuthToken(secret, 'composition'),
        source,
      }),
      redirect: 'manual',
    })
  } catch (e) {
    const code = errorCode(e)
    if (code && UNREACHABLE.has(code)) {
      return { failure: `nothing answers at ${endpoint}: is the app running?` }
    }
    const reason = e instanceof Error ? e.message : String(e)
    return {
      failure: `the request to ${endpoint} failed${code ? ` (${code})` : ''}: ${reason}`,
    }
  }
  const body = await readJson(response)
  if (response.ok && isCompileResponse(body)) return { response: body }
  const message = errorMessage(body)
  const status = `${response.status}${message ? `: ${message}` : ''}`
  switch (response.status) {
    case 401:
      return {
        failure: `the app refused the token (401): is NUXT_BLOKKLI_AUTH_SECRET the app's?`,
      }
    case 404:
      return {
        failure: `no compile route at ${endpoint} (404): is the composition module enabled there, and the URL right?`,
      }
    case 503:
      if (message === COMPOSITION_NO_KEY_MESSAGE) {
        return {
          failure: `the app has no key to sign with (${status}): set NUXT_BLOKKLI_COMPOSITION_PRIVATE_KEY there.`,
        }
      }
      // Nuxt's dev server while it starts.
      if (response.headers.has('retry-after')) {
        return {
          failure: `the app isn't ready yet (${status}): try again once it is.`,
        }
      }
      break
    case 400:
      return {
        failure: `the app refused the request (${status}). With nuxt-security, its XSS validator refuses the compile route unless the route is exempt.`,
      }
    case 413:
      return {
        failure: `the source is over the app's request size limit (${status}).`,
      }
  }
  if (response.status >= 500) {
    return {
      failure: `the app failed (${status}). Its server log has the details.`,
    }
  }
  const location = response.headers.get('location')
  return {
    failure: `the app answered ${status}${location ? `, a redirect to ${location}` : ''}, not a compiled composition: is ${endpoint} the app's compile route?`,
  }
}

function formatMessage(
  path: string,
  kind: 'error' | 'warning',
  message: CompositionMessage,
): string {
  const at = message.line
    ? `:${message.line}${message.column !== undefined ? `:${message.column}` : ''}`
    : ''
  return `${path}${at}: ${kind}: ${message.message}`
}

/**
 * Compiles and signs each source through the app's compile route. Every file
 * is reported; once the app itself fails (no answer, a refused token), the
 * rest aren't tried.
 */
export async function compileFiles(options: {
  /** The running app (`http://localhost:3000`). */
  url: string
  /** The app's auth secret (`NUXT_BLOKKLI_AUTH_SECRET`). */
  secret: string
  files: { path: string; source: string }[]
  /** Warnings fail too. */
  strict?: boolean
}): Promise<CompileFilesResult> {
  const endpoint = joinURL(options.url, COMPOSITION_COMPILE_ROUTE)
  const results: Record<string, CompiledFile> = {}
  const messages: string[] = []
  const names = new Map<string, string>()
  let ok = true
  for (const file of options.files) {
    const name = basename(file.path).replace(/\.composition$/, '')
    const taken = names.get(name)
    if (taken) {
      messages.push(
        `${file.path}: error: its name "${name}" is ${taken}'s too.`,
      )
      ok = false
      continue
    }
    names.set(name, file.path)
    const answer = await post(endpoint, options.secret, file.source)
    if ('failure' in answer) {
      messages.push(`${file.path}: error: ${answer.failure}`)
      ok = false
      break
    }
    const response = answer.response
    for (const warning of response.warnings) {
      messages.push(formatMessage(file.path, 'warning', warning))
    }
    if (!response.success) {
      for (const error of response.errors) {
        messages.push(formatMessage(file.path, 'error', error))
      }
      ok = false
      continue
    }
    if (options.strict && response.warnings.length) ok = false
    results[name] = {
      value: JSON.stringify(response.value),
      source: response.source,
      children: response.children,
      texts: response.texts,
      warnings: response.warnings,
    }
  }
  return { results, messages, ok }
}

/**
 * The app's auth secret, from the environment or the project's `.env`; when
 * it's missing, where it was looked for.
 */
export function authSecret(
  cwd: string,
): { secret: string } | { error: string } {
  const name = 'NUXT_BLOKKLI_AUTH_SECRET'
  const dir = resolve(cwd)
  const found = loadEnv(dir)
  const secret = process.env[name]
  if (secret) return { secret }
  return {
    error: found
      ? `${name} isn't set, neither in the environment nor in ${join(dir, '.env')}.`
      : `${name} isn't set, and ${dir} has no .env: run the command in the app's directory, or name it with --cwd.`,
  }
}

export default defineCommand({
  meta: {
    name: 'compile',
    description:
      "Compile and sign composition sources through a running app's compile route",
  },
  args: {
    ...cwdArg,
    files: {
      type: 'positional',
      description: 'The .composition files',
      required: true,
    },
    url: {
      type: 'string',
      description: 'The running app',
      default: 'http://localhost:3000',
    },
    out: {
      type: 'string',
      description: 'Write the signed values here instead of to stdout',
    },
    strict: {
      type: 'boolean',
      description: 'Fail on warnings too',
      default: false,
    },
  },
  async run({ args }) {
    const auth = authSecret(args.cwd)
    if ('error' in auth) {
      console.error(auth.error)
      process.exitCode = 1
      return
    }
    const secret = auth.secret
    const files: { path: string; source: string }[] = []
    for (const path of args._) {
      try {
        files.push({ path, source: await readFile(resolve(path), 'utf8') })
      } catch (e) {
        console.error(`${path}: error: ${e instanceof Error ? e.message : e}`)
        process.exitCode = 1
        return
      }
    }
    const { results, messages, ok } = await compileFiles({
      url: args.url,
      secret,
      files,
      strict: args.strict,
    })
    for (const message of messages) console.error(message)
    if (!ok) {
      process.exitCode = 1
      return
    }
    const json = `${JSON.stringify(results, null, 2)}\n`
    if (args.out) {
      await writeFile(resolve(args.out), json)
      console.error(`Compiled ${Object.keys(results).length} into ${args.out}.`)
    } else {
      process.stdout.write(json)
    }
  },
})
