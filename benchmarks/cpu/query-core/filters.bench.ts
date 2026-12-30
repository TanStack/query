import { QueryClient } from '@tanstack/query-core/full'
import { expect } from 'vitest'
import { createIssue } from '../../fixtures'
import { benchmark } from '../../harness'

const issue = createIssue(1)

// After a mutation, an app invalidates the changed detail query and all lists
// of its entity, while a loading indicator counts running fetches. Filters that
// check more queries than necessary show up here.
benchmark('invalidate after 3 mutations in a cache of 1,000 queries', () => {
  const client = new QueryClient()
  for (const entity of ['issues', 'users', 'projects', 'comments', 'labels']) {
    for (let page = 0; page < 20; page++) {
      client.setQueryData([entity, 'list', { page }], [issue])
    }
    for (let id = 0; id < 180; id++) {
      client.setQueryData([entity, 'detail', id], issue)
    }
  }
  // Never settles, so that there is one running fetch to count
  void client.query({
    queryKey: ['users', 'detail', 0],
    queryFn: () => new Promise(() => {}),
  })
  let fetching = 0

  return {
    async run() {
      for (const entity of ['issues', 'users', 'projects']) {
        fetching += client.isFetching({ queryKey: [entity] })
        await client.invalidateQueries({
          queryKey: [entity, 'detail', 1],
          exact: true,
        })
        await client.invalidateQueries({ queryKey: [entity, 'list'] })
      }
    },
    verify() {
      const queries = client.getQueryCache().getAll()
      expect(queries).toHaveLength(1000)
      expect(fetching).toBe(1)
      // One detail query and 20 lists per mutation
      expect(queries.filter((query) => query.state.isInvalidated)).toHaveLength(
        63,
      )
    },
  }
})
