import type { Mutation } from './mutation'
import type { FetchOptions, Query } from './query'
import type {
  CacheKeyConfig,
  DefaultError,
  EqualityFn,
  FetchStatus,
  MutationKey,
  MutationStatus,
  QueryFunction,
  QueryKey,
  QueryOptions,
} from './types'

// TYPES

type DropLast<T extends ReadonlyArray<unknown>> = T extends readonly [
  ...infer R,
  unknown,
]
  ? readonly [...R]
  : never

type TuplePrefixes<T extends ReadonlyArray<unknown>> = T extends readonly []
  ? readonly []
  : TuplePrefixes<DropLast<T>> | T

/**
 * Filters used to select queries, for example in `queryClient.getQueriesData` or `queryClient.invalidateQueries`.
 * All provided filters must match; filters that are left unspecified are ignored.
 */
export interface QueryFilters<TQueryKey extends QueryKey = QueryKey> {
  /**
   * Filter to active queries, inactive queries or all queries
   * @defaultValue 'all'
   */
  type?: QueryTypeFilter
  /**
   * Match query key exactly
   */
  exact?: boolean
  /**
   * Include queries matching this predicate function
   */
  predicate?: (query: Query) => boolean
  /**
   * Include queries matching this query key
   */
  queryKey?: TQueryKey | TuplePrefixes<TQueryKey>
  /**
   * Include or exclude stale queries
   */
  stale?: boolean
  /**
   * Include queries matching their fetchStatus
   */
  fetchStatus?: FetchStatus
}

/**
 * Filters used to select mutations, for example in `mutationCache.findAll` or `queryClient.isMutating`.
 * All provided filters must match; filters that are left unspecified are ignored.
 */
export interface MutationFilters<
  TData = unknown,
  TError = DefaultError,
  TVariables = unknown,
  TOnMutateResult = unknown,
> {
  /**
   * Match mutation key exactly
   */
  exact?: boolean
  /**
   * Include mutations matching this predicate function
   */
  predicate?: (
    mutation: Mutation<TData, TError, TVariables, TOnMutateResult>,
  ) => boolean
  /**
   * Include mutations matching this mutation key
   */
  mutationKey?: TuplePrefixes<MutationKey>
  /**
   * Filter by mutation status
   */
  status?: MutationStatus
}

/**
 * Either a plain value of type `TOutput`, or a function that receives `TInput` and returns `TOutput`.
 * Used for example by `setQueryData`-style updaters, which accept either the new data directly or a
 * function that computes it from the previous data. See {@link functionalUpdate}.
 * @example
 * ```ts
 * queryClient.setQueryData(['posts'], newPosts)
 *
 * // Or, using an updater function that receives the current data:
 * queryClient.setQueryData(['posts'], (oldPosts) =>
 *   oldPosts ? [...oldPosts, newPost] : oldPosts,
 * )
 * ```
 */
export type Updater<TInput, TOutput> = TOutput | ((input: TInput) => TOutput)

/**
 * Which queries a filter matches: all of them, only active ones (with enabled observers), or only
 * inactive ones.
 */
export type QueryTypeFilter = 'all' | 'active' | 'inactive'

// UTILS

/**
 * A function that does nothing.
 */
export function noop(): void
export function noop(): undefined
export function noop() {}

/**
 * Resolves an {@link Updater}: calls it with `input` if it is a function, otherwise returns it as
 * is.
 * @param updater - The new value, or a function that receives `input` and returns the new value.
 * @param input - The current value, passed to `updater` if it is a function.
 * @returns The new value.
 */
export function functionalUpdate<TInput, TOutput>(
  updater: Updater<TInput, TOutput>,
  input: TInput,
): TOutput {
  return typeof updater === 'function'
    ? (updater as (_: TInput) => TOutput)(input)
    : updater
}

/**
 * Checks whether a value can be used as a timeout: a non-negative, finite number.
 * @param value - The value to check.
 * @returns `true` if `value` is a number that is `>= 0` and not `Infinity`.
 */
export function isValidTimeout(value: unknown): value is number {
  return typeof value === 'number' && value >= 0 && value !== Infinity
}

/**
 * Calculates how long until data updated at `updatedAt` becomes stale.
 * @param updatedAt - The timestamp, in milliseconds, at which the data was last updated.
 * @param staleTime - The time, in milliseconds, after which data is considered stale. Defaults to
 * `0`.
 * @returns The remaining time in milliseconds, or `0` if the data is already stale.
 */
export function timeUntilStale(updatedAt: number, staleTime?: number): number {
  return Math.max(updatedAt + (staleTime || 0) - Date.now(), 0)
}

/**
 * Resolves an option that can be given either as a value or as a function of the query, such as
 * `staleTime`.
 * @param value - The option value, or a function that receives `query` and returns the value.
 * @param query - The query passed to `value` if it is a function.
 * @returns The resolved value, or `undefined` if `value` is `undefined`.
 */
export function resolveQueryValue<
  TValue,
  TQueryFnData = unknown,
  TError = DefaultError,
  TData = TQueryFnData,
  TQueryKey extends QueryKey = QueryKey,
>(
  value:
    | undefined
    | TValue
    | ((query: Query<TQueryFnData, TError, TData, TQueryKey>) => TValue),
  query: Query<TQueryFnData, TError, TData, TQueryKey>,
): TValue | undefined {
  return typeof value === 'function'
    ? (
        value as (
          query: Query<TQueryFnData, TError, TData, TQueryKey>,
        ) => TValue
      )(query)
    : value
}

/**
 * Checks whether a query matches the given {@link QueryFilters}.
 * Every filter that is specified must match; filters that are left unspecified are ignored.
 * @param filters - The filters to check the query against.
 * @param query - The query to check.
 * @param keyConfig - The cache configuration for key comparison and hashing.
 * @returns `true` if the query matches every specified filter.
 * @example
 * ```ts
 * const queryCache = queryClient.getQueryCache()
 *
 * const matchingQueries = queryCache
 *   .getAll()
 *   .filter((query) => matchQuery({ queryKey: ['posts'] }, query))
 * ```
 */
export function matchQuery(
  filters: QueryFilters,
  query: Query<any, any, any, any>,
  keyConfig?: CacheKeyConfig<QueryKey>,
): boolean {
  const {
    type = 'all',
    exact,
    fetchStatus,
    predicate,
    queryKey,
    stale,
  } = filters

  if (fetchStatus && fetchStatus !== query.state.fetchStatus) {
    return false
  }

  if (queryKey) {
    if (exact) {
      if (query.queryHash !== hashKeyByOptions(queryKey, keyConfig)) {
        return false
      }
    } else if (
      !partialMatchKey(query.queryKey, queryKey, keyEqualityFn(keyConfig))
    ) {
      return false
    }
  }

  if (type !== 'all') {
    const isActive = query.isActive()
    if (type === 'active' && !isActive) {
      return false
    }
    if (type === 'inactive' && isActive) {
      return false
    }
  }

  if (typeof stale === 'boolean' && query.isStale() !== stale) {
    return false
  }

  if (predicate && !predicate(query)) {
    return false
  }

  return true
}

/**
 * Checks whether a mutation matches the given {@link MutationFilters}.
 * Every filter that is specified must match; filters that are left unspecified are ignored.
 * If a `mutationKey` filter is provided but the mutation has no `mutationKey` of its own, it does not match.
 * @param filters - The filters to check the mutation against.
 * @param mutation - The mutation to check.
 * @param keyConfig - The cache configuration for key comparison and hashing.
 * @returns `true` if the mutation matches every specified filter.
 * @example
 * ```ts
 * const mutationCache = queryClient.getMutationCache()
 *
 * const matchingMutations = mutationCache
 *   .getAll()
 *   .filter((mutation) => matchMutation({ mutationKey: ['addPost'] }, mutation))
 * ```
 */
export function matchMutation(
  filters: MutationFilters,
  mutation: Mutation<any, any>,
  keyConfig?: CacheKeyConfig<MutationKey>,
): boolean {
  const { exact, status, predicate, mutationKey } = filters

  if (status && mutation.state.status !== status) {
    return false
  }

  if (mutationKey) {
    if (!mutation.options.mutationKey) {
      return false
    }
    if (exact) {
      if (
        hashKeyByOptions(mutation.options.mutationKey, keyConfig) !==
        hashKeyByOptions(mutationKey, keyConfig)
      ) {
        return false
      }
    } else if (
      !partialMatchKey(
        mutation.options.mutationKey,
        mutationKey,
        keyEqualityFn(keyConfig),
      )
    ) {
      return false
    }
  }

  if (predicate && !predicate(mutation)) {
    return false
  }

  return true
}

/**
 * Hashes a cache key with the cache's `hashFn`, falling back to {@link hashKey}.
 * @param cacheKey - The query or mutation key to hash.
 * @param keyConfig - The cache configuration that may provide a custom `hashFn`.
 * @returns The hash, a string that identifies the key in the cache.
 */
export function hashKeyByOptions<
  TCacheKey extends ReadonlyArray<unknown> = ReadonlyArray<unknown>,
>(
  cacheKey: TCacheKey,
  keyConfig: CacheKeyConfig<TCacheKey> | undefined,
): string {
  const hashFn = keyConfig?.hashFn ?? hashKey
  return hashFn(cacheKey)
}

/**
 * Default query & mutation keys hash function.
 * Hashes the key's stable JSON representation. Object properties are
 * sorted, including enumerable class fields and objects returned by
 * `toJSON`. As in `JSON.stringify`, that method receives the property name,
 * array index as a string, or `''` for the key itself. Array
 * indexes such as `"9"` and `"10"` come first, in numeric order, as in any
 * JavaScript object. Keys with objects are written in one walk that builds the
 * string directly.
 * @param queryKey - A JSON-serializable query or mutation key. Its JSON
 * representation must be stable and unique to the data.
 * @returns The stable hash of the key, as a JSON string.
 * @throws {TypeError} For a key with a BigInt, as `JSON.stringify` does.
 * @throws {TypeError | RangeError} For a circular key: a `RangeError` when the
 * cycle goes through plain objects and arrays only.
 * @example
 * ```ts
 * // Object keys are sorted, so key order doesn't affect the hash:
 * hashKey(['todos', { page: 1, filter: 'done' }]) // === '["todos",{"filter":"done","page":1}]'
 * ```
 */
export function hashKey(queryKey: QueryKey | MutationKey): string {
  // Even an array of primitives can serialize to an object.
  if (Array.isArray(queryKey) && !('toJSON' in queryKey)) {
    for (const part of queryKey) {
      if (
        (typeof part === 'object' && part !== null) ||
        typeof part === 'function'
      ) {
        return stringifySorted(queryKey, '') as string
      }
    }
    return JSON.stringify(queryKey)
  }
  return stringifySorted(queryKey, '') as string
}

const boxedTag = /^\[object (?:Number|String|Boolean|BigInt)\]$/

/**
 * Applies JSON conversion once at this position. A hook's result can have
 * its own hook, which only runs if encountered at a child position.
 * @param value - The original value.
 * @param key - The property name or array index. Defaults to `''` at the root.
 * @returns The value to traverse, or `undefined` for omitted properties.
 */
function jsonValue(value: any, key?: string | number): any {
  if (
    value !== null &&
    (typeof value === 'object' ||
      typeof value === 'function' ||
      typeof value === 'bigint')
  ) {
    const hook = value.toJSON
    if (typeof hook === 'function') value = hook.call(value, String(key ?? ''))
  }
  // JSON treats boxed primitives as scalars, even when they have no
  // enumerable fields. An empty object filter must not match a number.
  if (
    value !== null &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    boxedTag.test(Object.prototype.toString.call(value))
  ) {
    value = value.valueOf()
  }
  if (typeof value === 'number' && !Number.isFinite(value)) return null
  if (typeof value === 'function' || typeof value === 'symbol') return undefined
  return value
}

/**
 * Writes the sorted JSON representation in one walk.
 * @param value - The value to write.
 * @param key - The property name or index of the value.
 * @returns The JSON string, or `undefined` for a value that JSON omits.
 * @throws {TypeError} For a BigInt, as `JSON.stringify` does.
 * @throws {RangeError} For a circular value, as the call stack overflows.
 */
function stringifySorted(value: any, key: string | number): string | undefined {
  value = jsonValue(value, key)
  if (typeof value === 'bigint') {
    throw new TypeError('Do not know how to serialize a BigInt')
  }
  if (typeof value !== 'object' || value === null) {
    return JSON.stringify(value)
  }
  if (Array.isArray(value)) {
    let json = '['
    const length = value.length
    for (let i = 0; i < length; i++) {
      json += (i ? ',' : '') + (stringifySorted(value[i], i) ?? 'null')
    }
    return json + ']'
  }
  let json = ''
  for (const name of sortedKeys(value)) {
    const property = stringifySorted(value[name], name)
    if (property !== undefined) {
      json += (json ? ',' : '') + JSON.stringify(name) + ':' + property
    }
  }
  return '{' + json + '}'
}

/**
 * Lists the own enumerable keys of an object sorted, in the order
 * `JSON.stringify` writes a sorted copy: array indexes such as `"9"` and `"10"`
 * first, in numeric order, as every object lists them, then the other keys.
 * @param object - The object whose keys to list.
 * @returns The keys in the order `JSON.stringify` writes them in a hash.
 */
function sortedKeys(object: object): Array<string> {
  const keys = Object.keys(object).sort()
  // Most keys have no array index, and the second sort is slow.
  return keys.some((name) => arrayIndex(name) < Infinity)
    ? keys.sort((a, b) => arrayIndex(a) - arrayIndex(b))
    : keys
}

const arrayIndexPattern = /^(?:0|[1-9]\d*)$/

/**
 * Reads a property name as an array index.
 * @param name - The property name.
 * @returns The index for `"0"` to `"4294967294"`, otherwise `Infinity`.
 */
function arrayIndex(name: string): number {
  return arrayIndexPattern.test(name) && +name < 4294967295 ? +name : Infinity
}

const defaultEqualityFn: EqualityFn = (a, b) => a === b

/**
 * Picks the equality function for partial key matching. The JSON-value default
 * agrees only with the default `hashFn`, so a custom `hashFn` without an
 * `equalityFn` compares values with strict equality.
 * @param keyConfig - The cache's key configuration.
 * @returns The equality function, or `undefined` for the default.
 */
export function keyEqualityFn(
  keyConfig: CacheKeyConfig<any> | undefined,
): EqualityFn | undefined {
  return (
    keyConfig?.equalityFn ?? (keyConfig?.hashFn ? defaultEqualityFn : undefined)
  )
}

/**
 * Checks if key `b` partially matches with key `a`.
 * @param a - The key to check, e.g. a query's own key.
 * @param b - The (partial) key to match against `a`.
 * @param equalityFn - Custom comparison of the original values. By default,
 * compares the JSON values used by `hashKey`, including nested `toJSON`
 * results. A custom comparison recurses into arrays and plain objects only.
 * @returns `true` if each element or own enumerable property in `b` matches
 * the same position in `a`. By default, `undefined` in an array matches
 * `null`. An explicit `undefined` filter property matches only a missing
 * property or one that serializes to `undefined`.
 */
export function partialMatchKey(
  a: QueryKey,
  b: QueryKey,
  equalityFn?: EqualityFn,
): boolean
export function partialMatchKey(
  a: unknown,
  b: unknown,
  equalityFn?: EqualityFn,
): boolean
export function partialMatchKey(
  a: unknown,
  b: unknown,
  equalityFn?: EqualityFn,
): boolean {
  return matchValue(a, b, equalityFn)
}

/**
 * Matches one position, visiting only the children requested by the filter.
 * @param a - The stored value.
 * @param b - The filter value.
 * @param equalityFn - An optional comparison of the original values.
 * @param key - The property name or array index. Omitted for standalone values.
 * @returns Whether the filter matches this position.
 */
function matchValue(
  a: any,
  b: any,
  equalityFn: EqualityFn | undefined,
  key?: string | number,
): boolean {
  if (equalityFn) {
    if (equalityFn(a, b)) return true
  } else {
    if (a === b) return true
    a = jsonValue(a, key)
    b = jsonValue(b, key)
    if (a === b) return true
    // Standalone values compare like array elements. Object properties
    // distinguish an omitted value from null, even for an empty name.
    if (typeof key !== 'string' && a == null && b == null) return true
  }

  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false

  if (Array.isArray(b)) {
    const length = b.length
    if (!Array.isArray(a) || length > a.length) return false
    for (let i = 0; i < length; i++) {
      if (!matchValue(a[i], b[i], equalityFn, i)) return false
    }
    return true
  }

  if (
    Array.isArray(a) ||
    (equalityFn && !(isPlainObject(a) && isPlainObject(b)))
  ) {
    return false
  }

  for (const name of Object.keys(b)) {
    const present = equalityFn
      ? Object.hasOwn(a, name)
      : Object.prototype.propertyIsEnumerable.call(a, name)
    if (!matchValue(present ? a[name] : undefined, b[name], equalityFn, name)) {
      return false
    }
  }
  return true
}

/**
 * This function returns `a` if `b` is deeply equal.
 * If not, it will replace any deeply equal children of `b` with those of `a`.
 * This can be used for structural sharing between JSON values for example.
 * An optional equality function can be used for custom value types.
 * @param a - The previous value, whose deeply equal parts are reused.
 * @param b - The new value.
 * @param equalityFn - Compares values for structural sharing. Defaults to strict equality.
 * @returns `a` if `b` is deeply equal to it, otherwise `b` with its deeply equal parts replaced by
 * those of `a`.
 */
export function replaceEqualDeep<T>(
  a: unknown,
  b: T,
  equalityFn?: EqualityFn,
): T
export function replaceEqualDeep(
  a: any,
  b: any,
  equalityFn: EqualityFn = defaultEqualityFn,
): any {
  return replaceEqualDeepInternal(a, b, equalityFn, 0)
}

/**
 * Reuses deeply equal values while limiting recursion to 500 levels.
 * @param a - The previous value.
 * @param b - The new value.
 * @param equalityFn - Compares values for structural sharing.
 * @param depth - The current recursion depth.
 * @returns The new value with deeply equal parts of the previous value reused.
 */
function replaceEqualDeepInternal(
  a: any,
  b: any,
  equalityFn: EqualityFn,
  depth: number,
): any {
  if (equalityFn(a, b)) {
    return a
  }

  if (depth > 500) return b

  const array = isPlainArray(a) && isPlainArray(b)

  if (!array && !(isPlainObject(a) && isPlainObject(b))) return b

  const aItems = array ? a : Object.keys(a)
  const aSize = aItems.length
  const bItems = array ? b : Object.keys(b)
  const bSize = bItems.length
  const copy: any = array ? new Array(bSize) : {}

  let equalItems = 0

  for (let i = 0; i < bSize; i++) {
    const key: any = array ? i : bItems[i]
    const aItem = a[key]
    const bItem = b[key]

    if (equalityFn(aItem, bItem)) {
      copy[key] = aItem
      if (array ? i < aSize : Object.hasOwn(a, key)) equalItems++
      continue
    }

    if (
      aItem === null ||
      bItem === null ||
      typeof aItem !== 'object' ||
      typeof bItem !== 'object'
    ) {
      copy[key] = bItem
      continue
    }

    const v = replaceEqualDeepInternal(aItem, bItem, equalityFn, depth + 1)
    copy[key] = v
    if (v === aItem) equalItems++
  }

  return aSize === bSize && equalItems === aSize ? a : copy
}

/**
 * Shallow compare objects.
 * @param a - The first object.
 * @param b - The second object, or `undefined`.
 * @returns `true` if both objects have the same keys, with strictly equal values for each key.
 */
export function shallowEqualObjects<T extends Record<string, any>>(
  a: T,
  b: T | undefined,
): boolean {
  if (!b) {
    return false
  }
  const keysA = Object.keys(a)
  const keysB = Object.keys(b)
  const length = keysA.length
  if (length !== keysB.length) {
    return false
  }

  // For a plain object, `for...in` visits only its own keys and is faster.
  if (Object.getPrototypeOf(a) === Object.prototype) {
    for (const key in a) {
      if (a[key] !== b[key]) {
        return false
      }
    }
  } else {
    for (let i = 0; i < length; i++) {
      const key = keysA[i]!
      if (a[key] !== b[key]) {
        return false
      }
    }
  }

  // Equal key lists in the same order are the same key set.
  for (let i = 0; i < length; i++) {
    if (keysA[i] !== keysB[i]) {
      for (let j = i; j < length; j++) {
        if (!Object.hasOwn(b, keysA[j]!)) {
          return false
        }
      }
      return true
    }
  }

  return true
}

/**
 * Checks whether a value is an array with no holes and no extra properties.
 * @param value - The value to check.
 * @returns `true` if `value` is an array whose number of own keys equals its `length`.
 */
export function isPlainArray(value: unknown): value is Array<unknown> {
  return Array.isArray(value) && value.length === Object.keys(value).length
}

/**
 * Checks whether a value has the `[object Object]` tag and a prototype of
 * `null`, `Object.prototype`, or an object without a `constructor`.
 * @param value - The value to check.
 * @returns `true` if the value is a plain object.
 */
export function isPlainObject(
  value: any,
): value is Record<PropertyKey, unknown> {
  if (Object.prototype.toString.call(value) !== '[object Object]') {
    return false
  }

  const prototype = Object.getPrototypeOf(value)
  // Routers and query-string parsers return objects whose prototype is a
  // null-prototype object. Such a prototype has no `constructor`.
  return (
    prototype === null ||
    prototype === Object.prototype ||
    prototype.constructor === undefined
  )
}

/**
 * Applies a query's `structuralSharing` option when writing new data.
 * @param prevData - The previously cached data.
 * @param data - The new data.
 * @param options - The query options, whose `structuralSharing` decides how the data is merged.
 * @returns The result of a custom `structuralSharing` function, `data` with its unchanged parts
 * replaced by those of `prevData` by default, or `data` as is if `structuralSharing` is `false`.
 * @throws {Error} The error from the default structural sharing, e.g. when the data is not JSON serializable.
 * Outside production, it is also logged to the console.
 */
export function replaceData<
  TData,
  TOptions extends QueryOptions<any, any, any, any>,
>(prevData: TData | undefined, data: TData, options: TOptions): TData {
  if (typeof options.structuralSharing === 'function') {
    return options.structuralSharing(prevData, data) as TData
  } else if (options.structuralSharing !== false) {
    if (process.env.NODE_ENV !== 'production') {
      try {
        return replaceEqualDeep(prevData, data)
      } catch (error) {
        console.error(
          `Structural sharing requires data to be JSON serializable. To fix this, turn off structuralSharing or return JSON-serializable data from your queryFn. [${options.queryHash}]: ${error}`,
        )

        // Prevent the replaceEqualDeep from being called again down below.
        throw error
      }
    }
    // Structurally share data between prev and new data if needed
    return replaceEqualDeep(prevData, data)
  }
  return data
}

/**
 * Intended to be passed as a query's `placeholderData` option, for example
 * `placeholderData: keepPreviousData`. Instead of resetting the query's data to `undefined` while a new
 * query key is fetching, it keeps displaying the previously fetched data until the new data arrives.
 * @param previousData - The data of the previous query key, passed by the observer.
 * @returns The previous data, unchanged.
 * @example
 * ```ts
 * new QueryObserver(queryClient, {
 *   queryKey: ['posts', page],
 *   queryFn: () => fetchPosts(page),
 *   placeholderData: keepPreviousData,
 * })
 * ```
 */
export function keepPreviousData<T>(
  previousData: T | undefined,
): T | undefined {
  return previousData
}

/**
 * Adds an item to one end of a new array. If the result exceeds `max`, removes
 * excess items from the opposite end.
 * @param items - The current items.
 * @param item - The value to add.
 * @param max - The maximum number of items to keep. Omit it or use `0` for no limit.
 * @param prepend - Pass `true` to add at the start. The default is to add at the end.
 * @returns A new array with `item` added.
 */
export function addToArray<T>(
  items: Array<T>,
  item: T,
  max?: number,
  prepend?: boolean,
): Array<T> {
  const newItems = prepend ? [item, ...items] : [...items, item]
  if (max && newItems.length > max) {
    return prepend ? newItems.slice(0, max) : newItems.slice(-max)
  }
  return newItems
}

/**
 * Sentinel value that can be passed as a query's `queryFn` to conditionally disable the query (equivalent
 * to `enabled: false`) while preserving full type inference for the query's data. Unlike `enabled: false`,
 * a query disabled via `skipToken` cannot be triggered with `refetch`.
 * @example
 * ```ts
 * new QueryObserver(queryClient, {
 *   queryKey: ['post', postId],
 *   queryFn: postId != null ? () => fetchPost(postId) : skipToken,
 * })
 * ```
 */
export const skipToken = Symbol()
/**
 * The type of the {@link skipToken} sentinel value.
 */
export type SkipToken = typeof skipToken

/**
 * Pass this as `queryFn` to use the query function configured on the client.
 * The defaults for the query key take precedence over the client's global query defaults.
 * If no query function is configured, a fetch fails with a `Missing queryFn` error.
 */
export const defaultQueryFn = Symbol()

/** The type of the {@link defaultQueryFn} sentinel value. */
export type DefaultQueryFn = typeof defaultQueryFn

/**
 * Returns the function to call for a fetch. If there is no `queryFn` but the fetch was started from
 * an `initialPromise`, that promise is returned instead. If there is no usable `queryFn`, the returned
 * function rejects with a `Missing queryFn` error.
 * @param options - The query options with the `queryFn`, and the `queryHash` used in error messages.
 * @param fetchOptions - The fetch options, which may carry an `initialPromise`.
 * @returns The function to call for the fetch.
 */
export function ensureQueryFn<
  TQueryFnData = unknown,
  TQueryKey extends QueryKey = QueryKey,
>(
  options: {
    queryFn?:
      | QueryFunction<TQueryFnData, TQueryKey>
      | SkipToken
      | DefaultQueryFn
    queryHash?: string
  },
  fetchOptions?: FetchOptions<TQueryFnData>,
): QueryFunction<TQueryFnData, TQueryKey> {
  if (process.env.NODE_ENV !== 'production') {
    if (options.queryFn === skipToken) {
      console.error(
        `Attempted to invoke queryFn when set to skipToken. This is likely a configuration error. Query hash: '${options.queryHash}'`,
      )
    }
  }

  // if we attempt to retry a fetch that was triggered from an initialPromise
  // when we don't have a queryFn yet, we can't retry, so we just return the already rejected initialPromise
  // if an observer has already mounted, we will be able to retry with that queryFn
  if (!options.queryFn && fetchOptions?.initialPromise) {
    return () => fetchOptions.initialPromise!
  }

  if (
    !options.queryFn ||
    options.queryFn === skipToken ||
    options.queryFn === defaultQueryFn
  ) {
    return () =>
      Promise.reject(new Error(`Missing queryFn: '${options.queryHash}'`))
  }

  return options.queryFn
}

export const fetchSignal = Symbol()

/** Internal view of a context that can expose its signal without consuming it. */
export type FetchSignalContext = {
  /** The public signal, whose getter can mark it consumed. */
  readonly signal: AbortSignal
  /** The original fetch signal, absent on application-created contexts. */
  readonly [fetchSignal]?: AbortSignal
}

/**
 * Adds a lazy `signal` getter to an object, such as a query function context. The first time
 * `signal` is read, `onCancelled` is registered for the signal's `abort` event (or called right
 * away if it is already aborted), so cancellation is only tracked when the signal is actually used.
 * @param object - The object to add the `signal` property to.
 * @param getSignal - Returns the `AbortSignal`. Called once, when `signal` is first read.
 * @param onCancelled - Called when the signal is aborted, if `signal` was read.
 * @param internalSignal - The fetch signal to forward without consuming the getter.
 * @returns The same object, with the `signal` property added.
 */
export function addConsumeAwareSignal<T extends object>(
  object: T,
  getSignal: () => AbortSignal,
  onCancelled: () => void,
  internalSignal?: AbortSignal,
): T & { signal: AbortSignal } {
  let consumed = false
  let signal: AbortSignal | undefined

  Object.defineProperties(object, {
    [fetchSignal]: { value: internalSignal },
    signal: {
      enumerable: true,
      get: () => {
        signal ??= getSignal()
        if (consumed) {
          return signal
        }

        consumed = true
        if (signal.aborted) {
          onCancelled()
        } else {
          signal.addEventListener('abort', onCancelled, { once: true })
        }

        return signal
      },
    },
  })

  return object as T & { signal: AbortSignal }
}
