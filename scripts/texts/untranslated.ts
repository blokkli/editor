import ts from 'typescript'
import { parse } from 'vue/compiler-sfc'

/**
 * Finds texts in the source that the user sees and that aren't translated.
 *
 * Most strings of the source never reach the user. Instead of listing those
 * that do, the check leaves out the places that never do (`$t()`, errors, logs,
 * comparisons, CSS classes, …) and reports what is left and looks like words.
 * What it reports wrongly goes into `exceptions.ts`, with the reason.
 */

export type Problem = {
  /** The path, relative to the repository's root. */
  file: string
  line: number
  text: string
  /**
   * - `untranslated`: the text isn't in a `$t()`.
   * - `count`: the text has a `@count`, and its code has no text for 1.
   */
  type: 'untranslated' | 'count'
  /** The text's key, for a `count`. */
  key?: string
}

/** Files whose texts nobody sees, or that aren't written in code. */
const IGNORED_FILES = [
  /\.spec\.ts$/,
  /\.d\.ts$/,
  // The styleguide, only on the dev server.
  /(^|\/|\.)story\.(ts|vue)$/,
  // Tools for developers.
  /\/features\/(debug|dev-mode)\//,
  // An easter egg.
  /\/components\/Konami\//,
  // The server's answers are for the editor's code, its prompts for the model.
  /\/server\//,
  /\/skills\//,
  /^src\/modules\/composition\/runtime\/agent\//,
]

/**
 * Files whose texts are for the model: descriptions, errors and notes of the
 * agent's tools. Only their labels and what their templates show are for the
 * user.
 */
const MODEL_FILES = [
  /^src\/modules\/agent\/runtime\/(shared|app\/helpers|app\/tools)\//,
  /^src\/modules\/agent\/runtime\/app\/providers\/toolsProvider\.ts$/,
  /^src\/modules\/[^/]+\/runtime\/blokkli\/(tools|composition)\/.*\.ts$/,
  /^src\/modules\/composition\/runtime\/(shared|editor\/measure)\/.*\.ts$/,
]

/** The calls whose arguments never reach the user. */
const IGNORED_CALLS =
  /(^|\.)(\$?t|tw|defineOptions|defineBlokkliFeature|createLogger|query|queryAll|querySelector|querySelectorAll|closest|matches|includes|startsWith|endsWith|getModifierState|setRequestHeader|setAttribute|getAttribute|addEventListener|abort|describe)$|^console\.|logger\.|Error$|Exception$/i

/** The properties and variables whose value never reaches the user. */
const IGNORED_NAMES = new Set([
  'code',
  'debugLabel',
  // The readability analyzers' own documentation.
  'referenceTable',
  'class',
  'style',
  'rel',
])

/** The names of what the user sees, in a file whose texts are for the model. */
const LABEL_NAME = /label|title|placeholder|tooltip/i

const LANGUAGES = new Set(['en', 'de', 'fr', 'it'])

const IGNORED_ATTRIBUTES =
  /^(class|style|d|viewBox|transform|key-code|data-.*)$/

/** The attributes whose value is always a text for the user. */
const TEXT_ATTRIBUTES = new Set([
  'alt',
  'aria-label',
  'description',
  'label',
  'placeholder',
  'text',
  'title',
])

/** Whether the text has a word at all. For places that only hold texts. */
function hasWord(text: string): boolean {
  return /\p{L}{2,}/u.test(text.replace(/\bpx\b/g, ''))
}

/**
 * Whether a string looks like it's written for people: it starts with a
 * capitalised word, or has two words in a row. For places that can hold
 * anything.
 */
function looksLikeText(text: string): boolean {
  const isIdentifier = /^[A-Z]\w*[A-Z]\w*$/.test(text)
  return (
    (/^\s*\p{Lu}\p{Ll}+/u.test(text) && !isIdentifier) ||
    /\p{Ll}{2,} \p{Ll}{2,}/u.test(text)
  )
}

/** The utility classes that are a plain word. */
const CSS_WORDS =
  /^(absolute|block|border|fixed|flex|grid|group|grow|hidden|inline|invisible|italic|relative|rounded|shrink|sticky|transition|truncate|underline|uppercase)$/

/** Whether a string is a list of classes or a CSS value. */
function isCss(text: string): boolean {
  return (
    /[\d…](px|ms|deg)\b/.test(text) ||
    text
      .trim()
      .split(/\s+/)
      .every((word) => CSS_WORDS.test(word) || /^[^\p{Lu}]*[-:[]/u.test(word))
  )
}

/** The text of a string or a template, with `…` for what is filled in. */
function textOf(node: ts.Node): string | null {
  if (ts.isStringLiteralLike(node)) {
    return node.text
  }
  if (ts.isTemplateExpression(node)) {
    return [
      node.head.text,
      ...node.templateSpans.map((span) => span.literal.text),
    ].join('…')
  }
  return null
}

function nameOf(node: ts.Node): string | null {
  if (
    (ts.isPropertyAssignment(node) || ts.isVariableDeclaration(node)) &&
    (ts.isIdentifier(node.name) || ts.isStringLiteral(node.name))
  ) {
    return node.name.text
  }
  return null
}

function isComparison(node: ts.Node): boolean {
  return (
    ts.isBinaryExpression(node) &&
    [
      ts.SyntaxKind.EqualsEqualsToken,
      ts.SyntaxKind.EqualsEqualsEqualsToken,
      ts.SyntaxKind.ExclamationEqualsToken,
      ts.SyntaxKind.ExclamationEqualsEqualsToken,
      ts.SyntaxKind.InKeyword,
    ].includes(node.operatorToken.kind)
  )
}

/**
 * Whether the text is written out for each language: in an object with a text
 * per language, or by a function that gets the language.
 */
function isPerLanguage(node: ts.Node): boolean {
  if (ts.isObjectLiteralExpression(node)) {
    const names = node.properties.map(nameOf)
    return names.filter((name) => name && LANGUAGES.has(name)).length > 1
  }
  return (
    ts.isFunctionLike(node) &&
    node.parameters.some((param) => param.name.getText() === 'langcode')
  )
}

/** Whether the string is in a place whose strings never reach the user. */
function isIgnoredPlace(node: ts.Node, isForModel: boolean): boolean {
  let isLabel = false
  for (
    let child = node, parent = node.parent;
    parent;
    child = parent, parent = parent.parent
  ) {
    if (
      (ts.isCallExpression(parent) || ts.isNewExpression(parent)) &&
      child !== parent.expression &&
      IGNORED_CALLS.test(parent.expression.getText())
    ) {
      return true
    }
    if (
      ts.isImportDeclaration(parent) ||
      ts.isExportDeclaration(parent) ||
      ts.isTypeNode(parent) ||
      ts.isCaseClause(parent) ||
      isComparison(parent) ||
      isPerLanguage(parent) ||
      (ts.isElementAccessExpression(parent) &&
        parent.argumentExpression === child) ||
      (ts.isPropertyAssignment(parent) && parent.name === child)
    ) {
      return true
    }
    const name = nameOf(parent)
    if (name && IGNORED_NAMES.has(name)) {
      return true
    }
    // The component's name: `export default { name: 'Hover' }`.
    if (
      name === 'name' &&
      child === node &&
      ts.isExportAssignment(parent.parent.parent)
    ) {
      return true
    }
    isLabel ||= !!name && LABEL_NAME.test(name)
  }
  return isForModel && !isLabel
}

/** Whether the condition of an `if` or a `? :` looks at whether it's one. */
function checksForOne(condition: ts.Expression): boolean {
  return /[!=]==? ?['"]?1\b|> ?1\b|< ?2\b/.test(condition.getText())
}

/** Whether the code around a text with a `@count` has another one for 1. */
function hasTextForOne(call: ts.Node): boolean {
  for (let node = call; node.parent; node = node.parent) {
    const parent = node.parent
    if (
      ts.isConditionalExpression(parent) &&
      parent.condition !== node &&
      checksForOne(parent.condition)
    ) {
      return true
    }
    if (ts.isIfStatement(parent) && checksForOne(parent.expression)) {
      return true
    }
    // `if (count === 1) { return … }`, then the text.
    if (ts.isBlock(parent)) {
      const before = parent.statements.slice(
        0,
        parent.statements.indexOf(node as ts.Statement),
      )
      if (
        before.some(
          (statement) =>
            ts.isIfStatement(statement) && checksForOne(statement.expression),
        )
      ) {
        return true
      }
    }
  }
  return false
}

type Report = (problem: Omit<Problem, 'file'>) => void

function checkCode(
  code: string,
  firstLine: number,
  isForModel: boolean,
  report: Report,
) {
  const source = ts.createSourceFile(
    'code.ts',
    code,
    ts.ScriptTarget.Latest,
    true,
  )
  const lineOf = (node: ts.Node) =>
    firstLine + source.getLineAndCharacterOfPosition(node.getStart()).line

  const visit = (node: ts.Node) => {
    const text = textOf(node)
    if (
      text !== null &&
      looksLikeText(text) &&
      !isCss(text) &&
      !isIgnoredPlace(node, isForModel)
    ) {
      report({ line: lineOf(node), text, type: 'untranslated' })
    }

    if (
      ts.isCallExpression(node) &&
      /(^|\.)\$t$/.test(node.expression.getText())
    ) {
      const [key, defaultText] = node.arguments.map(textOf)
      // "Blocks: @count" reads right for every count.
      if (
        key &&
        defaultText?.includes('@count') &&
        !/: @count/.test(defaultText) &&
        !hasTextForOne(node)
      ) {
        report({ line: lineOf(node), text: defaultText, type: 'count', key })
      }
    }

    ts.forEachChild(node, visit)
  }
  visit(source)
}

/** The parts of Vue's template AST that hold texts (`NodeTypes`). */
const TEXT = 2
const INTERPOLATION = 5
const ATTRIBUTE = 6
const DIRECTIVE = 7

function checkTemplate(root: any, isForModel: boolean, report: Report) {
  // In parentheses, an object is an expression and not a block.
  const checkExpression = (expression: any) =>
    checkCode(
      `(${expression.content})`,
      expression.loc.start.line,
      isForModel,
      report,
    )

  const visit = (node: any) => {
    if (node.type === TEXT && hasWord(node.content)) {
      const text = node.content.trim().replace(/\s+/g, ' ')
      report({ line: node.loc.start.line, text, type: 'untranslated' })
    } else if (node.type === INTERPOLATION) {
      checkExpression(node.content)
    }

    for (const prop of node.props ?? []) {
      if (prop.type === ATTRIBUTE && prop.value) {
        const text = prop.value.content
        if (
          TEXT_ATTRIBUTES.has(prop.name)
            ? hasWord(text)
            : !IGNORED_ATTRIBUTES.test(prop.name) &&
              looksLikeText(text) &&
              !isCss(text)
        ) {
          report({ line: prop.loc.start.line, text, type: 'untranslated' })
        }
      } else if (
        prop.type === DIRECTIVE &&
        prop.exp &&
        !['for', 'slot'].includes(prop.name) &&
        !IGNORED_ATTRIBUTES.test(prop.arg?.content ?? '')
      ) {
        checkExpression(prop.exp)
      }
    }

    for (const child of node.children ?? []) {
      visit(child)
    }
  }
  visit(root)
}

/** Whether the file can hold texts that the user sees. */
export function isChecked(file: string): boolean {
  return (
    /^src\/(modules\/[^/]+\/)?runtime\/.*\.(ts|vue)$/.test(file) &&
    !IGNORED_FILES.some((pattern) => pattern.test(file))
  )
}

/** The problems of a file (its path is relative to the repository's root). */
export function findProblems(file: string, source: string): Problem[] {
  const problems: Problem[] = []
  const report: Report = (problem) => problems.push({ file, ...problem })
  const isForModel = MODEL_FILES.some((pattern) => pattern.test(file))

  if (!file.endsWith('.vue')) {
    checkCode(source, 1, isForModel, report)
    return problems
  }

  const { descriptor } = parse(source)
  if (descriptor.template?.ast) {
    checkTemplate(descriptor.template.ast, isForModel, report)
  }
  for (const block of [descriptor.script, descriptor.scriptSetup]) {
    if (block) {
      checkCode(block.content, block.loc.start.line, isForModel, report)
    }
  }
  return problems.sort((a, b) => a.line - b.line)
}

/**
 * What the check reports wrongly, with the reason: a file's texts, or the whole
 * file.
 */
export type TextExceptions = Record<string, string | Record<string, string>>

/** The same for the texts with a `@count`, by the text's key. */
export type CountExceptions = Record<string, string>

/**
 * Leaves out the exceptions. Those that no problem needs any more are returned
 * too: they would hide the next one.
 */
export function applyExceptions(
  problems: Problem[],
  texts: TextExceptions,
  counts: CountExceptions,
): { problems: Problem[]; unused: string[] } {
  const used = new Set<string>()

  const remaining = problems.filter((problem) => {
    if (problem.type === 'count') {
      const key = problem.key ?? ''
      used.add(key)
      return !Object.hasOwn(counts, key)
    }
    const exception = texts[problem.file]
    if (typeof exception === 'string') {
      used.add(problem.file)
      return false
    }
    used.add(`${problem.file}: ${problem.text}`)
    return !exception || !Object.hasOwn(exception, problem.text)
  })

  const all = [
    ...Object.entries(texts).flatMap(([file, exception]) =>
      typeof exception === 'string'
        ? [file]
        : Object.keys(exception).map((text) => `${file}: ${text}`),
    ),
    ...Object.keys(counts),
  ]
  return { problems: remaining, unused: all.filter((v) => !used.has(v)) }
}
