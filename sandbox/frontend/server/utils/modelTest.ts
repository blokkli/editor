import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type { H3Event } from 'h3'
import type { z } from 'zod'

// What the routes of the agent's model test share (server/dev/): each stores
// what the panel "Model test" posts as a file of the repository, below
// tmp/agent-test/<run>/.
//
// Only the dev server has these routes (`serverHandlers` in nuxt.config.ts):
// they write what a client sends to the disk. A file's name is made here, of
// letters, digits and hyphens.

/** A name's part: lowercase letters, digits and hyphens. */
function slug(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
}

/** A number in two digits: 7 is "07". */
export function twoDigits(value: number): string {
  return String(value).padStart(2, '0')
}

/** A time of day as a name's part: "094817". */
export function modelTestTime(at: number): string {
  const time = new Date(at)
  return [time.getHours(), time.getMinutes(), time.getSeconds()]
    .map(twoDigits)
    .join('')
}

/**
 * What a request posts, with its run's name and folder. Refused before its
 * body is read unless it's one to the dev server, with a JSON body.
 */
export async function readModelTestRecord<T extends { run: string }>(
  event: H3Event,
  schema: z.ZodType<T>,
): Promise<{ record: T; run: string; folder: string }> {
  const directory = useRuntimeConfig(event).modelTestDirectory
  if (!import.meta.dev || !directory) {
    throw createError({ statusCode: 404 })
  }
  // A page of another site can post a form or plain text here, never JSON.
  if (!getHeader(event, 'content-type')?.startsWith('application/json')) {
    throw createError({ statusCode: 415 })
  }
  const record = schema.parse(await readBody(event))
  const run = slug(record.run) || 'run'
  return { record, run, folder: join(directory, run) }
}

/** Writes a record as a file, with the time it was saved. */
export async function writeModelTestFile(
  path: string,
  record: object,
): Promise<void> {
  await mkdir(dirname(path), { recursive: true })
  await writeFile(
    path,
    JSON.stringify({ ...record, savedAt: new Date().toISOString() }, null, 2),
  )
}
