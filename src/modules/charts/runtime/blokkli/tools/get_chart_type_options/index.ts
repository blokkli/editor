import { z } from 'zod'
import { defineBlokkliAgentTool } from '#blokkli/agent/app/composables'
import { blockOptionsMapSchema } from '#blokkli/agent/app/tools/schemas'
import { buildBlockOptionsMapFromDefinitions } from '#blokkli/agent/app/tools/helpers'
import { getChartType, getChartTypeRuntime } from '../../../chart-types'
import { chartTypeEnum } from '../chart_schemas'

const paramsSchema = z.object({
  type: chartTypeEnum.describe('The chart type to get options for'),
})

const resultSchema = z.object({
  type: z.string().describe('The chart type ID'),
  options: blockOptionsMapSchema.describe('Available typeOptions'),
})

export default defineBlokkliAgentTool({
  name: 'get_chart_type_options',
  summary: 'The settings a type of chart has.',
  description:
    'Get available typeOptions for a chart type. Call this before setting typeOptions on create_chart or update_chart to know which keys are valid, their types, defaults, and allowed values.',
  category: 'query',
  lazy: true,
  modes: ['editing'],
  label($t) {
    return $t('aiAgentGetChartTypeOptionsRunning', 'Getting chart options', {
      more: true,
    })
  },
  paramsSchema,
  resultSchema,
  execute(ctx, params) {
    const def = getChartTypeRuntime(params.type)
    if (!def) {
      return { error: `Unknown chart type: ${params.type}` }
    }

    // The model reads the options in English, the user their own language.
    const { $t } = ctx.app
    const typeLabel = getChartType(params.type, $t)?.editor.label

    return {
      result: {
        type: params.type,
        options: buildBlockOptionsMapFromDefinitions(
          def.editor.options,
          ctx.app.definitions.resolveDefinitionString,
        ),
      },
      label: $t(
        'aiAgentGetChartTypeOptionsDone',
        "Got the options of the chart type '@type'",
      ).replace('@type', typeLabel ?? params.type),
    }
  },
})
