/**
 * Whether the page's head has a `<style>` with exactly this CSS: a
 * composition's, once what the renderer gave `useHead` has reached the page.
 *
 * In the browser only, and in a file of its own: the server reads the other
 * helpers too.
 */
export function headHasStyle(css: string): boolean {
  return [...document.head.querySelectorAll('style')].some(
    (el) => el.textContent === css,
  )
}
