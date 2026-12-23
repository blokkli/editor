import type { CountExceptions, TextExceptions } from './untranslated'

/**
 * What `bun run texts -- check` reports although it's right. Each exception has
 * its reason: "it isn't translated" is none, the text then belongs in a `$t()`.
 */
export const TEXT_EXCEPTIONS: TextExceptions = {
  'src/modules/agent/runtime/app/features/agent/Panel/index.vue': {
    '<attachment type="…">\n…\n</attachment>': 'Part of the prompt.',
  },
  'src/modules/agent/runtime/app/helpers/pageChanges.ts': {
    Change: 'A change of the user that the model is told about.',
  },
  'src/modules/agent/runtime/app/tools/get_mutation_history/index.ts': {
    'Unknown mutation': 'The history that the model reads.',
  },
  'src/modules/charts/runtime/blokkli/chart-types/advanced/definition.ts':
    'The example that an advanced chart starts with: the user replaces it with their own ECharts config.',
  'src/modules/composition/runtime/mechanics/overlay.ts': {
    'unsafe start': 'A CSS value.',
  },
  'src/modules/readability/runtime/analyzers/builtin.ts': {
    'Analyzes text readability using language-specific algorithms (LIX, Wiener Sachtextformel, Gulpease).':
      "The editor doesn't show an analyzer's description.",
  },
  'src/runtime/editor/components/AppMenu/Inner.vue': {
    '@blokkli/editor': 'The name of the package.',
    'blokk.li': 'The address of the website.',
  },
  'src/runtime/editor/components/BetaIndicator/index.vue': {
    BETA: 'The same in every language.',
  },
  'src/runtime/editor/components/BlokkliRootErrorBoundary.vue': {
    'Type,Logger,Timestamp,Message,Context\n':
      'The columns of the log file, which is for developers.',
  },
  'src/runtime/editor/components/RichText/Editor/Panel/Link/index.vue': {
    'https://example.com': 'An example of an address.',
  },
  'src/runtime/editor/components/ShortcutIndicator/index.vue': {
    CTRL: 'The label of the key.',
    SHIFT: 'The label of the key.',
  },
  'src/runtime/editor/features/analyze/analyzers/readability.ts': {
    'Analyzes text readability using language-specific algorithms. Flags hard-to-read text blocks.':
      "The editor doesn't show an analyzer's description.",
  },
  'src/runtime/editor/features/dragging-overlay/Renderer/index.vue': {
    'Field Area': "The rectangle's label is never drawn.",
  },
  'src/runtime/editor/features/editable-field/index.vue': {
    'Failed to load editable field config for field "…" on entity type "…" of bundle "…"':
      'The message of an error that is thrown.',
    ' with uuid "…"': 'The message of an error that is thrown.',
  },
  'src/runtime/editor/features/hover/index.vue': {
    Hover: "The feature's name in an error message.",
  },
  'src/runtime/editor/features/multi-select/index.vue': {
    Multiselect: "The feature's name in an error message.",
  },
  'src/runtime/editor/features/selection/AddButtons/index.vue': {
    'Add Buttons': "The feature's name in an error message.",
  },
  'src/runtime/editor/features/translations/AutoTranslate/index.vue': {
    AUTO: 'The same in every language.',
  },
  'src/runtime/editor/helpers/swap.ts':
    'The reasons are for the model. The editor only checks whether there is one.',
}

/** The texts with a `@count` that need no text of their own for 1. */
export const COUNT_EXCEPTIONS: CountExceptions = {
  aiAgentBatchRewriteApply: '"Apply 1 of 1" is right.',
  aiAgentRearrangeBlocksDone: 'One paragraph is always in order already.',
  chartsDynamicOverridesTooMany: 'Only above the maximum.',
  chartsTranslationsTooMany: 'Only above the maximum.',
  droppableFieldRemaining: '"1 remaining" is right.',
  editableFieldCharCountMax: '"1 of 255 characters used" is right.',
  historyShowMore: '"Show 1 more" is right.',
  readabilityTooShortTooltip: 'No language needs only one word.',
}
