import {
  MutationObserver,
  QueryClient,
  cancelQueries,
  getQueryData,
  getQueryState,
  invalidateQueries,
  isMutating,
  notifyManager,
  setQueryData,
} from '@tanstack/query-core'
import { expect } from 'vitest'
import { createIssue, range } from '../../fixtures'
import { benchmark } from '../../harness'

const queryKey = ['issues', 'list', { page: 1 }]
const mutationKey = ['issues']
const issues = range(50, createIssue)

// A component changes every issue of a list with an optimistic update: cancel,
// read and write the list, then invalidate it. Every new result renders it and
// sets its options again. No component shows the list, so there is nothing to
// refetch. More work per mutation shows up here.
benchmark('50 optimistic updates of a list of 50 issues', () => {
  const client = new QueryClient()
  setQueryData(client, queryKey, issues)

  const createOptions = () => ({
    mutationKey,
    mutationFn: (id: number) => Promise.resolve(id),
    async onMutate(id: number) {
      await cancelQueries(client, { queryKey })
      const previous = getQueryData(client, queryKey)
      setQueryData<typeof issues>(client, queryKey, (list) =>
        list?.map((issue) =>
          issue.id === id ? { ...issue, title: 'Changed' } : issue,
        ),
      )
      return { previous }
    },
    onSettled: () =>
      isMutating(client, { mutationKey }) === 1
        ? invalidateQueries(client, { queryKey })
        : undefined,
  })
  const observer = new MutationObserver(client, createOptions())
  let renders = 0
  observer.subscribe(
    notifyManager.batchCalls(() => {
      renders++
      observer.setOptions(createOptions())
    }),
  )

  return {
    async run() {
      for (const { id } of issues) {
        await observer.mutate(id)
      }
    },
    verify() {
      expect(getQueryData(client, queryKey)).toEqual(
        issues.map((issue) => ({ ...issue, title: 'Changed' })),
      )
      expect(getQueryState(client, queryKey)?.isInvalidated).toBe(true)
      expect(
        client.getMutationCache().findAll({ status: 'success' }),
      ).toHaveLength(50)
      // At least the pending and the successful result of every mutation
      expect(renders).toBeGreaterThanOrEqual(100)
    },
  }
})
