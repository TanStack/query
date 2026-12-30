import { QueryClient } from '@tanstack/query-core/full'
import { expect } from 'vitest'
import { createIssue, range } from '../../fixtures'
import { benchmark } from '../../harness'

const issues = range(200, createIssue)
const detailKey = (id: number) => ['issues', 'detail', id]
const failToFetch = () => Promise.reject(new Error('The issue is not cached'))

// A list response fills the detail queries, route loaders find them in the
// cache, and events read and change them. Slower hashing of keys or merging of
// default options shows up here.
benchmark('seed, load, read and update 200 detail queries', () => {
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: 60_000 } },
  })
  client.setQueryDefaults(['issues'], { gcTime: 60_000 })
  client.setQueryDefaults(['issues', 'list'], { staleTime: 5_000 })
  client.setQueryDefaults(['users'], { staleTime: Infinity })
  const loaded: Array<unknown> = []
  const read: Array<unknown> = []

  return {
    async run() {
      for (const issue of issues) {
        client.setQueryData(detailKey(issue.id), issue)
      }
      for (const { id } of issues) {
        loaded.push(
          await client.query({ queryKey: detailKey(id), queryFn: failToFetch }),
        )
      }
      for (const { id } of issues) {
        read.push(client.getQueryData(detailKey(id)))
      }
      for (const { id } of issues) {
        client.setQueryData<(typeof issues)[number]>(
          detailKey(id),
          (issue) => issue && { ...issue, title: 'Changed' },
        )
      }
    },
    verify() {
      const updated = client.getQueriesData({ queryKey: ['issues', 'detail'] })
      expect(loaded).toEqual(issues)
      expect(read).toEqual(issues)
      expect(updated.map(([, issue]) => issue)).toEqual(
        issues.map((issue) => ({ ...issue, title: 'Changed' })),
      )
    },
  }
})
