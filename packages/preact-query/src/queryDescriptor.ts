import type {
  DefaultedQueryObserverOptions,
  Query,
  QueryClient,
  QueryErrorBoundaryPolicy,
  QueryObserver,
  QueryObserverResult,
  QueryObserverResultReader,
} from '@tanstack/query-core'
import type { Context } from 'preact'
import type { QueryErrorResetBoundaryValue } from './QueryErrorResetBoundary'

/** The observer chosen by a Preact option factory. Enumerable so descriptor spreads preserve it. */
export const observerKey = Symbol('queryObserver')

type Options = DefaultedQueryObserverOptions<any, any, any, any, any>
type Result = QueryObserverResult<any, any>

/** The optional behavior supplied by the error-boundary feature. */
export type QueryBoundaryPolicy = QueryErrorBoundaryPolicy<
  Context<QueryErrorResetBoundaryValue | undefined>,
  QueryErrorResetBoundaryValue
> & { readonly defaultBoundary: QueryErrorResetBoundaryValue }

/** Render behavior selected by a single-query or parallel-query factory. */
export interface QueryRenderPolicy<TSuspense extends boolean = boolean> {
  /** Whether the observer uses Suspense defaults. */
  readonly suspense: TSuspense
  /** Controls automatic fetches when the reader switches queries. */
  canFetchOnQueryChange?: (query: Query<any, any, any, any>) => boolean
  /** Adjusts the observer options before reading its snapshot. */
  prepare?: (options: Options) => void
  /** An optional policy for throwing errors during render. */
  errorBoundary?: QueryBoundaryPolicy
  /** May start a render-time fetch and read its promise with Preact’s use(). */
  readQuery?: (
    options: Options,
    reader: QueryObserverResultReader<Result>,
    observer: QueryObserver<any, any, any, any, any>,
    client: QueryClient,
    boundary: QueryErrorResetBoundaryValue,
  ) => void
}

/** A prepared descriptor selects its observer and its render behavior. */
export interface QueryDescriptor<TObserver> {
  /** The constructor to use for this observer. */
  readonly [observerKey]: TObserver
  /** The behavior selected by the option factory. */
  readonly renderPolicy: QueryRenderPolicy
}
