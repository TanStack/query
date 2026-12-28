// @vitest-environment jsdom
import { QueryClient, useQuery } from '@tanstack/react-query'
import { expect } from 'vitest'
import { createIssue, range } from '../../fixtures'
import { benchmark, flushMicrotasks } from '../../harness'
import { createApp } from '../../react'

const issues = range(40, createIssue)

let renders = 0

function Row({ id }: { id: number }) {
  renders++
  const { data, isPending } = useQuery({
    queryKey: ['issues', 'detail', id],
    queryFn: () => Promise.resolve(issues[id]!),
  })
  return isPending ? 'Loading' : data?.title
}

function Page() {
  return (
    <div>
      {issues.map(({ id }) => (
        <Row key={id} id={id} />
      ))}
    </div>
  )
}

// A page opens and every row loads its own query. It renders twice, while it
// loads and with the data. A slower fetch or one more render shows up here.
benchmark('open a page with 40 rows that load a query each', () => {
  const app = createApp(new QueryClient())
  app.render(null)
  renders = 0

  return {
    async run() {
      app.render(<Page />)
      await flushMicrotasks()
    },
    verify() {
      expect(renders).toBe(80)
      expect(app.text()).toBe(issues.map((issue) => issue.title).join(''))
    },
    cleanup: app.unmount,
  }
})
