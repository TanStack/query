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
export function createPageLoader(
  options: PageLoaderOptions,
  data: Partial<InfiniteData<unknown>> | undefined,
  direction: FetchDirection | undefined,
): (
  fetchPage: (pageParam: unknown) => unknown,
) => Promise<InfiniteData<unknown>> {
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
  function addItem<T>(items: Array<T>, item: T) {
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

/**
 * Computes the page param of the page after the last one, with the `getNextPageParam` option.
 * @param options - The infinite query options.
 * @param data - The current pages and page params.
 * @returns The next page param, or `undefined` if there are no pages yet.
 */
function getNextPageParam(
  options: InfiniteQueryPageParamsOptions<any>,
  { pages, pageParams }: InfiniteData<unknown>,
): unknown | undefined {
  return pages.length > 0
    ? options.getNextPageParam(
        pages.at(-1),
        pages,
        pageParams.at(-1),
        pageParams,
      )
    : undefined
}

/**
 * Computes the page param of the page before the first one, with the `getPreviousPageParam`
 * option.
 * @param options - The infinite query options.
 * @param data - The current pages and page params.
 * @returns The previous page param, or `undefined` if there are no pages yet or no
 * `getPreviousPageParam` option.
 */
function getPreviousPageParam(
  options: InfiniteQueryPageParamsOptions<any>,
  { pages, pageParams }: InfiniteData<unknown>,
): unknown | undefined {
  return pages.length > 0
    ? options.getPreviousPageParam?.(pages[0], pages, pageParams[0], pageParams)
    : undefined
}

/**
 * Checks if there is a next page.
 * @param options - The infinite query options with `getNextPageParam`.
 * @param data - The current pages and page params.
 * @returns `true` if `getNextPageParam` returns a value other than `null` or `undefined`.
 */
export function hasNextPage(
  options: InfiniteQueryPageParamsOptions<any, any>,
  data?: InfiniteData<unknown>,
): boolean {
  return !!data && getNextPageParam(options, data) != null
}

/**
 * Checks if there is a previous page.
 * @param options - The infinite query options with `getPreviousPageParam`.
 * @param data - The current pages and page params.
 * @returns `true` if `getPreviousPageParam` is set and returns a value other than `null` or
 * `undefined`.
 */
export function hasPreviousPage(
  options: InfiniteQueryPageParamsOptions<any, any>,
  data?: InfiniteData<unknown>,
): boolean {
  return !!data && getPreviousPageParam(options, data) != null
}
