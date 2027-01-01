import { createKey } from '@tanstack/query-test-utils'
import { describe, expect, it } from 'vitest'

describe('createKey', () => {
  it('should return a key', () => {
    const key = createKey()
    expect(key).toStrictEqual(['key-1'])
  })

  it('should return a new key each time', () => {
    expect(createKey()).not.toStrictEqual(createKey())
  })
})
