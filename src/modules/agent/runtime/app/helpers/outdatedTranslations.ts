/**
 * The editor marks a paragraph's translation as outdated when its text
 * changes in the page's source language. Nothing that writes a translation clears
 * the mark: somebody says that the translation is up to date ("Mark as
 * up-to-date"). The agent sees the mark and clears it once the user asks for
 * it (`mark_translations_up_to_date`).
 */

/** What the mark is read from: a paragraph of the page, if the UUID is one. */
type GetBlock = (uuid: string) => { outdatedTranslations: string[] } | undefined

/**
 * The paragraphs among these whose translation in a language is marked as
 * outdated: each once, in the order they were given. A UUID that is no
 * paragraph of the page (the page's own, for one of its texts) is left out.
 */
export function outdatedAmong(
  getBlock: GetBlock,
  uuids: string[],
  language: string,
): string[] {
  return [...new Set(uuids)].filter((uuid) =>
    getBlock(uuid)?.outdatedTranslations.includes(language),
  )
}

/**
 * What the model is told after a translation whose paragraphs are still
 * marked: which ones, that the mark is the user's to clear, and how.
 *
 * @param uuids - The paragraphs that are still marked.
 * @param canMark - Whether the agent has the tool that clears the mark: the
 * backend can do it.
 */
export function stillOutdatedMessage(
  uuids: string[],
  canMark: boolean,
): string | undefined {
  if (!uuids.length) return undefined
  const marked = `The editor still marks the translation of ${uuids.length} paragraph(s) of this request as outdated: ${uuids.join(', ')}. Writing a translation doesn't clear the mark: the user decides when a translation is up to date.`
  return canMark
    ? `${marked} Tell them that these paragraphs are still marked, and offer to mark them as up to date. Call mark_translations_up_to_date only once they ask for it.`
    : `${marked} Tell them that these paragraphs are still marked: they mark them as up to date in the editor.`
}
