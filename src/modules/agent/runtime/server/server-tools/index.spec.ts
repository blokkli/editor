import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { stripSchemaOverhead } from './index'

/** A tool's parameters as the model gets them. */
function modelSchema(schema: z.ZodType) {
  return stripSchemaOverhead(z.toJSONSchema(schema)) as Record<string, any>
}

describe('stripSchemaOverhead', () => {
  it("keeps a record's value schema", () => {
    const schema = modelSchema(
      z.object({
        values: z.record(
          z.string(),
          z.union([
            z.string(),
            z.object({ entityType: z.string(), entityId: z.string() }),
          ]),
        ),
      }),
    )
    expect(schema.properties.values).toEqual({
      type: 'object',
      additionalProperties: {
        anyOf: [
          { type: 'string' },
          {
            type: 'object',
            properties: {
              entityType: { type: 'string' },
              entityId: { type: 'string' },
            },
            required: ['entityType', 'entityId'],
          },
        ],
      },
    })
  })

  it('keeps the reference of a recursive record', () => {
    type Node = { name: string; children?: Record<string, Node[]> }
    const node: z.ZodType<Node> = z.object({
      name: z.string(),
      get children() {
        return z.record(z.string(), z.array(node)).optional()
      },
    })
    const schema = modelSchema(z.object({ nodes: z.array(node) }))
    const definition = Object.values(schema.$defs)[0] as Record<string, any>
    expect(definition.properties.children.additionalProperties).toEqual({
      type: 'array',
      items: { $ref: expect.stringMatching(/^#\/\$defs\//) },
    })
  })

  it('drops what says nothing: the dialect, closed objects, string keys', () => {
    const schema = modelSchema(
      z.object({
        open: z.looseObject({ a: z.string() }),
        texts: z.record(z.string(), z.string()),
      }),
    )
    expect(schema).toEqual({
      type: 'object',
      properties: {
        open: {
          type: 'object',
          properties: { a: { type: 'string' } },
          required: ['a'],
        },
        texts: { type: 'object', additionalProperties: { type: 'string' } },
      },
      required: ['open', 'texts'],
    })
  })
})
