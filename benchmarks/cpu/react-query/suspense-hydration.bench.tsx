// @vitest-environment jsdom
import {
  HydrationBoundary,
  QueryClient,
  dehydrate,
  useSuspenseQuery,
} from '@tanstack/react-query'
import { Suspense } from 'react'
import { expect } from 'vitest'
import { createIssue, range } from '../../fixtures'
import { benchmark } from '../../harness'
import { createApp } from '../../react'

const issues = range(30, createIssue)
const loaderClient = new QueryClient()
for (const issue of issues) {
  loaderClient.setQueryData(['issues', 'detail', issue.id], issue)
}
const state = dehydrate(loaderClient)

function Row({ id }: { id: number }) {
  const { data } = useSuspenseQuery({
    queryKey: ['issues', 'detail', id],
    queryFn: () => Promise.resolve(createIssue(id)),
    staleTime: 60_000,
  })
  return data.title
}

function Page({ search }: { search: string }) {
  return (
    <HydrationBoundary state={state}>
      <Suspense fallback="Loading">
        <div>
          {search}
          {issues.map(({ id }) => (
            <Row key={id} id={id} />
          ))}
        </div>
      </Suspense>
    </HydrationBoundary>
  )
}

// A loader has fetched the data of a page, so nothing suspends. The user types
// three letters and leaves. More work in the Suspense hooks or in
// `HydrationBoundary` shows up here.
benchmark('hydrate 30 suspense queries, render 4 times and leave', () => {
  const app = createApp(new QueryClient())
  app.render(null)
  let opened: string | null

  return {
    run() {
      for (const search of ['', 'a', 'ab', 'abc']) {
        app.render(<Page search={search} />)
      }
      opened = app.text()
      app.render(null)
    },
    verify() {
      expect(opened).toBe(`abc${issues.map((issue) => issue.title).join('')}`)
      expect(app.text()).toBe('')
    },
    cleanup: app.unmount,
  }
})
