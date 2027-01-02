import type { FetchDirection } from './query'
import type { InfiniteData, InfiniteQueryPageParamsOptions } from './types'

/** The query options that decide which pages are loaded. */
export type PageLoaderOptions = InfiniteQueryPageParamsOptions<any, any> & {
  maxPages?: number
  pages?: number
}

/**
 * Creates the function that loads the pages of an infinite query. With a `direction`, it adds one
 * page to the cached ones. Otherwise, it loads all pages again, starting with the first one.
 * @param options - The options of the query. `pages` is the number of pages to load from the start.
 * It defaults to the number of cached pages.
 * @param data - The cached pages and page params, if any.
 * @param direction - The end to which `fetchNextPage` or `fetchPreviousPage` adds a page.
 * @returns A function that loads the pages with a callback for a single page. When a retry calls it
 * again, it continues with the page that failed, and keeps the pages that are already loaded.
 */
export const createPageLoader = (
  options: PageLoaderOptions,
  data: Partial<InfiniteData<unknown>> | undefined,
  direction: FetchDirection | undefined,
): ((
  fetchPage: (pageParam: unknown) => unknown,
) => Promise<InfiniteData<unknown>>) => {
  let { pages = [], pageParams = [] } = data ?? {}
  const previous = direction === 'backward'
  // `null` is a valid page param, so only a missing one falls back to the option
  let [pageParam = options.initialPageParam] = pageParams
  let remainingPages = 1

  const maxPages = options.maxPages

  /**
   * Keeps pages and page params in the same order when loading in either direction.
   * @param items - The current pages or page params.
   * @param item - The new page or page param.
   * @returns A new array with the item added and any excess removed from the other end.
   */
  const addItem = <T>(items: Array<T>, item: T) => {
    const next = previous ? [item, ...items] : [...items, item]
    if (maxPages) {
      return previous ? next.slice(0, maxPages) : next.slice(-maxPages)
    }
    return next
  }

  if (!direction) {
    remainingPages = (options.pages ?? pages.length) || 1
    pages = []
    pageParams = []
  }

  return async (fetchPage) => {
    while (remainingPages > 0) {
      if (pages.length) {
        pageParam = previous
          ? options.getPreviousPageParam?.(
              pages[0],
              pages,
              pageParams[0],
              pageParams,
            )
          : options.getNextPageParam(
              pages.at(-1),
              pages,
              pageParams.at(-1),
              pageParams,
            )
        if (pageParam == null) {
          break
        }
      }

      const page = await fetchPage(pageParam)
      pages = addItem(pages, page)
      pageParams = addItem(pageParams, pageParam)
      remainingPages--
    }

    return { pages, pageParams }
  }
}
