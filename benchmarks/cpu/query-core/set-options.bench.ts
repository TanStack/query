import { QueryClient, QueryObserver } from '@tanstack/query-core'
import { expect } from 'vitest'
import { createIssue, range } from '../../fixtures'
import { benchmark } from '../../harness'

const issues = range(50, createIssue)
const createOptions = (id: number) => ({
  queryKey: ['issues', 'detail', id],
  queryFn: () => Promise.resolve(createIssue(id)),
})

// The rows of a list render again and again, for example while the user types.
// Every render creates new options with the same key. More work to see that
// there is nothing to do shows up here.
benchmark('set the same options of 50 queries 10 times', () => {
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: 60_000 } },
  })
  let notifications = 0
  const observers = issues.map((issue) => {
    client.setQueryData(['issues', 'detail', issue.id], issue)
    const observer = new QueryObserver(client, createOptions(issue.id))
    observer.subscribe(() => {
      notifications++
    })
    return observer
  })

  return {
    run() {
      for (let render = 0; render < 10; render++) {
        observers.forEach((observer, id) => {
          observer.setOptions(createOptions(id))
        })
      }
    },
    verify() {
      const results = observers.map((observer) => observer.getCurrentResult())
      expect(results.map((result) => result.data)).toEqual(issues)
      expect(client.isFetching()).toBe(0)
      expect(notifications).toBe(0)
    },
  }
})
