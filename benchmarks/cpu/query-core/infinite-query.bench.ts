import { InfiniteQueryObserver, QueryClient } from '@tanstack/query-core'
import { expect } from 'vitest'
import { range } from '../../fixtures'
import { benchmark, flushMicrotasks } from '../../harness'

const createPages = () =>
  range(10, (page) => ({
    items: range(10, (item) => ({ id: page * 10 + item, title: 'Item' })),
    nextPage: page < 9 ? page + 1 : undefined,
  }))
const pages = createPages()
const refetchedPages = createPages()

// The user scrolls to the end of a feed. Later the feed refetches all of its
// pages, one after the other. More work per page shows up here.
benchmark('scroll through 8 feeds of 10 pages, refetch them', () => {
  const client = new QueryClient()
  const requestedPages: Array<number> = []
  const feeds: Array<typeof pages | undefined> = []
  const unsubscribes: Array<() => void> = []

  return {
    async run() {
      for (let feed = 0; feed < 8; feed++) {
        let response = pages
        const observer = new InfiniteQueryObserver(client, {
          queryKey: ['feeds', feed],
          queryFn: ({ pageParam }) => {
            requestedPages.push(pageParam)
            return Promise.resolve(response[pageParam]!)
          },
          initialPageParam: 0,
          getNextPageParam: (page) => page.nextPage,
        })
        unsubscribes.push(observer.subscribe(() => {}))
        await flushMicrotasks()
        while (observer.getCurrentResult().hasNextPage) {
          await observer.fetchNextPage()
        }
        response = refetchedPages
        const { data } = await observer.refetch()
        feeds.push(data?.pages)
      }
    },
    verify() {
      expect(requestedPages).toEqual(range(160, (index) => index % 10))
      // The refetched pages are equal, so all 80 keep their reference
      expect(
        feeds.flat().filter((page, index) => page === pages[index % 10]),
      ).toHaveLength(80)
    },
    cleanup() {
      unsubscribes.forEach((unsubscribe) => unsubscribe())
    },
  }
})
