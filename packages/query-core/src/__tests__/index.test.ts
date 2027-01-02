import * as queryCore from '@tanstack/query-core'
import * as internal from '@tanstack/query-core/internal'
import { describe, expect, it } from 'vitest'

describe('exports', () => {
  it('should keep adapter helpers out of the public entry point', () => {
    const shared = Object.keys(internal).filter((name) => name in queryCore)

    expect(shared).toStrictEqual([])
  })
})
