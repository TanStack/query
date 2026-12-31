import { QueryClient, QueryObserver } from '@tanstack/query-core'
import { expect } from 'vitest'
import { range } from '../../fixtures'
import { benchmark, flushMicrotasks } from '../../harness'

const queryKeys = range(100, (id) => ['stocks', id, 'price'])

// A WebSocket sends the prices of 100 stocks again and again, and the page shows
// 10 of them. The prices are small, so almost all of the work is in the cache.
// More work to write a value shows up here.
benchmark('receive 5 prices for each of 100 stocks', () => {
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity } },
  })
  for (const queryKey of queryKeys) {
    client.setQueryData(queryKey, 100)
  }
  const shown: Array<unknown> = []
  for (const queryKey of queryKeys.slice(0, 10)) {
    const observer = new QueryObserver(client, {
      queryKey,
      queryFn: () => Promise.resolve(100),
    })
    // The component reads only `data`
    observer.trackProp('data')
    observer.subscribe(({ data }) => {
      shown.push(data)
    })
  }

  return {
    async run() {
      for (let price = 101; price <= 105; price++) {
        for (const queryKey of queryKeys) {
          client.setQueryData(queryKey, price)
        }
        await flushMicrotasks()
      }
    },
    verify() {
      const queries = client.getQueryCache().getAll()
      expect(queries.map((query) => query.state.data)).toEqual(
        range(100, () => 105),
      )
      expect(shown).toEqual(range(50, (index) => 101 + Math.floor(index / 10)))
    },
  }
})
