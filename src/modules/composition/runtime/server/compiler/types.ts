import type {
  CompositionClass,
  CompositionComponentDefinition,
  CompositionTokenGroup,
} from '../../types'
import type { CompositionMessage } from '../../shared/format'

/** A paragraph type a composition can place, by its tag (`ParagraphImage`). */
export type CompilerParagraph = {
  bundle: string
  /** The field of its text, if it holds one: what's between its tags. */
  textField?: string
  /** The root element of its component, if it's fixed (`div`, `a`). */
  rootTag?: string
}

/** Everything the compiler knows of the project. */
export type CompilerContext = {
  /** The placed paragraphs, by tag. */
  paragraphs: Record<string, CompilerParagraph>
  /** The primitives and mechanics, by tag (`Icon`, `Tabs`). */
  components: Record<string, CompositionComponentDefinition>
  /** The breakpoints' names, from the smallest. */
  breakpoints: string[]
  /** The token groups, for the warnings about raw values. */
  tokens: Record<string, CompositionTokenGroup>
  /**
   * The site's classes a composition may use, by name (`getSiteClasses()`):
   * the compiler leaves them and their modifiers as written. None when absent.
   */
  siteClasses?: Record<string, CompositionClass>
  /** Ids of the app that a composition's id may not take. */
  reservedIds: string[]
}

/** A place in the source: 1-based line and column. */
export type SourcePosition = { line: number; column: number }

/** The errors and warnings of one compile. */
export class Messages {
  errors: CompositionMessage[] = []
  warnings: CompositionMessage[] = []

  error(message: string, at?: SourcePosition | null) {
    this.errors.push({ message, line: at?.line, column: at?.column })
  }

  warn(message: string, at?: SourcePosition | null) {
    this.warnings.push({ message, line: at?.line, column: at?.column })
  }
}
