import {
  QueryClient,
  dehydrate,
  environmentManager,
} from '@tanstack/query-core'
import { expect } from 'vitest'
import { createIssue, range } from '../../fixtures'
import { memoryBenchmark } from '../../harness'

environmentManager.setIsServer(() => true)

// Every request gets its own objects, as from a database.
const createIssues = () => range(50, createIssue)
const pageQueries = range(5, (project) => ({
  queryKey: ['issues', 'list', { project }],
  queryFn: () => Promise.resolve(createIssues()),
}))

// The app keeps its cache for a day and uses the same options on the server.
// Only the last 8 responses are not sent yet. The number grows if something,
// such as a timer, keeps the client of a finished request.
memoryBenchmark('handle 40 server requests, the last 8 are still open', () => {
  let openClients: Array<QueryClient> = []
  let dehydratedQueries = 0

  async function handleRequest() {
    const client = new QueryClient({
      defaultOptions: { queries: { gcTime: 24 * 60 * 60 * 1000 } },
    })
    await Promise.all(pageQueries.map((options) => client.query(options)))
    dehydratedQueries += dehydrate(client).queries.length
    return client
  }

  return {
    async run() {
      for (let round = 0; round < 5; round++) {
        openClients = await Promise.all(range(8, handleRequest))
      }
    },
    verify() {
      const openQueries = openClients.flatMap((client) =>
        client.getQueryCache().getAll(),
      )
      expect(dehydratedQueries).toBe(200)
      expect(openQueries.map((query) => query.state.data)).toEqual(
        range(40, createIssues),
      )
    },
  }
})
