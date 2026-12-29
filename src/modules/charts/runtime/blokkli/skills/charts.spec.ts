import { readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import skill from './charts'

const text = skill.getContents({} as never)!

/** The chart tools: a folder each, next to the skill's. */
const TOOLS = readdirSync(fileURLToPath(new URL('../tools', import.meta.url)), {
  withFileTypes: true,
})
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)

describe('the charts skill', () => {
  // Once loaded, the text is in every later request of the conversation.
  // What a tool does and takes is in the tool's description and schema.
  it("is short: what the tools' descriptions don't say", () => {
    expect(text.length).toBeLessThan(1800)
  })

  // It loads two of the tools. The model has to know the others by name, to
  // load them when the task needs them.
  it('names every chart tool', () => {
    expect(TOOLS.length).toBeGreaterThan(4)
    for (const tool of TOOLS) {
      expect(text).toContain(tool)
    }
    for (const tool of skill.tools ?? []) {
      expect(TOOLS).toContain(tool)
    }
  })

  // The paragraph tools can write a chart's option too, without the checks.
  it('keeps charts away from the paragraph tools, with the reason', () => {
    expect(text).toMatch(
      /never with add_paragraphs or set_paragraph_options: [a-z]/,
    )
  })

  it('has no word in capitals for emphasis', () => {
    expect(text.replaceAll('ECharts', '')).not.toMatch(/\b[A-Z]{2,}\b/)
  })
})
