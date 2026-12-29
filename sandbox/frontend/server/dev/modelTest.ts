import { mkdir, readdir, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { z } from 'zod'

// Stores one conversation of a model test's run as a file of the repository:
// tmp/agent-test/<run>/<time>-<cases>.json. The panel "Model test"
// (blokkli/features/model-test) posts it, and then the conversation's
// pictures (modelTestPicture.ts). The dev server's only
// (server/utils/modelTest.ts).

const recordSchema = z.looseObject({
  run: z.string(),
  startedAt: z.number(),
  cases: z.array(z.number().int().min(1).max(999)).max(50),
})

export default defineEventHandler(async (event) => {
  const { record, run, folder } = await readModelTestRecord(event, recordSchema)
  const time = modelTestTime(record.startedAt)
  const cases = record.cases.length
    ? record.cases.map((id) => `c${twoDigits(id)}`).join('-')
    : 'conversation'

  await mkdir(folder, { recursive: true })

  // A conversation that is stored again, with a case more, replaces its file
  // and its pictures, which follow.
  const earlier = (await readdir(folder)).filter(
    (name) =>
      name.startsWith(`${time}-`) &&
      (name.endsWith('.json') || name.endsWith('.jpg')),
  )
  await Promise.all(earlier.map((name) => rm(join(folder, name))))

  const name = `${time}-${cases}.json`
  await writeModelTestFile(join(folder, name), record)

  return { file: `tmp/agent-test/${run}/${name}` }
})
