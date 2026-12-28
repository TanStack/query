// @vitest-environment jsdom
import { QueryClient, useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { useEffect } from 'react'
import { expect } from 'vitest'
import { createIssue, range } from '../../fixtures'
import { flushMicrotasks, memoryBenchmark } from '../../harness'
import { createApp } from '../../react'

const fetchIssues = () => Promise.resolve(range(100, createIssue))

function Page({ project }: { project: number }) {
  const open = useQuery({
    queryKey: ['projects', project, 'open'],
    queryFn: fetchIssues,
  })
  const closed = useInfiniteQuery({
    queryKey: ['projects', project, 'closed'],
    queryFn: fetchIssues,
    initialPageParam: 0,
    getNextPageParam: (_, pages) =>
      pages.length < 2 ? pages.length : undefined,
  })
  const { hasNextPage, fetchNextPage } = closed
  useEffect(() => {
    if (hasNextPage) {
      fetchNextPage()
    }
  }, [hasNextPage, fetchNextPage])
  return `${open.data?.length} open, ${closed.data?.pages.flat().length} closed`
}

// The user opens one project after the other, and the app removes the queries
// of the closed ones. The last one stays open. The number grows if something
// keeps the data of the others until the next full garbage collection.
memoryBenchmark(
  'open 8 pages with 300 issues each, one after the other',
  () => {
    const client = new QueryClient()
    // The cache is a `Map`. When it is full, V8 replaces its table, and the old
    // one keeps its queries until a full collection. With 40 other queries it
    // has 64 places, enough for all pages.
    for (let id = 0; id < 40; id++) {
      client.setQueryData(['users', id], { id })
    }
    const app = createApp(client)
    app.render(null)
    const shown: Array<string | null> = []

    return {
      async run() {
        for (let project = 0; project < 8; project++) {
          app.render(<Page key={project} project={project} />)
          await flushMicrotasks()
          shown.push(app.text())
          client.removeQueries({ queryKey: ['projects'], type: 'inactive' })
        }
      },
      verify() {
        const queries = client
          .getQueryCache()
          .findAll({ queryKey: ['projects'] })
        expect(shown).toEqual(range(8, () => '100 open, 200 closed'))
        expect(queries.map((query) => query.queryKey[1])).toEqual([7, 7])
      },
      cleanup: app.unmount,
    }
  },
  'minor',
)
