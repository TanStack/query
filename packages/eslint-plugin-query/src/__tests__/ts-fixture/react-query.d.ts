// Ambient stub so type-checked tests can resolve `@tanstack/react-query`
// without adding it as a devDependency of this plugin.
declare module '@tanstack/react-query' {
  export const skipToken: unique symbol
  export type SkipToken = typeof skipToken
  export interface QueryFunctionContext<
    TQueryKey extends ReadonlyArray<unknown> = ReadonlyArray<unknown>,
  > {
    queryKey: TQueryKey
    signal: AbortSignal
  }
  export type QueryFunction<
    TData = unknown,
    TQueryKey extends ReadonlyArray<unknown> = ReadonlyArray<unknown>,
  > = (context: QueryFunctionContext<TQueryKey>) => TData | Promise<TData>
  export type UseQueryResult<TData = unknown> = {
    data: TData | undefined
    isLoading: boolean
    isError: boolean
  }
  // Declared as an interface so its type resolves via `getSymbol()` rather
  // than `aliasSymbol`, exercising the non-alias detection path.
  export interface QueryObserverResult<TData = unknown> {
    data: TData | undefined
    isLoading: boolean
    isError: boolean
  }
  export function useQuery<
    TData = unknown,
    TQueryKey extends ReadonlyArray<unknown> = ReadonlyArray<unknown>,
  >(options: {
    queryKey: TQueryKey
    queryFn?: QueryFunction<TData, TQueryKey> | SkipToken
  }): UseQueryResult<TData>
}
