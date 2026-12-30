import { QueryClient as QC } from '@tanstack/query-core'
import { ref } from 'vue'
import { MutationCache } from './mutationCache'
import { QueryCache } from './queryCache'
import { cloneDeepUnref } from './utils'
import type { DefaultError, MutationKey, QueryKey } from '@tanstack/query-core'
import type { Ref } from 'vue'
import type { UseQueryOptions } from './queryOptions'
import type {
  DefaultOptions,
  MaybeRefDeep,
  MutationOptions,
  QueryClientConfig,
} from './types'

/**
 * A query client with Vue caches, reactive defaults and a restoration flag.
 * Use Vue Query's named functions to unwrap reactive keys and filters.
 */
export class QueryClient extends QC {
  constructor(config: QueryClientConfig = {}) {
    const vueQueryConfig = {
      defaultOptions: config.defaultOptions,
      queryCache: config.queryCache || new QueryCache(),
      mutationCache: config.mutationCache || new MutationCache(),
    }
    super(vueQueryConfig)
  }

  /**
   * `true` while a `clientPersister` passed to `VueQueryPlugin` is restoring the cache. Queries don't fetch
   * while this is `true`. Defaults to `false` if no persister is configured.
   */
  isRestoring?: Ref<boolean> = ref(false)

  declare getDefaultOptions: () => DefaultOptions

  override setDefaultOptions(options: MaybeRefDeep<DefaultOptions>): void {
    super.setDefaultOptions(cloneDeepUnref(options))
  }

  override setQueryDefaults<
    TQueryFnData = unknown,
    TError = DefaultError,
    TData = TQueryFnData,
    TQueryData = TQueryFnData,
  >(
    queryKey: MaybeRefDeep<QueryKey>,
    options: MaybeRefDeep<
      Partial<
        Omit<
          UseQueryOptions<TQueryFnData, TError, TData, TQueryData>,
          'queryKey'
        >
      >
    >,
  ): void {
    super.setQueryDefaults(cloneDeepUnref(queryKey), cloneDeepUnref(options))
  }

  override getQueryDefaults(
    queryKey: MaybeRefDeep<QueryKey>,
  ): ReturnType<QC['getQueryDefaults']> &
    Pick<NonNullable<DefaultOptions<any>['queries']>, 'throwOnError'> {
    return super.getQueryDefaults(cloneDeepUnref(queryKey))
  }

  override setMutationDefaults<
    TData = unknown,
    TError = DefaultError,
    TVariables = void,
    TOnMutateResult = unknown,
  >(
    mutationKey: MaybeRefDeep<MutationKey>,
    options: MaybeRefDeep<
      MutationOptions<TData, TError, TVariables, TOnMutateResult>
    >,
  ): void {
    super.setMutationDefaults(
      cloneDeepUnref(mutationKey),
      cloneDeepUnref(options),
    )
  }

  override getMutationDefaults(
    mutationKey: MaybeRefDeep<MutationKey>,
  ): MutationOptions<any, any, any, any> {
    return super.getMutationDefaults(cloneDeepUnref(mutationKey))
  }
}
