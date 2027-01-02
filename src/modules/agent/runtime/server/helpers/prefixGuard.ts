import type {
  ClientToolDefinition,
  GenericMessage,
  RequestBaseline,
  RequestChange,
  RequestVerdict,
} from '../../shared/types'
import type { SystemPromptBlock } from '../system-prompts/types'

/**
 * What a request to the model is made of, in the provider-neutral form.
 */
export type GuardedRequest = {
  model: string
  systemPrompt: SystemPromptBlock[]
  tools: ClientToolDefinition[]
  messages: GenericMessage[]
}

type Block = { type: string; json: string }

type Fingerprint = {
  model: string
  system: string[]
  tools: { name: string; json: string }[]
  messages: { role: string; blocks: Block[] }[]
}

function fingerprint(request: GuardedRequest): Fingerprint {
  return {
    model: request.model,
    system: request.systemPrompt.map((block) => block.text),
    tools: request.tools.map((tool) => ({
      name: tool.name,
      json: JSON.stringify(tool),
    })),
    messages: request.messages.map((message) => ({
      role: message.role,
      blocks:
        typeof message.content === 'string'
          ? [{ type: 'text', json: textBlock(message.content) }]
          : message.content.map((block) => ({
              type: block.type,
              json: JSON.stringify(block),
            })),
    })),
  }
}

function textBlock(text: string): string {
  return JSON.stringify({ type: 'text', text })
}

/** A system prompt block by its first line, which is its section's title. */
function titleOf(text: string): string {
  const line = text.split('\n', 1)[0] ?? ''
  return JSON.stringify(line.length > 60 ? line.slice(0, 60) + '…' : line)
}

function compareSystem(last: string[], current: string[]): string | null {
  const count = Math.max(last.length, current.length)
  for (let i = 0; i < count; i++) {
    const before = last[i]
    const now = current[i]
    if (before === now) continue
    if (before === undefined) return `block ${i} (${titleOf(now!)}) is new`
    if (now === undefined) return `block ${i} (${titleOf(before)}) is gone`
    return `block ${i} (${titleOf(before)}) differs`
  }
  return null
}

function compareTools(
  last: Fingerprint['tools'],
  current: Fingerprint['tools'],
): string | null {
  const before = new Map(last.map((tool) => [tool.name, tool.json]))
  const now = new Map(current.map((tool) => [tool.name, tool.json]))
  const added = current.filter((tool) => !before.has(tool.name))
  const removed = last.filter((tool) => !now.has(tool.name))
  const changed = current.filter(
    (tool) => before.has(tool.name) && before.get(tool.name) !== tool.json,
  )
  const parts = [
    ['added', added],
    ['removed', removed],
    ['changed', changed],
  ] as const
  const detail = parts
    .filter(([, tools]) => tools.length)
    .map(([what, tools]) => `${what}: ${tools.map((t) => t.name).join(', ')}`)
    .join('; ')
  if (detail) return detail
  return last.some((tool, i) => current[i]?.name !== tool.name)
    ? 'the order changed'
    : null
}

/**
 * The first difference in the messages that both requests have to share:
 * all of the earlier request's, or the first `kept` of them after a
 * truncation. The earlier request's last user message may have gained blocks
 * (a prompt after a failed request joins it): what it sent still comes first.
 */
function compareMessages(
  last: Fingerprint['messages'],
  current: Fingerprint['messages'],
  kept: number | null,
): string | null {
  const count = kept === null ? last.length : Math.min(kept, last.length)
  for (let i = 0; i < count; i++) {
    const before = last[i]!
    const now = current[i]
    const name = `message ${i} (${before.role})`
    if (!now) return `${name} is gone`
    if (now.role !== before.role) return `${name} is now the ${now.role}'s`
    for (const [j, block] of before.blocks.entries()) {
      const other = now.blocks[j]
      if (other?.json === block.json) continue
      return `${name}, block ${j} (${block.type}) ${other ? 'differs' : 'is gone'}`
    }
    const mayGrow =
      kept === null && i === last.length - 1 && before.role === 'user'
    if (!mayGrow && now.blocks.length > before.blocks.length) {
      return `${name} has a block more`
    }
  }
  return null
}

/**
 * Compares each request to the model with the one before it.
 *
 * A request has to begin with its predecessor: the provider's cache reads
 * only an unchanged beginning (tools, then system prompt, then messages), and
 * a thinking block is valid only while everything before it is as it was. The
 * guard doesn't decide what happens with a change: it reports it.
 *
 * It compares the provider-neutral form. That a provider turns an unchanged
 * beginning into unchanged bytes is its own conversion's test.
 */
export class PrefixGuard {
  private last: Fingerprint | null = null
  private baseline: RequestBaseline | null = 'new'
  /** After a truncation: how many of the last request's messages remain. */
  private kept: number | null = null

  /**
   * A new or a restored conversation: the next request has nothing before it.
   */
  reset(reason: 'new' | 'restored'): void {
    this.last = null
    this.baseline = reason
    this.kept = null
  }

  /**
   * The restored conversation goes on with another model, system prompt or
   * other tools than those it was stored with. Its next request has nothing
   * before it either way: this says why the provider's cache has nothing of
   * it. A conversation that wasn't restored is compared as ever.
   */
  rebuilt(): void {
    if (this.baseline === 'restored') this.baseline = 'rebuilt'
  }

  /**
   * The conversation was cut back to its first `kept` messages (a retry, an
   * edited prompt). The next request still has to begin with those, and with
   * the same model, system prompt and tools.
   */
  truncated(kept: number): void {
    if (!this.last) return
    this.baseline = 'truncated'
    this.kept = this.kept === null ? kept : Math.min(kept, this.kept)
  }

  /**
   * The conversation starts again from a summary of it. The next request has
   * none of the earlier messages, but still the same model, system prompt
   * and tools.
   */
  cut(): void {
    if (!this.last) return
    this.baseline = 'cut'
    this.kept = 0
  }

  /**
   * The reasoning of the earlier responses is left out from now on (the
   * provider refused it). The next request still has to begin with
   * everything else of the one before it.
   */
  stripped(): void {
    if (!this.last) return
    this.last = {
      ...this.last,
      messages: this.last.messages.map((message) => ({
        ...message,
        blocks: message.blocks.filter((block) => block.type !== 'reasoning'),
      })),
    }
    this.baseline ??= 'stripped'
  }

  /**
   * Compares a request with the one before it, and makes it the one before
   * the next.
   */
  check(request: GuardedRequest): RequestVerdict {
    const current = fingerprint(request)
    const verdict = this.verdict(current)
    this.last = current
    this.baseline = null
    this.kept = null
    return verdict
  }

  /**
   * Compares a request that isn't part of the conversation with the one
   * before it: the request for a summary, which sends the conversation and
   * a question that is never recorded. The next request is compared with
   * the same one.
   */
  compare(request: GuardedRequest): RequestVerdict {
    return this.verdict(fingerprint(request))
  }

  private verdict(current: Fingerprint): RequestVerdict {
    const { last, baseline, kept } = this

    const changes: RequestChange[] = []
    if (last) {
      if (last.model !== current.model) {
        changes.push({
          part: 'model',
          detail: `${last.model} became ${current.model}`,
        })
      }
      const system = compareSystem(last.system, current.system)
      if (system) changes.push({ part: 'system', detail: system })
      const tools = compareTools(last.tools, current.tools)
      if (tools) changes.push({ part: 'tools', detail: tools })
      const messages = compareMessages(last.messages, current.messages, kept)
      if (messages) changes.push({ part: 'messages', detail: messages })
    }

    return {
      unchanged: changes.length === 0,
      ...(baseline ? { baseline } : {}),
      changes,
    }
  }
}
