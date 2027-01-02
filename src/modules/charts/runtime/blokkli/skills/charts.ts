import { defineBlokkliAgentSkill } from '#blokkli/agent/server/skills'

export default defineBlokkliAgentSkill({
  name: 'charts',
  label: { en: 'Working with charts', de: 'Arbeiten mit Diagrammen' },
  description:
    'Load it before you create or change a chart, or answer a question about one.',
  // What a new chart takes, and reading one. The five others came with this
  // skill in the model test's conversation and weren't called: 2,600 tokens
  // of definitions. The text says which of them a task needs.
  tools: ['create_chart', 'get_chart_data'],
  // What no tool's description or schema says. A type's options, the number
  // and date formats and the colours are in the tools.
  getContents: () => `
- A chart is made with create_chart and changed with update_chart, never with add_paragraphs or set_paragraph_options: the chart tools find the option that holds a chart's data, and check what goes into it.
- create_chart and get_chart_data come with this skill. Load the others with load_tools when the task needs them: update_chart to change a chart, get_chart_type_options before you set an option of a type (stacked or horizontal bars, smooth lines, a filter by category: each type has its own), and the three tools for advanced charts.
- To change a chart, read it first with get_chart_data, then give update_chart only what changes.
- The types bar, line, area, heatmap and radar take several series, each with its colour. pie, donut and radialBar show one series, with a colour for each category. agePyramid sets its series back to back, by category.
- An advanced chart is a raw ECharts configuration, for a type or a layout that the other types can't show. It has its own tools (create_advanced_chart, get_advanced_chart_config, update_advanced_chart), and neither kind can be made into the other: delete the chart and create a new one.
- A chart can take its data from a data source (\`dataSource\` in what get_chart_data returns). Its categories and series then can't be changed until the user removes the source in the editor. Its title, type, options and formats can.
`,
})
