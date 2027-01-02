import type { NuxtPage } from '@nuxt/test-utils/e2e'

/** Records Vue's warnings and errors about the hydration, from now on. */
export function recordHydrationMessages(page: NuxtPage): string[] {
  const messages: string[] = []
  page.on('console', (message) => {
    if (
      ['warning', 'error'].includes(message.type()) &&
      /hydrat/i.test(message.text())
    ) {
      messages.push(message.text())
    }
  })
  page.on('pageerror', (error) => {
    if (/hydrat/i.test(error.message)) {
      messages.push(error.message)
    }
  })
  return messages
}
