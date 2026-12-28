// @vitest-environment jsdom
import { QueryClient, useQuery } from '@tanstack/react-query'
import { expect } from 'vitest'
import { createIssue, range } from '../../fixtures'
import { flushMicrotasks, memoryBenchmark } from '../../harness'
import { createApp } from '../../react'

const issues = range(1000, createIssue)

function Row({ index }: { index: number }) {
  const { data } = useQuery({
    queryKey: ['issues', 'detail', index],
    queryFn: () => Promise.resolve(issues[index]!),
  })
  return data?.title
}

function List() {
  return (
    <div>
      {issues.map(({ id }) => (
        <Row key={id} index={id} />
      ))}
    </div>
  )
}

// A long list is open and every row has loaded its own query. The number grows
// if a mounted `useQuery` or its query needs more memory.
memoryBenchmark('mount 1,000 rows that load a query each', () => {
  const client = new QueryClient()
  const app = createApp(client)
  app.render(null)

  return {
    async run() {
      app.render(<List />)
      await flushMicrotasks()
    },
    verify() {
      const queries = client.getQueryCache().findAll({ type: 'active' })
      expect(queries).toHaveLength(1000)
      expect(app.text()).toBe(issues.map((issue) => issue.title).join(''))
    },
    cleanup: app.unmount,
  }
})
