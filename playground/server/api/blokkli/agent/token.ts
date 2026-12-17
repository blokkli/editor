import { createHmac, randomBytes } from 'node:crypto'

// The mock backend's tokens: any purpose, without a permission check.
export default defineEventHandler((event) => {
  const config = useRuntimeConfig()
  const authSecret = config.blokkli?.authSecret
  if (!authSecret) {
    throw createError({ statusCode: 500, message: 'authSecret not configured' })
  }

  const purpose = getQuery(event).purpose
  if (typeof purpose !== 'string' || !/^[a-z0-9_]+$/.test(purpose)) {
    throw createError({ statusCode: 400, message: 'Invalid purpose' })
  }

  // The nonce keeps two tokens of the same second apart: the agent's socket
  // takes each once.
  const payload = `${Math.floor(Date.now() / 1000)}:${randomBytes(12).toString('base64url')}:${purpose}`
  const hmac = createHmac('sha256', authSecret).update(payload).digest('hex')
  return { token: `${payload}:${hmac}` }
})
