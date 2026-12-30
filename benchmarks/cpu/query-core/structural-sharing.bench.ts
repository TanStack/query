import { QueryClient, setQueryData } from '@tanstack/query-core'
import { expect } from 'vitest'
import { createIssue, range } from '../../fixtures'
import { benchmark } from '../../harness'

const queryKey = ['issues', 'list', { page: 1, state: 'open' }]
const issues = range(100, createIssue)

// Response n has n changed rows. JSON, so that every call gets its own objects.
const responses = range(6, (changedRows) =>
  JSON.stringify(
    issues.map((issue, row) =>
      row < changedRows ? { ...issue, title: 'Changed' } : issue,
    ),
  ),
)

// Every new response differs in one row. `setQueryData` compares it with the
// cached list like a refetch does. All other rows have to keep their reference,
// so that only one row renders again. Slower comparing or copying of equal data
// shows up here.
benchmark('update a list of 100 issues 5 times, one changed each time', () => {
  const client = new QueryClient()
  const [firstList, ...refetchedLists] = responses.map((json): typeof issues =>
    JSON.parse(json),
  )
  const results = [setQueryData<typeof issues>(client, queryKey, firstList)]

  return {
    run() {
      for (const list of refetchedLists) {
        results.push(setQueryData<typeof issues>(client, queryKey, list))
      }
    },
    verify() {
      const rowsWithNewReference = refetchedLists.map((_, index) =>
        range(100, (row) => row).filter(
          (row) => results[index + 1]?.[row] !== results[index]?.[row],
        ),
      )
      expect(rowsWithNewReference).toEqual([[0], [1], [2], [3], [4]])
      expect(results.at(-1)).toEqual(refetchedLists.at(-1))
    },
  }
})
