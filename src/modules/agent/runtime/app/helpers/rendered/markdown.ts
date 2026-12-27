import type TurndownService from 'turndown'

/**
 * Elements without anything to read. A filter by node name, since turndown's
 * `TagName` is a key of `HTMLElementTagNameMap`, which has no `svg`. In upper
 * case: an svg's name is "svg" in an HTML document too, where only the
 * names of HTML's own elements are upper case.
 */
const REMOVED_TAGS = new Set(['SVG', 'IFRAME', 'VIDEO', 'AUDIO', 'CANVAS'])

/**
 * Whether the element is an image: an `<img>`, or what the site marks as one
 * (`role="img"`: a chart around its drawing, an icon).
 */
function isImage(node: Node): node is HTMLElement {
  return (
    node.nodeName === 'IMG' ||
    (node as HTMLElement).getAttribute?.('role') === 'img'
  )
}

/**
 * An image as text: its name, on a line of its own. The address of its file
 * says nothing, and a page has many. Nothing of what is inside it either: the
 * texts of a chart's drawing are its axis and legend, and its label has the
 * values. A screen reader gets the same (WAI-ARIA: the children of the role
 * `img` are presentational).
 */
function imageText(image: HTMLElement): string {
  const name = (
    image.getAttribute('aria-label') ||
    image.getAttribute('alt') ||
    ''
  )
    .replace(/\s+/g, ' ')
    .trim()
  return (
    '\n\n' + (name ? `(image: ${name})` : '(image without alt text)') + '\n\n'
  )
}

/** The attributes of a cell that say what the table is. */
const CELL_ATTRIBUTES = ['colspan', 'rowspan', 'scope']

/** A cell that takes the place of several. */
function spans(cell: HTMLTableCellElement): boolean {
  return cell.colSpan > 1 || cell.rowSpan > 1
}

/**
 * The row that names the columns: one in the table's head, or a first row of
 * header cells only.
 */
function isHeaderRow(row: HTMLTableRowElement, index: number): boolean {
  if (row.parentElement?.nodeName === 'THEAD') {
    return true
  }
  const cells = Array.from(row.cells)
  return (
    index === 0 &&
    cells.length > 0 &&
    cells.every((cell) => cell.nodeName === 'TH')
  )
}

/**
 * A table as text. turndown has no rule for one, and gives each cell as a
 * paragraph: the table is gone.
 *
 * A table whose first row, and only that, names its columns is a Markdown
 * table. Any other stays HTML, with only what says what it is: a Markdown
 * table always has a header row, so it couldn't show that the table has none,
 * or that it has header cells at the start of its rows.
 */
function tableText(
  table: HTMLTableElement,
  cellText: (cell: HTMLTableCellElement) => string,
): string {
  const rows = Array.from(table.rows)
  if (!rows.length) {
    return ''
  }
  const caption = (table.caption?.textContent ?? '').replace(/\s+/g, ' ').trim()
  const cells = rows.flatMap((row) => Array.from(row.cells))
  const headerRows = rows.filter(isHeaderRow)

  const asMarkdown =
    headerRows.length === 1 &&
    headerRows[0] === rows[0] &&
    !cells.some(spans) &&
    !cells.some((cell) => cell.querySelector('table')) &&
    rows
      .slice(1)
      .every((row) =>
        Array.from(row.cells).every((cell) => cell.nodeName === 'TD'),
      )

  if (asMarkdown) {
    const line = (texts: string[]) => '| ' + texts.join(' | ') + ' |'
    const lines = rows.map((row) =>
      line(
        Array.from(row.cells).map((cell) =>
          cellText(cell).replace(/\|/g, '\\|'),
        ),
      ),
    )
    lines.splice(1, 0, line(Array.from(rows[0]!.cells).map(() => '---')))
    return (caption ? caption + '\n\n' : '') + lines.join('\n')
  }

  const lines = rows.map((row) => {
    const texts = Array.from(row.cells).map((cell) => {
      const tag = cell.nodeName.toLowerCase()
      const attributes = CELL_ATTRIBUTES.filter((name) =>
        name === 'scope' ? cell.hasAttribute(name) : spans(cell),
      )
        .filter((name) => cell.hasAttribute(name))
        .map((name) => ` ${name}="${cell.getAttribute(name)}"`)
        .join('')
      return `<${tag}${attributes}>${cellText(cell)}</${tag}>`
    })
    return '<tr>' + texts.join('') + '</tr>'
  })
  if (caption) {
    lines.unshift(`<caption>${caption}</caption>`)
  }
  return ['<table>', ...lines, '</table>'].join('\n')
}

/**
 * Rendered HTML as Markdown: what a part of the page shows.
 *
 * turndown is imported when it's needed, so that it stays out of the agent's
 * bundle for who never loads the tool. As the agent's DropHandler does.
 */
export async function toMarkdown(html: string | HTMLElement): Promise<string> {
  const { default: Turndown } = await import('turndown')
  const turndown: TurndownService = new Turndown({
    headingStyle: 'atx',
    codeBlockStyle: 'fenced',
    bulletListMarker: '-',
    // turndown asks no rule about an element without text: an icon that the
    // site marks as an image has only its label.
    blankReplacement: (_content, node) =>
      isImage(node)
        ? imageText(node)
        : (node as { isBlock?: boolean }).isBlock
          ? '\n\n'
          : '',
  })
  turndown.remove((node) => REMOVED_TAGS.has(node.nodeName.toUpperCase()))

  // A cell's content as Markdown, on one line. A table in a cell is its text.
  const cellText = (cell: HTMLTableCellElement) =>
    (cell.querySelector('table')
      ? (cell.textContent ?? '')
      : turndown.turndown(cell)
    )
      .replace(/\s*\n\s*/g, ' ')
      .trim()

  turndown.addRule('image', {
    filter: isImage,
    replacement: (_content, node) => imageText(node as HTMLElement),
  })

  turndown.addRule('table', {
    filter: 'table',
    replacement: (_content, node) => {
      const text = tableText(node as HTMLTableElement, cellText)
      return text ? '\n\n' + text + '\n\n' : ''
    },
  })

  return turndown.turndown(html)
}
