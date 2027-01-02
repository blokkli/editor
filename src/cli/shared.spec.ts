import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readEnvFile } from './shared'

describe('readEnvFile', () => {
  const keys = [
    'BK_PLAIN',
    'BK_QUOTED',
    'BK_EXPORTED',
    'BK_COMMENTED',
    'BK_SET',
  ]

  afterEach(() => {
    for (const key of keys) Reflect.deleteProperty(process.env, key)
  })

  it('reads .env lines as process.loadEnvFile does, and keeps what is set', () => {
    const dir = mkdtempSync(join(tmpdir(), 'blokkli-env-'))
    const path = join(dir, '.env')
    writeFileSync(
      path,
      [
        '# a comment',
        'BK_PLAIN=plain=value',
        'BK_QUOTED="a # quoted value"',
        'export BK_EXPORTED=exported',
        'BK_COMMENTED=value # a comment',
        'BK_SET=from-file',
        'not a line',
        '',
      ].join('\n'),
    )
    process.env.BK_SET = 'from-environment'
    readEnvFile(path)
    expect(process.env.BK_PLAIN).toBe('plain=value')
    expect(process.env.BK_QUOTED).toBe('a # quoted value')
    expect(process.env.BK_EXPORTED).toBe('exported')
    expect(process.env.BK_COMMENTED).toBe('value')
    expect(process.env.BK_SET).toBe('from-environment')
  })
})
