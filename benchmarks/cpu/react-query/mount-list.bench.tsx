// @vitest-environment jsdom
import { QueryClient, useQuery } from '@tanstack/react-query'
import { expect } from 'vitest'
import { createIssue, range } from '../../fixtures'
import { benchmark } from '../../harness'
import { createApp } from '../../react'

const issues = range(60, createIssue)

function Row({ id }: { id: number }) {
  const { data } = useQuery({
    queryKey: ['issues', 'detail', id],
    queryFn: () => Promise.resolve(createIssue(id)),
    staleTime: 60_000,
  })
  return data?.title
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

// The user returns to a page whose data is still fresh and leaves it again.
// More work to create, subscribe or remove an observer shows up here.
benchmark('open and leave a page with 60 cached queries', () => {
  const client = new QueryClient()
  for (const issue of issues) {
    client.setQueryData(['issues', 'detail', issue.id], issue)
  }
  const app = createApp(client)
  app.render(null)
  let opened: string | null

  return {
    run() {
      app.render(<Page />)
      opened = app.text()
      app.render(null)
    },
    verify() {
      expect(opened).toBe(issues.map((issue) => issue.title).join(''))
      expect(app.text()).toBe('')
      for (const { state } of client.getQueryCache().getAll()) {
        expect(state.dataUpdateCount).toBe(1)
      }
      expect(client.getQueryCache().findAll({ type: 'active' })).toEqual([])
    },
    cleanup: app.unmount,
  }
})
