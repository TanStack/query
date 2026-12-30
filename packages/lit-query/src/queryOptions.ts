import type {
  DataTag,
  DefaultError,
  InitialDataFunction,
  NonUndefinedGuard,
  OmitKeyof,
  QueryFunction,
  QueryKey,
  QueryObserverOptions,
  SkipToken,
} from '@tanstack/query-core'

/**
 * The options accepted by the `queryOptions` overload selected when
 * `initialData` is known to be defined — a value, or a function that always
 * returns one — so `initialData` is checked against the type your `queryFn`
 * resolves to, and `data` is typed as never `undefined` (unless a `select`
 * changes `TData` to include `undefined`).
 * @template TQueryFnData - The type your `queryFn` resolves to.
 * @template TError - The type of errors your `queryFn` may throw.
 * @template TData - The type `data` ends up as after `select` runs.
 * @template TQueryKey - The type of your `queryKey`.
 */
export type DefinedInitialDataOptions<
  TQueryFnData = unknown,
  TError = DefaultError,
  TData = TQueryFnData,
  TQueryKey extends QueryKey = QueryKey,
> = Omit<
  QueryObserverOptions<TQueryFnData, TError, TData, TQueryFnData, TQueryKey>,
  'queryFn'
> & {
  initialData:
    | NonUndefinedGuard<TQueryFnData>
    | (() => NonUndefinedGuard<TQueryFnData>)
  queryFn?: QueryFunction<TQueryFnData, TQueryKey>
}

/**
 * The options accepted by the `queryOptions` overload selected when `queryFn`
 * is not `skipToken` and `initialData` is omitted, may be `undefined`, or is a
 * function that may return `undefined` — same as
 * {@link UndefinedInitialDataOptions}, but `queryFn` may not be `skipToken`.
 * @template TQueryFnData - The type your `queryFn` resolves to.
 * @template TError - The type of errors your `queryFn` may throw.
 * @template TData - The type `data` ends up as after `select` runs.
 * @template TQueryKey - The type of your `queryKey`.
 */
export type UnusedSkipTokenOptions<
  TQueryFnData = unknown,
  TError = DefaultError,
  TData = TQueryFnData,
  TQueryKey extends QueryKey = QueryKey,
> = OmitKeyof<
  QueryObserverOptions<TQueryFnData, TError, TData, TQueryFnData, TQueryKey>,
  'queryFn'
> & {
  queryFn?: Exclude<
    QueryObserverOptions<
      TQueryFnData,
      TError,
      TData,
      TQueryFnData,
      TQueryKey
    >['queryFn'],
    SkipToken | undefined
  >
}

/**
 * The options accepted by the `queryOptions` overload selected when
 * `initialData` is omitted, may be `undefined`, or is a function that may
 * return `undefined` — `data` may be `undefined` while the query is `pending`.
 * @template TQueryFnData - The type your `queryFn` resolves to.
 * @template TError - The type of errors your `queryFn` may throw.
 * @template TData - The type `data` ends up as after `select` runs.
 * @template TQueryKey - The type of your `queryKey`.
 */
export type UndefinedInitialDataOptions<
  TQueryFnData = unknown,
  TError = DefaultError,
  TData = TQueryFnData,
  TQueryKey extends QueryKey = QueryKey,
> = QueryObserverOptions<
  TQueryFnData,
  TError,
  TData,
  TQueryFnData,
  TQueryKey
> & {
  initialData?:
    | undefined
    | InitialDataFunction<NonUndefinedGuard<TQueryFnData>>
    | NonUndefinedGuard<TQueryFnData>
}

/**
 * You can generally pass everything to `queryOptions` that you can also pass to
 * `createQueryController`. These options can be shared across controllers and
 * imperative APIs such as `queryClient.query`. `options.queryKey` is required
 * and is the query key to generate options for.
 *
 * This overload is selected when `initialData` is known to be defined, so the
 * query is seeded in the cache with `initialData` and starts out `success`. The
 * resulting `data` is typed as never `undefined` (unless a `select` changes
 * `TData` to include `undefined`).
 * @param options - The {@link DefinedInitialDataOptions} to use — everything
 * you can pass to `createQueryController`, with `initialData` known to be
 * defined.
 * @returns The same options object, typed so that `queryKey` carries the
 * inferred data type.
 * @see {@link createQueryController} to run a query with these options.
 * @example
 * ```ts
 * import { LitElement, html } from 'lit'
 * import { createQueryController, queryOptions } from '@tanstack/lit-query'
 *
 * export const todosOptions = queryOptions({
 *   queryKey: ['todos'],
 *   queryFn: fetchTodos,
 *   initialData: [],
 * })
 *
 * class TodosView extends LitElement {
 *   private readonly todos = createQueryController(this, todosOptions)
 *
 *   render() {
 *     // `data` is `Todo[]`, never `undefined`, thanks to `initialData` — even if
 *     // a refetch fails, so the list stays visible alongside the error.
 *     const query = this.todos()
 *
 *     return html`
 *       ${query.isError ? html`<span>Error: ${query.error.message}</span>` : null}
 *       <ul>${query.data.map((todo) => html`<li>${todo.title}</li>`)}</ul>
 *     `
 *   }
 * }
 * ```
 */
export function queryOptions<
  TQueryFnData = unknown,
  TError = DefaultError,
  TData = TQueryFnData,
  TQueryKey extends QueryKey = QueryKey,
>(
  options: DefinedInitialDataOptions<TQueryFnData, TError, TData, TQueryKey>,
): DefinedInitialDataOptions<TQueryFnData, TError, TData, TQueryKey> & {
  queryKey: DataTag<TQueryKey, TQueryFnData, TError>
}

/**
 * You can generally pass everything to `queryOptions` that you can also pass to
 * `createQueryController`. These options can be shared across controllers and
 * imperative APIs such as `queryClient.query`. `options.queryKey` is required
 * and is the query key to generate options for.
 *
 * This overload is selected when `queryFn` is not `skipToken` and `initialData`
 * is omitted, may be `undefined`, or is a function that may return `undefined`.
 * @param options - The {@link UnusedSkipTokenOptions} to use — everything you
 * can pass to `createQueryController`.
 * @returns The same options object, typed so that `queryKey` carries the
 * inferred data type.
 * @see {@link createQueryController} to run a query with these options.
 * @example
 * A parameterized factory, so the same options object can be reused per `id`:
 * ```ts
 * import { LitElement, html } from 'lit'
 * import { createQueryController, queryOptions } from '@tanstack/lit-query'
 *
 * export const postOptions = (id: string) =>
 *   queryOptions({
 *     queryKey: ['post', id],
 *     queryFn: () => fetchPost(id),
 *   })
 *
 * class PostView extends LitElement {
 *   static properties = { postId: { type: String } }
 *
 *   declare postId: string
 *
 *   private readonly post = createQueryController(this, () =>
 *     postOptions(this.postId),
 *   )
 *
 *   render() {
 *     const query = this.post()
 *
 *     if (query.isPending) return html`Loading...`
 *     if (query.isError) return html`Error: ${query.error.message}`
 *
 *     return html`<h1>${query.data.title}</h1>`
 *   }
 * }
 * ```
 */
export function queryOptions<
  TQueryFnData = unknown,
  TError = DefaultError,
  TData = TQueryFnData,
  TQueryKey extends QueryKey = QueryKey,
>(
  options: UnusedSkipTokenOptions<TQueryFnData, TError, TData, TQueryKey>,
): UnusedSkipTokenOptions<TQueryFnData, TError, TData, TQueryKey> & {
  queryKey: DataTag<TQueryKey, TQueryFnData, TError>
}

/**
 * You can generally pass everything to `queryOptions` that you can also pass to
 * `createQueryController`. These options can be shared across controllers and
 * imperative APIs such as `queryClient.query`. `options.queryKey` is required
 * and is the query key to generate options for.
 *
 * This overload is selected when `queryFn` is, or may be, `skipToken`, whether
 * or not `initialData` is defined.
 * @param options - The {@link UndefinedInitialDataOptions} to use — everything
 * you can pass to `createQueryController`.
 * @returns The same options object, typed so that `queryKey` carries the
 * inferred data type.
 * @remarks This is the only overload that accepts `queryFn: skipToken`, shown
 * below.
 * @see {@link createQueryController} to run a query with these options.
 * @example
 * A parameterized factory, so the same options object can be reused per `id`:
 * ```ts
 * import { LitElement, html } from 'lit'
 * import { createQueryController, queryOptions } from '@tanstack/lit-query'
 *
 * export const postOptions = (id: string) =>
 *   queryOptions({
 *     queryKey: ['post', id],
 *     queryFn: () => fetchPost(id),
 *   })
 *
 * class PostView extends LitElement {
 *   static properties = { postId: { type: String } }
 *
 *   declare postId: string
 *
 *   private readonly post = createQueryController(this, () =>
 *     postOptions(this.postId),
 *   )
 *
 *   render() {
 *     const query = this.post()
 *
 *     if (query.isPending) return html`Loading...`
 *     if (query.isError) return html`Error: ${query.error.message}`
 *
 *     return html`<h1>${query.data.title}</h1>`
 *   }
 * }
 * ```
 * @example
 * A factory that disables the query, type safe, until `postId` is set:
 * ```ts
 * import { LitElement, html } from 'lit'
 * import {
 *   createQueryController,
 *   queryOptions,
 *   skipToken,
 * } from '@tanstack/lit-query'
 *
 * export const postOptions = (postId: number | undefined) =>
 *   queryOptions({
 *     queryKey: ['post', postId],
 *     queryFn: postId != null ? () => fetchPost(postId) : skipToken,
 *   })
 *
 * class PostView extends LitElement {
 *   static properties = { postId: { type: Number } }
 *
 *   declare postId: number | undefined
 *
 *   private readonly post = createQueryController(this, () =>
 *     postOptions(this.postId),
 *   )
 *
 *   render() {
 *     const query = this.post()
 *
 *     if (this.postId == null) return html`Select a post`
 *     if (query.isLoading) return html`Loading...`
 *     if (query.isError) return html`Error: ${query.error.message}`
 *
 *     return html`<h1>${query.data?.title}</h1>`
 *   }
 * }
 * ```
 */
export function queryOptions<
  TQueryFnData = unknown,
  TError = DefaultError,
  TData = TQueryFnData,
  TQueryKey extends QueryKey = QueryKey,
>(
  options: UndefinedInitialDataOptions<TQueryFnData, TError, TData, TQueryKey>,
): UndefinedInitialDataOptions<TQueryFnData, TError, TData, TQueryKey> & {
  queryKey: DataTag<TQueryKey, TQueryFnData, TError>
}

export function queryOptions(options: unknown) {
  return options
}
