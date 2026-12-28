// @vitest-environment jsdom
import { QueryClient, useQueries } from '@tanstack/react-query'
import { expect } from 'vitest'
import { createIssue, range } from '../../fixtures'
import { benchmark, flushMicrotasks } from '../../harness'
import { createApp } from '../../react'

const issues = range(15, createIssue)
const requests: Array<(title: string) => void> = []

async function respond(title: string) {
  await flushMicrotasks()
  while (requests.length > 0) {
    requests.splice(0, 5).forEach((resolve) => resolve(title))
    await flushMicrotasks()
  }
}

function Dashboard() {
  const { titles, isPending } = useQueries({
    queries: issues.map((issue) => ({
      queryKey: ['issues', 'detail', issue.id],
      queryFn: () =>
        new Promise<typeof issue>((resolve) => {
          requests.push((title) => resolve({ ...issue, title }))
        }),
    })),
    combine: (results) => ({
      titles: results.map((result) => result.data?.title),
      isPending: results.some((result) => result.isPending),
    }),
  })
  return isPending ? 'Loading' : titles.join()
}

// A dashboard loads its queries and refetches all of them later. The responses
// arrive in groups of five. More work to put the results together after each
// group shows up here.
benchmark('load and refetch 15 queries with useQueries', () => {
  const client = new QueryClient()
  const app = createApp(client)
  app.render(null)

  return {
    async run() {
      app.render(<Dashboard />)
      await respond('Loaded')
      client.invalidateQueries()
      await respond('Refetched')
    },
    verify() {
      expect(app.text()).toBe(issues.map(() => 'Refetched').join())
      expect(client.isFetching()).toBe(0)
    },
    cleanup: app.unmount,
  }
})
