import type {
  DataTag,
  DefaultError,
  InfiniteData,
  InfiniteQueryObserverOptions,
  QueryKey,
} from '@tanstack/query-core'

/**
 * You can generally pass everything to `infiniteQueryOptions` that you can also
 * pass to `createInfiniteQueryController`. These options can be shared across
 * controllers and imperative APIs such as `queryClient.infiniteQuery`.
 * `options.queryKey` is required and is the query key to generate options for.
 * @param options - The infinite query options to use — everything you can pass
 * to `createInfiniteQueryController`.
 * @returns The same options object, typed so that `queryKey` carries the
 * inferred data type.
 * @see {@link createInfiniteQueryController} to run an infinite query with
 * these options.
 * @example
 * A parameterized factory, so the same options object can be reused per
 * `postId`:
 * ```ts
 * import { LitElement, html } from 'lit'
 * import {
 *   createInfiniteQueryController,
 *   infiniteQueryOptions,
 * } from '@tanstack/lit-query'
 *
 * export const commentsOptions = (postId: string) =>
 *   infiniteQueryOptions({
 *     queryKey: ['post', postId, 'comments'],
 *     queryFn: ({ pageParam }) => fetchComments(postId, pageParam),
 *     initialPageParam: 0,
 *     getNextPageParam: (lastPage) => lastPage.nextId,
 *   })
 *
 * class CommentsView extends LitElement {
 *   static properties = { postId: { type: String } }
 *
 *   declare postId: string
 *
 *   private readonly comments = createInfiniteQueryController(this, () =>
 *     commentsOptions(this.postId),
 *   )
 *
 *   render() {
 *     const query = this.comments()
 *
 *     if (query.isPending) return html`Loading...`
 *     if (query.isError) return html`Error: ${query.error.message}`
 *
 *     return html`
 *       <ul>
 *         ${query.data.pages.map((page) =>
 *           page.comments.map((comment) => html`<li>${comment.text}</li>`),
 *         )}
 *       </ul>
 *       <button
 *         ?disabled=${!query.hasNextPage}
 *         @click=${() => this.comments.fetchNextPage()}
 *       >
 *         Load more
 *       </button>
 *     `
 *   }
 * }
 * ```
 */
export function infiniteQueryOptions<
  TQueryFnData = unknown,
  TError = DefaultError,
  TData = InfiniteData<TQueryFnData>,
  TQueryKey extends QueryKey = QueryKey,
  TPageParam = unknown,
>(
  options: InfiniteQueryObserverOptions<
    TQueryFnData,
    TError,
    TData,
    TQueryKey,
    TPageParam
  >,
): InfiniteQueryObserverOptions<
  TQueryFnData,
  TError,
  TData,
  TQueryKey,
  TPageParam
> & {
  queryKey: DataTag<TQueryKey, InfiniteData<TQueryFnData>, TError>
}

export function infiniteQueryOptions(options: unknown) {
  return options
}
