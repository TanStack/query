import {
  QueryClient,
  dehydrate,
  getQueryState,
  hydrate,
  setQueryData,
} from '@tanstack/query-core'
import { expect } from 'vitest'
import { createIssue, range } from '../../fixtures'
import { benchmark } from '../../harness'

const issues = range(20, createIssue)
const now = Date.now()
const later = now + 1000

// What the server sends for every page
const createPages = (updatedAt: number) =>
  range(15, (page) => {
    const client = new QueryClient()
    for (const issue of issues) {
      setQueryData(client, ['page', page, { issue: issue.id }], issue, {
        updatedAt,
      })
    }
    return dehydrate(client)
  })
const pages = createPages(now)
const laterPages = createPages(later)

// The browser opens server-rendered pages, then opens them again, first with
// the same and later with newer data. Unnecessary work for queries that it
// already has shows up here.
benchmark('hydrate 15 pages of 20 queries: new, same and newer data', () => {
  const client = new QueryClient({
    defaultOptions: {
      queries: { staleTime: 60_000 },
      hydrate: {
        deserializeData: (issue: (typeof issues)[number]) => ({
          ...issue,
          createdAt: new Date(issue.createdAt),
        }),
      },
    },
  })
  const dates: Array<number | undefined> = []

  return {
    run() {
      for (const visit of [pages, pages, laterPages]) {
        visit.forEach((state) => hydrate(client, state))
        dates.push(
          getQueryState(client, ['page', 14, { issue: 19 }])?.dataUpdatedAt,
        )
      }
    },
    verify() {
      const queries = client.getQueryCache().getAll()
      // The date of the last query after each visit
      expect(dates).toEqual([now, now, later])
      expect(queries).toHaveLength(300)
      for (const query of queries) {
        expect(query.state).toMatchObject({
          data: { createdAt: expect.any(Date) },
          dataUpdatedAt: later,
        })
      }
    },
  }
})
