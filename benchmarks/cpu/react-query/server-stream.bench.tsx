// @vitest-environment node
import { Writable } from 'node:stream'
import {
  QueryClient,
  QueryClientProvider,
  useSuspenseQuery,
} from '@tanstack/react-query'
import { Suspense } from 'react'
import { renderToPipeableStream } from 'react-dom/server'
import { expect } from 'vitest'
import { createIssue, range } from '../../fixtures'
import { benchmark } from '../../harness'

const issues = range(20, createIssue)

function Row({ id }: { id: number }) {
  const { data } = useSuspenseQuery({
    queryKey: ['issues', 'detail', id],
    queryFn: () => Promise.resolve(createIssue(id)),
    staleTime: 60_000,
  })
  return <li>{data.title}</li>
}

function Page({ client }: { client: QueryClient }) {
  return (
    <QueryClientProvider client={client}>
      <ul>
        {issues.map(({ id }) => (
          <Suspense key={id} fallback="Loading">
            <Row id={id} />
          </Suspense>
        ))}
      </ul>
    </QueryClientProvider>
  )
}

function streamPage() {
  return new Promise<string>((resolve, reject) => {
    let html = ''
    const response = new Writable({
      write(chunk, _encoding, done) {
        html += chunk
        done()
      },
      final(done) {
        resolve(html)
        done()
      },
    })
    const { pipe } = renderToPipeableStream(
      <Page client={new QueryClient()} />,
      { onShellReady: () => pipe(response), onError: reject },
    )
  })
}

// Without a loader, every component fetches its own data while the server already
// sends the rest of the page. More work for a query that suspends shows up here.
benchmark('stream 2 pages with 20 suspense queries each', () => {
  const pages: Array<string> = []

  return {
    async run() {
      for (let page = 0; page < 2; page++) {
        pages.push(await streamPage())
      }
    },
    verify() {
      expect(pages).toHaveLength(2)
      for (const page of pages) {
        expect(page.match(/Loading/g)).toHaveLength(20)
        for (const issue of issues) {
          expect(page).toContain(`<li>${issue.title}</li>`)
        }
      }
    },
  }
})
