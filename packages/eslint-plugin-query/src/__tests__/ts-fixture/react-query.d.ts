// Ambient stub so type-checked tests can resolve `@tanstack/react-query`
// without adding it as a devDependency of this plugin.
declare module '@tanstack/react-query' {
  export const skipToken: unique symbol
  export type SkipToken = typeof skipToken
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
  export function useQuery<TData>(options: {
    queryKey: ReadonlyArray<unknown>
    queryFn?: (() => TData | Promise<TData>) | SkipToken
  }): UseQueryResult<TData>
}
