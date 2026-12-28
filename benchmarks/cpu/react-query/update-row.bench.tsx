// @vitest-environment jsdom
import { QueryClient, useQuery } from '@tanstack/react-query'
import { expect } from 'vitest'
import { createIssue, range } from '../../fixtures'
import { benchmark, flushMicrotasks } from '../../harness'
import { createApp } from '../../react'

const queryKey = ['issues', 'list']
const issues = range(100, createIssue)

let renders = 0

function Row({ index }: { index: number }) {
  renders++
  const { data } = useQuery({
    queryKey,
    queryFn: () => Promise.resolve(issues),
    select: (list) => list[index],
    staleTime: 60_000,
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

// Issues of a list change one after the other. Every row selects its own issue,
// so only one renders again each time. More work for all the others shows up
// here.
benchmark('change 4 issues of a list, 100 rows select from it', () => {
  const client = new QueryClient()
  client.setQueryData(queryKey, issues)
  const app = createApp(client)
  app.render(<List />)
  renders = 0

  return {
    async run() {
      for (let changed = 0; changed < 4; changed++) {
        client.setQueryData<typeof issues>(
          queryKey,
          (list) =>
            list?.map((issue) =>
              issue.id === changed ? { ...issue, title: 'Changed' } : issue,
            ),
          // Time stands still, but every update needs its own date. Otherwise the
          // results of the other rows are equal, unlike in an app.
          { updatedAt: Date.now() + changed + 1 },
        )
        await flushMicrotasks()
      }
    },
    verify() {
      expect(renders).toBe(4)
      expect(app.text()).toBe(
        issues.map(({ id, title }) => (id < 4 ? 'Changed' : title)).join(''),
      )
    },
    cleanup: app.unmount,
  }
})
