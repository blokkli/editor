import { mkdir, readdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { z } from 'zod'

// Stores one conversation of a model test's run as a file of the repository:
// tmp/agent-test/<run>/<time>-<cases>.json. The panel "Model test"
// (blokkli/features/model-test) posts it.
//
// Only the dev server has this route (`serverHandlers` in nuxt.config.ts): it
// writes what a client sends to the disk. A file's name is made here, of
// letters, digits and hyphens.

const recordSchema = z.looseObject({
  run: z.string(),
  startedAt: z.number(),
  cases: z.array(z.number().int().min(1).max(999)).max(50),
})

/** A name's part: lowercase letters, digits and hyphens. */
function slug(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
}

function two(value: number): string {
  return String(value).padStart(2, '0')
}

export default defineEventHandler(async (event) => {
  const directory = useRuntimeConfig(event).modelTestDirectory
  if (!import.meta.dev || !directory) {
    throw createError({ statusCode: 404 })
  }
  // A page of another site can post a form or plain text here, never JSON.
  if (!getHeader(event, 'content-type')?.startsWith('application/json')) {
    throw createError({ statusCode: 415 })
  }

  const record = recordSchema.parse(await readBody(event))
  const run = slug(record.run) || 'run'
  const started = new Date(record.startedAt)
  const time = [started.getHours(), started.getMinutes(), started.getSeconds()]
    .map(two)
    .join('')
  const cases = record.cases.length
    ? record.cases.map((id) => `c${two(id)}`).join('-')
    : 'conversation'

  const folder = join(directory, run)
  await mkdir(folder, { recursive: true })

  // A conversation that is stored again, with a case more, replaces its file.
  const earlier = (await readdir(folder)).filter(
    (name) => name.startsWith(`${time}-`) && name.endsWith('.json'),
  )
  await Promise.all(earlier.map((name) => rm(join(folder, name))))

  const name = `${time}-${cases}.json`
  await writeFile(
    join(folder, name),
    JSON.stringify({ ...record, savedAt: new Date().toISOString() }, null, 2),
  )

  return { file: `tmp/agent-test/${run}/${name}` }
})
