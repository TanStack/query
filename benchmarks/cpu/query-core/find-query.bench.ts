import { QueryClient } from '@tanstack/query-core'
import { expect } from 'vitest'
import { createIssue, range } from '../../fixtures'
import { benchmark } from '../../harness'
import type { Query } from '@tanstack/query-core'

const keys = range(50, (id) => ['projects', id, 'issues'])

// A dashboard looks up the first cached page of issues for each project.
benchmark(
  'find the first page for 50 projects in a cache of 500 queries',
  () => {
    const client = new QueryClient()
    const cache = client.getQueryCache()
    for (let page = 0; page < 10; page++) {
      for (const key of keys) {
        client.setQueryData([...key, page], [createIssue(page)])
      }
    }
    let checks = 0
    const predicate = (query: Query) => {
      checks++
      return query.state.data !== undefined
    }
    let matches: Array<Query | undefined>

    return {
      run() {
        matches = keys.map((queryKey) =>
          cache.find({ queryKey, exact: false, predicate }),
        )
      },
      verify() {
        expect(matches.map((query) => query?.queryKey)).toEqual(
          keys.map((key) => [...key, 0]),
        )
        expect(checks).toBe(keys.length)
      },
    }
  },
)
