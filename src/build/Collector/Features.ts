import { resolve } from 'node:path'
import { resolveFiles } from '@nuxt/kit'
import { CollectedFile, Collector } from './index'
import type { TemplateDependency } from '../templates/defineTemplate'
import micromatch from 'micromatch'
import type { ModuleHelper } from '../ModuleHelper'
import { extractObjectLiteral, parseTsObject, falsy } from '../helpers'
import type { FeatureDefinitionBase } from './../../global/types/features'

export type ExtractedFeatureDefinition = {
  id: string
  componentName: string
  componentPath: string
  definition: FeatureDefinitionBase
  definitionSource: string
}

export class CollectedFeatureFile extends CollectedFile {
  private definition: ExtractedFeatureDefinition | null = null
  private composableName = 'defineBlokkliFeature'
  private enabled = true
  private objectLiteral: string | undefined = undefined

  getDefinition(): ExtractedFeatureDefinition | null {
    return this.definition
  }

  override async handleChange(): Promise<boolean> {
    const objectLiteral = extractObjectLiteral(this.fileContents, [
      this.composableName,
    ])
    if (this.objectLiteral === objectLiteral) {
      return false
    }

    this.objectLiteral = objectLiteral

    if (!this.objectLiteral) {
      return false
    }

    try {
      const { object: definition, source } =
        parseTsObject<FeatureDefinitionBase>(this.objectLiteral)
      const regex = /\/Features\/([^/]+)\//
      const componentName = this.filePath.match(regex)?.[1] || ''
      this.definition = {
        id: definition.id,
        componentName,
        componentPath: this.filePath,
        definition,
        definitionSource: source,
      }
    } catch (e) {
      console.error(
        `Failed to parse component "${this.filePath}": ${this.composableName} does not contain a valid object literal. No variables and methods are allowed inside ${this.composableName}().`,
        e,
      )
    }
    return Promise.resolve(true)
  }

  public isEnabled(): boolean {
    return this.enabled
  }

  /**
   * Disable the feature.
   */
  public disable() {
    this.enabled = false
  }
}

export class FeatureCollector extends Collector<CollectedFeatureFile> {
  protected override needsFileContents = true

  private disabledFeatures = new Set<string>()

  /**
   * Where a feature's component can be, as absolute patterns: the module's
   * own features, the project's `blokkli/features`, and `featureImports` (a
   * path or a pattern of the project's config, relative to its source
   * folder, or a module's absolute path).
   */
  private patterns: string[]

  constructor(helper: ModuleHelper) {
    super(helper)
    this.patterns = [
      helper.resolvers.module.resolve('./runtime/editor/features/*/index.vue'),
      helper.resolvers.root.resolve('./blokkli/features/*/index.vue'),
      ...(helper.options.featureImports ?? []).map((pattern) =>
        resolve(helper.paths.srcDir, pattern),
      ),
    ]
  }

  public getEnabledFeatures(): ExtractedFeatureDefinition[] {
    return [...this.files.values()]
      .filter((v) => v.isEnabled())
      .map((v) => v.getDefinition())
      .filter(falsy)
      .filter((v) => !this.disabledFeatures.has(v.id))
  }

  override async init() {
    const files = await resolveFiles(this.helper.paths.srcDir, this.patterns, {
      followSymbolicLinks: false,
    })

    await Promise.all(files.map((v) => this.addFile(v)))

    const features = [...this.files.values()]

    if (!this.helper.options.enableThemeEditor) {
      const themeFeature = features.find(
        (v) => v.getDefinition()?.id === 'theme',
      )
      if (themeFeature) {
        themeFeature.disable()
      }
    }
  }

  public runHooks() {
    return this.helper.nuxt.hooks.callHook('blokkli:alter-features', {
      features: [...this.files.values()],
    })
  }

  public override createCollectedFile(
    filePath: string,
    fileContents = '',
  ): CollectedFeatureFile {
    return new CollectedFeatureFile(filePath, fileContents)
  }

  /**
   * The files that `init()` collects, and no others. A watched file that
   * doesn't apply is taken out of the collection: a project's feature would
   * be gone from the dev server when its file changes.
   */
  public override applies(filePath: string): Promise<boolean> {
    return Promise.resolve(micromatch.isMatch(filePath, this.patterns))
  }

  override getDependencyTypes(): TemplateDependency[] {
    return ['features']
  }

  public disableFeature(id: string) {
    this.disabledFeatures.add(id)
  }
}
