import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { StablePageContext } from '#blokkli/agent/shared/types'

const build = vi.hoisted(() => ({ images: true }))

vi.mock('#blokkli-build/agent-server', () => ({
  get models() {
    return [
      {
        name: 'a-model',
        label: 'A model',
        isDefault: true,
        ...(build.images ? {} : { images: false }),
      },
    ]
  },
}))

/** The skill's text, as a conversation of a build with these models gets it. */
async function text() {
  const { default: definition } = await import('./composition')
  return definition.getContents({} as StablePageContext) ?? ''
}

describe('the composition skill', () => {
  beforeEach(() => {
    build.images = true
  })

  it('has the model look at what it built', async () => {
    const skill = await text()
    expect(skill).toContain('6. **take_screenshot** shows you the composition')
    expect(skill).toContain('7. A long composition')
  })

  // The tool isn't one of the conversation's then: the text would send the
  // model to a tool that it doesn't have.
  it("doesn't name the screenshots where the model takes no images", async () => {
    build.images = false
    const skill = await text()
    expect(skill).not.toContain('take_screenshot')
    expect(skill).toContain('6. A long composition')
    expect(skill).not.toContain('7.')
  })

  // What the look shows is fixed with an edit. Without the tool, the fix
  // takes a response that only loads it.
  it('loads the tool that a fix after the look takes', async () => {
    const { default: definition } = await import('./composition')
    expect(definition.tools).toContain('edit_composition')
    expect(await text()).toContain(
      'get_composition_guide, create_composition and edit_composition are loaded with this skill.',
    )
  })

  // The build's values import the skills: a skill that read them while it
  // loads would fail the server's start.
  it("reads nothing of the build while it's loaded", async () => {
    vi.resetModules()
    vi.doMock('#blokkli-build/agent-server', () => ({
      get models(): never {
        throw new Error("Cannot access 'models' before initialization")
      },
    }))
    const { default: definition } = await import('./composition')
    expect(definition.tools).toContain('take_screenshot')
    vi.doUnmock('#blokkli-build/agent-server')
    vi.resetModules()
  })
})
