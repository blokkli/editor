import { describe, it, expect } from 'vitest'
import { MAX_RESULT_CHARS } from './resultCap'
import { ToolResult } from './toolResult'

describe('ToolResult', () => {
  it('keeps the content as it came', () => {
    const content = '{"b":1,"a":[1,2,3],"_summary":"x"}'
    expect(ToolResult.fromWire(content).toWire()).toBe(content)
    expect(ToolResult.fromWire('not json').toWire()).toBe('not json')
  })

  it('is an error by its flag or by its error text', () => {
    expect(ToolResult.fromWire('{"x":1}').isErrorResult()).toBe(false)
    expect(ToolResult.fromWire('{"x":1}', true).isErrorResult()).toBe(true)
    expect(ToolResult.fromWire('{"error":"nope"}').isErrorResult()).toBe(true)
    expect(ToolResult.fromWire('{"error":""}').isErrorResult()).toBe(false)
    expect(ToolResult.fromWire('["error"]').isErrorResult()).toBe(false)
    expect(ToolResult.fromWire('{"error":').isErrorResult()).toBe(false)
  })

  it('builds an error', () => {
    const result = ToolResult.error('The tool is not available.')
    expect(result.toWire()).toBe('{"error":"The tool is not available."}')
    expect(result.isErrorResult()).toBe(true)
  })

  it('is built from a value a server tool returns', () => {
    expect(ToolResult.of({ loaded: ['a'] }).toWire()).toBe('{"loaded":["a"]}')
    expect(ToolResult.of(undefined).toWire()).toBe('null')
    expect(ToolResult.of({ error: 'No.' }).isErrorResult()).toBe(true)
  })

  it('gives the block that answers a call', () => {
    expect(ToolResult.of({ text: 'Old' }).toBlock('t1')).toEqual({
      type: 'tool_result',
      tool_use_id: 't1',
      content: '{"text":"Old"}',
    })
    expect(ToolResult.error('Not now.').toBlock('t2')).toEqual({
      type: 'tool_result',
      tool_use_id: 't2',
      content: '{"error":"Not now."}',
      is_error: true,
    })
  })

  it('names the tools that a result makes available', () => {
    const result = ToolResult.references(['search_text'], {
      loaded: ['search_text'],
    })
    expect(result.isErrorResult()).toBe(false)
    expect(result.toBlock('t1')).toEqual({
      type: 'tool_result',
      tool_use_id: 't1',
      // For a provider that loads no tools, and for a reader.
      content: '{"loaded":["search_text"]}',
      references: ['search_text'],
    })
    // A result without tools is an ordinary one.
    expect(ToolResult.references([], { loaded: [] }).toBlock('t1')).toEqual({
      type: 'tool_result',
      tool_use_id: 't1',
      content: '{"loaded":[]}',
    })
  })

  it("passes a client result's agentMessage on as its label", () => {
    const result = ToolResult.fromClientResult({
      success: true,
      agentMessage: 'Applied.',
      historyIndex: 3,
    })
    expect(JSON.parse(result.toWire())).toEqual({
      success: true,
      historyIndex: 3,
      label: 'Applied.',
    })
    expect(ToolResult.fromClientResult({ text: 'a' }).toWire()).toBe(
      '{"text":"a"}',
    )
    expect(ToolResult.fromClientResult(undefined).toWire()).toBe('null')
  })

  it('caps a long result when it is recorded, and only then', () => {
    const long = JSON.stringify({ text: 'x'.repeat(MAX_RESULT_CHARS + 500) })
    const recorded = ToolResult.fromWire(long).toWire()
    expect(recorded.length).toBeLessThanOrEqual(MAX_RESULT_CHARS)
    expect(recorded).toContain('[The result was cut off here: ')

    // Read back from a stored conversation, it is what it was.
    expect(ToolResult.fromWire(recorded).toWire()).toBe(recorded)
  })

  it('is still an error after the cut', () => {
    const long = JSON.stringify({ error: 'x'.repeat(MAX_RESULT_CHARS + 500) })
    const recorded = ToolResult.fromWire(long)
    expect(recorded.isErrorResult()).toBe(true)
    // The flag is stored with the block, so it survives a restore.
    expect(ToolResult.fromWire(recorded.toWire(), true).isErrorResult()).toBe(
      true,
    )
  })

  describe('of a refused call that can be made again', () => {
    const HINT = '\nRetry it as "r1".'

    it('names the handle in its text and keeps it in its block', () => {
      const result = ToolResult.error('The text is too long.').refusedAs(
        { handle: 'r1' },
        HINT,
      )
      expect(result.refused).toEqual({ handle: 'r1' })
      expect(result.isErrorResult()).toBe(true)
      expect(result.toBlock('t1')).toEqual({
        type: 'tool_result',
        tool_use_id: 't1',
        content: '{"error":"The text is too long.\\nRetry it as \\"r1\\"."}',
        is_error: true,
        refused: { handle: 'r1' },
      })
    })

    it('keeps the call that was refused, when a retry made it', () => {
      const call = { name: 'write_page', input: { text: 'Five' } }
      const block = ToolResult.error('No.')
        .refusedAs({ handle: 'r2', call }, HINT)
        .toBlock('t2')
      expect(block.refused).toEqual({ handle: 'r2', call })
    })

    it('keeps what else an error has', () => {
      const result = ToolResult.of({ error: 'No.', violations: 2 }).refusedAs(
        { handle: 'r1' },
        HINT,
      )
      expect(JSON.parse(result.toWire())).toEqual({
        error: 'No.\nRetry it as "r1".',
        violations: 2,
      })
    })

    it('leaves a result without an error text as it is', () => {
      const result = ToolResult.of({ text: 'Old' })
      expect(result.refusedAs({ handle: 'r1' }, HINT)).toBe(result)
      expect(result.refused).toBeUndefined()
      const flagged = ToolResult.fromWire('not json', true)
      expect(flagged.refusedAs({ handle: 'r1' }, HINT)).toBe(flagged)
    })

    it('leaves a denial as it is: no change of the call can fix it', () => {
      const denied = ToolResult.denied('The user may not do this.')
      expect(denied.isErrorResult()).toBe(true)
      expect(denied.refusedAs({ handle: 'r1' }, HINT)).toBe(denied)
      expect(denied.toBlock('t1')).toEqual({
        type: 'tool_result',
        tool_use_id: 't1',
        content: '{"error":"The user may not do this."}',
        is_error: true,
      })
    })
  })

  describe('with images', () => {
    const cat = { id: 'a'.repeat(64), width: 40, height: 30 }
    const dog = { id: 'b'.repeat(64), width: 80, height: 60 }

    it('names them in its block, in their order', () => {
      const result = ToolResult.of({ text: 'Two.' }).withImages([cat, dog])
      expect(result.toBlock('t1')).toEqual({
        type: 'tool_result',
        tool_use_id: 't1',
        content: '{"text":"Two."}',
        images: [cat, dog],
      })
      expect(result.keptImages).toEqual([cat, dog])
      expect(result.lostImages).toEqual([])
    })

    it('knows which of them the model can not get', () => {
      const result = ToolResult.of({}).withImages([cat, dog], [dog.id])
      // The block names every image: which are lost is the entry's to say.
      expect(result.toBlock('t1').images).toEqual([cat, dog])
      expect(result.keptImages).toEqual([cat])
      expect(result.lostImages).toEqual([dog.id])
    })

    it('is as it was without any', () => {
      const result = ToolResult.of({ text: 'None.' })
      expect(result.withImages([])).toBe(result)
      expect(result.toBlock('t1')).not.toHaveProperty('images')
      expect(result.keptImages).toEqual([])
    })

    // The API may refuse an error result that has an image, and the entry
    // would then fail every request after it.
    it('has none as an error', () => {
      for (const failed of [
        ToolResult.error('Not now.'),
        ToolResult.denied('Not you.'),
        ToolResult.of({ error: 'The page is gone.' }),
      ]) {
        const result = failed.withImages([cat], [])
        expect(result.toBlock('t1')).not.toHaveProperty('images')
        expect(result.keptImages).toEqual([])
        expect(result.lostImages).toEqual([])
      }
    })
  })
})
