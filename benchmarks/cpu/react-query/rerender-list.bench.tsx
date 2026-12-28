// @vitest-environment jsdom
import { QueryClient, useMutation, useQuery } from '@tanstack/react-query'
import { expect } from 'vitest'
import { createIssue, range } from '../../fixtures'
import { benchmark } from '../../harness'
import { createApp } from '../../react'

const issues = range(100, createIssue)
let selectCalls = 0

function Row({ id }: { id: number }) {
  const { data } = useQuery({
    queryKey: ['issues', 'detail', id],
    queryFn: () => Promise.resolve(createIssue(id)),
    select: (issue) => {
      selectCalls++
      return issue.title
    },
    staleTime: 60_000,
  })
  const { isPending } = useMutation({
    mutationFn: (title: string) => Promise.resolve({ id, title }),
  })
  return isPending ? 'Saving' : data
}

function List() {
  return (
    <div>
      {issues.map(({ id }) => (
        <Row key={id} id={id} />
      ))}
    </div>
  )
}

// A parent state changes, such as the text of a search field, and every row
// renders again with the same data. More work per render of a hook shows up
// here.
benchmark('render 100 rows with a query and a mutation again', () => {
  const client = new QueryClient()
  for (const issue of issues) {
    client.setQueryData(['issues', 'detail', issue.id], issue)
  }
  const app = createApp(client)
  app.render(<List />)
  selectCalls = 0

  return {
    run: () => app.render(<List />),
    verify() {
      // An inline `select` is a new function, so it runs in every render.
      expect(selectCalls).toBe(100)
      expect(app.text()).toBe(issues.map((issue) => issue.title).join(''))
    },
    cleanup: app.unmount,
  }
})
