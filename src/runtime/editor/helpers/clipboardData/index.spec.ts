// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { ClipboardData } from './index'

/** What a browser hands over of a paste. */
function pasted(
  files: { name: string; type: string }[],
  data: Record<string, string> = {},
): ClipboardData {
  return new ClipboardData({
    getData: (type: string) => data[type] ?? '',
    files: files.map(({ name, type }) => new File(['x'], name, { type })),
  } as unknown as DataTransfer)
}

const png = { name: 'image.png', type: 'image/png' }

const names = (data: ClipboardData) => data.images().map((file) => file.name)

describe('the images of a paste', () => {
  it('are its image files', () => {
    const pdf = { name: 'minutes.pdf', type: 'application/pdf' }
    expect(names(pasted([png, pdf]))).toEqual(['image.png'])
    expect(names(pasted([]))).toEqual([])
  })

  it('count beside the name of their file', () => {
    expect(names(pasted([png], { 'text/plain': 'image.png' }))).toEqual([
      'image.png',
    ])
  })

  it('count beside markup that has no text', () => {
    for (const html of [
      '<meta charset="utf-8"><img src="https://example.com/a.png" alt="A">',
      '<html><head><style>p { color: red }</style></head><body><!--StartFragment--><p>&nbsp;<img src="file:///a.png"></p><!--EndFragment--></body></html>',
      '<a href="https://example.com"><img src="a.png"></a>',
      '<ul><li><b><img src="a.png"></b></li></ul>',
      '<table><tr><td><img src="a.png"></td></tr></table>',
      '<div><style>img { width: 10px }</style><img src="a.png"></div>',
    ]) {
      expect(names(pasted([png], { 'text/html': html }))).toEqual(['image.png'])
    }
  })

  it('are left out beside a text that was copied', () => {
    const html = '<table><tr><td>Opening hours</td><td>8:00</td></tr></table>'
    expect(names(pasted([png], { 'text/html': html }))).toEqual([])
  })
})
