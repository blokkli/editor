import { z } from 'zod'
import { defineBlokkliAgentTool } from '#blokkli/agent/app/composables'
import {
  buildPageStructure,
  buildBlock,
  countBlocks,
} from '#blokkli/agent/app/helpers/pageStructure'
import type { PageStructureBlock } from '#blokkli/agent/shared/types'
import { getAvailableOptions } from '#blokkli/editor/helpers/options'
import type { TextProvider } from '#blokkli/editor/providers/texts'
import type { BlokkliApp } from '#blokkli/editor/types/app'
import { buildBlockOptionsMap } from '../helpers'

export const paramsSchema = z.object({
  uuid: z
    .string()
    .optional()
    .describe(
      'UUID of a specific paragraph. When provided, returns only that paragraph and its subtree. Omit to get the full page structure.',
    ),
})

export const resultSchema = z.object({
  totalParagraphs: z
    .number()
    .describe(
      'Total number of paragraphs in scope (full page or subtree when uuid is given)',
    ),
  structure: z
    .string()
    .describe('The page structure as an XML tree of paragraphs and fields'),
})

// ---------------------------------------------------------------------------
// XML formatting helpers
// ---------------------------------------------------------------------------

/**
 * The page's own options (the host's, e.g. whether it shows a header), with
 * their values: a section may depend on them.
 */
function formatPageOptions(app: BlokkliApp): string[] {
  const { entityType, entityBundle } = app.context.value
  const definition = app.definitions.getProviderDefinition(
    entityType,
    entityBundle,
  )
  if (!definition?.options) return []
  const available = getAvailableOptions(
    definition.options,
    definition.globalOptions as string[] | undefined,
    app.definitions.globalOptions.value as Record<string, any>,
  )
  const current = buildBlockOptionsMap(
    available,
    app.state.mutatedOptions,
    'HOST',
  )
  // A definition's labels may be one per language ({ en, de }).
  const label = (value: unknown) =>
    app.definitions.resolveDefinitionString(
      value as Parameters<
        BlokkliApp['definitions']['resolveDefinitionString']
      >[0],
    )
  return available.map(({ property, option }) => {
    const choices =
      'options' in option && option.options
        ? Object.entries(option.options as Record<string, unknown>).map(
            ([value, choice]) =>
              `${value}: ${label(
                choice && typeof choice === 'object' && 'label' in choice
                  ? choice.label
                  : choice,
              )}`,
          )
        : []
    const values = choices.length
      ? ` values="${escapeXml(choices.join('; '))}"`
      : ''
    return `  <PageOption name="${escapeXml(property)}" label="${escapeXml(label(option.label))}" value="${escapeXml(String(current[property]?.currentValue ?? ''))}"${values} />`
  })
}

function escapeXml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function formatBlock(block: PageStructureBlock, indent: string): string {
  const hasContent = block.contentFields || block.fields
  if (!hasContent) {
    return `${indent}<Paragraph uuid="${block.uuid}" bundle="${escapeXml(block.bundle)}" />`
  }

  const lines: string[] = []
  lines.push(
    `${indent}<Paragraph uuid="${block.uuid}" bundle="${escapeXml(block.bundle)}">`,
  )

  if (block.contentFields) {
    for (const [name, value] of Object.entries(block.contentFields)) {
      lines.push(
        `${indent}  <ContentField name="${escapeXml(name)}">${escapeXml(value)}</ContentField>`,
      )
    }
  }

  if (block.fields) {
    for (const [fieldName, children] of Object.entries(block.fields)) {
      lines.push(`${indent}  <ParagraphField name="${escapeXml(fieldName)}">`)
      for (const child of children) {
        lines.push(formatBlock(child, indent + '    '))
      }
      lines.push(`${indent}  </ParagraphField>`)
    }
  }

  lines.push(`${indent}</Paragraph>`)
  return lines.join('\n')
}

function doneLabel($t: TextProvider, count: number): string {
  if (count === 1) {
    return $t(
      'aiAgentGetPageStructureDoneOne',
      'Got page structure (1 paragraph)',
    )
  }
  return $t(
    'aiAgentGetPageStructureDone',
    'Got page structure (@count paragraphs)',
  ).replace('@count', String(count))
}

export default defineBlokkliAgentTool({
  name: 'get_page_structure',
  description:
    'Get page structure as an XML tree of paragraphs, their fields, and content previews. Without a UUID, returns the full page with its own options (<PageOption>, e.g. whether the page shows a header). With a UUID, returns that paragraph and its subtree.',
  category: 'query',
  lazy: true,
  modes: ['readonly', 'editing', 'translating', 'review'],
  label($t) {
    return $t('aiAgentGetPageStructureRunning', 'Getting page structure', {
      more: true,
    })
  },
  paramsSchema,
  resultSchema,
  execute(ctx, params) {
    if (params.uuid) {
      const block = ctx.app.blocks.getBlock(params.uuid)
      if (!block) {
        return { error: `Paragraph with UUID "${params.uuid}" not found.` }
      }
      const paragraph = buildBlock(ctx.app, params.uuid, block.bundle)
      const total = countBlocks(paragraph)
      return {
        label: doneLabel(ctx.app.$t, total),
        result: {
          totalParagraphs: total,
          structure: formatBlock(paragraph, ''),
        },
      }
    }

    const pageContext = ctx.app.context.value
    const ps = buildPageStructure(ctx.app)

    const lines: string[] = []
    lines.push(
      `<Page uuid="${pageContext.entityUuid}" type="${escapeXml(pageContext.entityType)}" bundle="${escapeXml(pageContext.entityBundle)}">`,
    )

    lines.push(...formatPageOptions(ctx.app))

    if (ps.entityContentFields) {
      for (const [name, value] of Object.entries(ps.entityContentFields)) {
        lines.push(
          `  <ContentField name="${escapeXml(name)}">${escapeXml(value)}</ContentField>`,
        )
      }
    }

    for (const [fieldName, blocks] of Object.entries(ps.fields)) {
      lines.push(`  <ParagraphField name="${escapeXml(fieldName)}">`)
      for (const block of blocks) {
        lines.push(formatBlock(block, '    '))
      }
      lines.push(`  </ParagraphField>`)
    }

    lines.push(`</Page>`)

    return {
      label: doneLabel(ctx.app.$t, ps.totalParagraphs),
      result: {
        totalParagraphs: ps.totalParagraphs,
        structure: lines.join('\n'),
      },
    }
  },
})
