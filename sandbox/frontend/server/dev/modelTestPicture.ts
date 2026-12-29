import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { z } from 'zod'

// Stores one picture of a conversation of a model test's run beside the
// conversation's file: tmp/agent-test/<run>/<time>-<n>-<width>x<height>.jpg.
// The pictures are what the model was sent: a screenshot that a tool took, an
// image of the user. The conversation's file only names them. The panel
// "Model test" (blokkli/features/model-test) posts them after that file, one
// request each. The dev server's only (server/utils/modelTest.ts).

const pictureSchema = z.object({
  run: z.string(),
  startedAt: z.number(),
  /** Its place among the conversation's pictures, from 1. */
  index: z.number().int().min(1).max(999),
  width: z.number().int().min(1).max(10_000),
  height: z.number().int().min(1).max(10_000),
  /** A JPEG, base64. */
  data: z.string().regex(/^[A-Za-z0-9+/]+=*$/),
})

export default defineEventHandler(async (event) => {
  const { record, run, folder } = await readModelTestRecord(
    event,
    pictureSchema,
  )
  const bytes = Buffer.from(record.data, 'base64')
  // A JPEG's first bytes: nothing else is written under that name.
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) {
    throw createError({ statusCode: 400, statusMessage: 'Not a JPEG.' })
  }
  const index = String(record.index).padStart(3, '0')
  const name = `${modelTestTime(record.startedAt)}-${index}-${record.width}x${record.height}.jpg`
  await mkdir(folder, { recursive: true })
  await writeFile(join(folder, name), bytes)

  return { file: `tmp/agent-test/${run}/${name}` }
})
