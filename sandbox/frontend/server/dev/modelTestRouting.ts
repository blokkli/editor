import { join } from 'node:path'
import { z } from 'zod'

// Stores what the routing picked for the model test's cases as a file of the
// repository: tmp/agent-test/<run>/routing/<time>.json. The panel "Model
// test" (blokkli/features/model-test, "Route the cases") posts it. In a folder
// of its own, so that a run's files stay its conversations. The dev server's
// only (server/utils/modelTest.ts).

const recordSchema = z.looseObject({
  run: z.string(),
  startedAt: z.number(),
  // A probe has no case: only the routing is asked.
  messages: z
    .array(z.looseObject({ case: z.number().int().nullable() }))
    .max(500),
})

export default defineEventHandler(async (event) => {
  const { record, run, folder } = await readModelTestRecord(event, recordSchema)
  const name = `${modelTestTime(record.startedAt)}.json`
  await writeModelTestFile(join(folder, 'routing', name), record)

  return { file: `tmp/agent-test/${run}/routing/${name}` }
})
