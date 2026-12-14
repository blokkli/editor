import { resolveFiles } from '@nuxt/kit'
import * as fs from 'node:fs'
import * as path from 'node:path'
import { CollectedFile, Collector } from '../../../build/Collector'
import type { TemplateDependency } from '../../../build/templates/defineTemplate'
import type { ModuleHelper } from '../../../build/ModuleHelper'
import { extractFirstStringArg } from '../../../build/helpers'

type FileKind =
  | 'definition'
  | 'render'
  | 'guide'
  | 'tokens'
  | 'site'
  | 'icons'
  | 'adapter'

/** The files of a whole directory, not of a component. */
type DirectoryFileKind = 'tokens' | 'site' | 'icons' | 'adapter'

const DIRECTORY_KINDS: DirectoryFileKind[] = [
  'tokens',
  'site',
  'icons',
  'adapter',
]

// By file name. A code file is TypeScript in a project, and JavaScript in
// blökkli's package (dist/, built from blökkli's own TypeScript).
const KINDS: Record<string, FileKind> = {
  'definition.ts': 'definition',
  'definition.js': 'definition',
  'render.vue': 'render',
  'guide.md': 'guide',
  'tokens.ts': 'tokens',
  'tokens.js': 'tokens',
  'site.md': 'site',
  'icons.ts': 'icons',
  'icons.js': 'icons',
  'adapter.ts': 'adapter',
  'adapter.js': 'adapter',
}

export type CollectedComponent = {
  /** The tag, from `defineCompositionComponent('Tabs', …)`. */
  tag: string
  importName: string
  definitionPath: string
  /** None for a component its parent renders (`Tab`). */
  renderPath: string | null
  /** The agent's text about it. */
  guide: string
  /** One of blökkli's own, not the project's. */
  isOwn: boolean
}

class CollectedCompositionFile extends CollectedFile {
  public tag: string | null = null
  public readonly kind: FileKind
  public readonly dir: string

  constructor(filePath: string, fileContents: string) {
    super(filePath, fileContents)
    this.kind = KINDS[path.basename(filePath)] ?? 'tokens'
    this.dir = path.dirname(filePath)
  }

  override async handleChange(): Promise<boolean> {
    if (this.kind === 'definition') {
      this.tag =
        extractFirstStringArg(this.fileContents, [
          'defineCompositionComponent',
        ]) ?? null
    }
    return true
  }
}

/**
 * Collects, from each composition directory, the components
 * (`components/<Tag>/definition.ts`, with `render.vue` and `guide.md`), the
 * tokens (`tokens.ts`) and the guide's site part (`site.md`).
 */
export class CompositionCollector extends Collector<CollectedCompositionFile> {
  protected override needsFileContents = true

  constructor(
    helper: ModuleHelper,
    private dirs: string[],
  ) {
    super(helper)
  }

  override async init(): Promise<void> {
    for (const dir of this.dirs) {
      try {
        await fs.promises.access(dir)
      } catch {
        continue
      }
      const files = await resolveFiles(
        dir,
        [
          'components/*/definition.{ts,js}',
          'components/*/render.vue',
          'components/*/guide.md',
          '{tokens,icons,adapter}.{ts,js}',
          'site.md',
        ],
        { followSymbolicLinks: false },
      )
      for (const filePath of files) {
        await this.addFile(filePath)
      }
    }
  }

  override runHooks(): Promise<void> {
    return Promise.resolve()
  }

  override async applies(filePath: string): Promise<boolean> {
    if (!KINDS[path.basename(filePath)]) {
      return false
    }
    return this.dirs.some((dir) => filePath.startsWith(dir))
  }

  override createCollectedFile(
    filePath: string,
    fileContents: string,
  ): CollectedCompositionFile {
    return new CollectedCompositionFile(filePath, fileContents)
  }

  override getDependencyTypes(): TemplateDependency[] {
    return ['composition-components']
  }

  /** The last directory's file of this kind: the project's come last. */
  private findLast(kind: DirectoryFileKind): CollectedCompositionFile | null {
    let found: CollectedCompositionFile | null = null
    for (const dir of this.dirs) {
      for (const file of this.files.values()) {
        if (file.kind === kind && file.dir === dir) {
          found = file
        }
      }
    }
    return found
  }

  getTokensPath(): string | null {
    return this.findLast('tokens')?.filePath ?? null
  }

  /** The project's icons (`icons.ts`): their names, for `<Icon>`. */
  getIconsPath(): string | null {
    return this.findLast('icons')?.filePath ?? null
  }

  /** The project's runtime adapter (`adapter.ts`). */
  getAdapterPath(): string | null {
    return this.findLast('adapter')?.filePath ?? null
  }

  /**
   * The guide's part about the site (its base styles, its place on the page):
   * the project's `site.md`.
   */
  getSiteGuide(): string {
    return this.findLast('site')?.fileContents ?? ''
  }

  getItems(): CollectedComponent[] {
    const byDir = new Map<
      string,
      Partial<Record<FileKind, CollectedCompositionFile>>
    >()
    for (const file of this.files.values()) {
      if ((DIRECTORY_KINDS as FileKind[]).includes(file.kind)) continue
      const entry = byDir.get(file.dir) ?? {}
      entry[file.kind] = file
      byDir.set(file.dir, entry)
    }

    // A component of a later directory replaces one with the same tag: the
    // project's replace blökkli's.
    const byTag = new Map<string, CollectedComponent>()
    const order = (p: string) => this.dirs.findIndex((d) => p.startsWith(d))
    const entries = [...byDir.values()]
      .filter((entry) => entry.definition?.tag)
      .sort(
        (a, b) => order(a.definition!.filePath) - order(b.definition!.filePath),
      )
    const ownDir = this.dirs[0]
    const hasIcons = !!this.getIconsPath()
    for (const { definition, render, guide } of entries) {
      const tag = definition!.tag!
      const isOwn =
        !!ownDir && definition!.filePath.startsWith(ownDir + path.sep)
      // blökkli's <Icon> shows the project's icons: without them, there's
      // none. A project's own <Icon> replaces it either way.
      if (isOwn && tag === 'Icon' && !hasIcons) continue
      byTag.set(tag, {
        tag,
        importName: 'component_' + tag.replace(/[^a-z0-9]/gi, '_'),
        definitionPath: definition!.filePath,
        renderPath: render?.filePath ?? null,
        guide: guide?.fileContents.trim() ?? '',
        isOwn,
      })
    }
    return [...byTag.values()].sort((a, b) => a.tag.localeCompare(b.tag))
  }
}
