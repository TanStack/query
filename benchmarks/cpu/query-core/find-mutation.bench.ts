import { Mutation, QueryClient } from '@tanstack/query-core'
import { expect } from 'vitest'
import { range } from '../../fixtures'
import { benchmark } from '../../harness'

const keys = range(100, (id) => ['issues', 'update', id])

// Each issue was edited twice. A list looks up the first update for each row.
benchmark(
  'find the first update for 100 issues in a cache of 200 mutations',
  () => {
    const client = new QueryClient()
    const cache = client.getMutationCache()
    const firstUpdates = keys.map((mutationKey) =>
      Mutation.build(client, { mutationKey }),
    )
    for (const mutationKey of keys) {
      Mutation.build(client, { mutationKey })
    }
    let matches: Array<Mutation | undefined>

    return {
      run() {
        matches = keys.map((mutationKey) => cache.find({ mutationKey }))
      },
      verify() {
        expect(matches).toEqual(firstUpdates)
      },
    }
  },
)
