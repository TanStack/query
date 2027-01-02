import * as queryCore from '@tanstack/query-core'
import * as reactQuery from '@tanstack/react-query'
import { describe, expect, it } from 'vitest'

describe('exports', () => {
  it('should re-export all values of query-core except the helpers for adapters', () => {
    const missing = Object.keys(queryCore).filter(
      (name) => !(name in reactQuery),
    )

    expect(missing.sort()).toStrictEqual([
      'defaultMutationOptions',
      'fetchOptimistic',
      'hydrateQueries',
      'resolveValue',
      'subscribeToSnapshot',
    ])
  })
})
