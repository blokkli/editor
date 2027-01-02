import { onBeforeUnmount, provide, reactive, ref } from '#imports'
import { INJECT_AGENT_APP } from '#blokkli/agent/app/helpers/injections'
import type { AgentApp, ImageAttachment } from '#blokkli/agent/app/types'

/**
 * For a story that shows images: draws one of each image's size, with the
 * size written on it, and provides them as the agent's. With `isGone`, none
 * is there: the browser no longer has them.
 */
export function provideStoryImages(
  images: ImageAttachment[],
  isGone = false,
): void {
  const urls: Map<string, string> = reactive(new Map())

  function draw({ id, width, height }: ImageAttachment): void {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d')
    if (!context) return
    const sky = context.createLinearGradient(0, 0, 0, height)
    sky.addColorStop(0, '#7cb8d8')
    sky.addColorStop(1, '#f3e3c3')
    context.fillStyle = sky
    context.fillRect(0, 0, width, height)
    context.fillStyle = '#2f6f5e'
    context.beginPath()
    context.ellipse(width / 2, height, width * 0.7, height * 0.4, 0, 0, 7)
    context.fill()
    context.fillStyle = 'white'
    context.font = `${Math.min(width, height) / 6}px sans-serif`
    context.textAlign = 'center'
    context.fillText(`${width} × ${height}`, width / 2, height * 0.85)
    canvas.toBlob((blob) => {
      if (blob) urls.set(id, URL.createObjectURL(blob))
    })
  }

  if (!isGone) images.forEach(draw)

  // All that an attachment asks the agent for, and a message, which offers
  // no retry while the agent works.
  provide(INJECT_AGENT_APP, {
    images: { url: (id: string) => urls.get(id) ?? null },
    isProcessing: ref(true),
  } as unknown as AgentApp)

  onBeforeUnmount(() => {
    for (const url of urls.values()) URL.revokeObjectURL(url)
  })
}
