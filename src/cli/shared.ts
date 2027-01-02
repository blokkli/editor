// What the commands of `blokkli` share. Relative imports and the package's
// dependencies only: the published CLI is bundled without blökkli's aliases.

import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

/** The project's directory: its `.env` is read from there. */
export const cwdArg = {
  cwd: {
    type: 'string',
    description: "The project's directory, for its .env",
    default: '.',
  },
} as const

/**
 * The project's `.env`, as Nuxt reads it: a variable already set wins. Unlike
 * Nuxt's loader, `${VAR}` isn't expanded. Nothing without the file. Returns
 * whether there was one.
 */
export function loadEnv(cwd: string): boolean {
  const path = resolve(cwd, '.env')
  // Bun before 1.4 doesn't have it.
  const loadEnvFile = (process as { loadEnvFile?: (path: string) => void })
    .loadEnvFile
  try {
    if (loadEnvFile) {
      loadEnvFile(path)
    } else {
      readEnvFile(path)
    }
    return true
  } catch (e) {
    if (errorCode(e) !== 'ENOENT') throw e
    return false
  }
}

/** `KEY=value` lines, as `process.loadEnvFile` reads them. */
export function readEnvFile(path: string): void {
  for (const line of readFileSync(path, 'utf8').split('\n')) {
    const text = line.trim()
    const at = text.indexOf('=')
    if (text.startsWith('#') || at < 1) continue
    const key = text
      .slice(0, at)
      .replace(/^export /, '')
      .trim()
    if (!/^[\w.-]+$/.test(key) || process.env[key] !== undefined) continue
    let value = text.slice(at + 1).trim()
    const quote = value[0]
    if (
      (quote === '"' || quote === "'" || quote === '`') &&
      value.length > 1 &&
      value.endsWith(quote)
    ) {
      value = value.slice(1, -1)
    } else if (value.includes(' #')) {
      value = value.slice(0, value.indexOf(' #')).trimEnd()
    }
    process.env[key] = value
  }
}

/**
 * A system error's code: Node's fetch puts it on the cause, Bun's on the
 * error itself.
 */
export function errorCode(error: unknown): string | undefined {
  const of = (value: unknown): string | undefined =>
    value && typeof value === 'object' && 'code' in value
      ? String(value.code)
      : undefined
  const cause =
    error && typeof error === 'object' && 'cause' in error
      ? error.cause
      : undefined
  return of(cause) ?? of(error)
}
