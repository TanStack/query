---
id: createPersister
title: experimental_createQueryPersister
---

## Installation

This utility comes as a separate package and is available under the `'@tanstack/query-persist-client-core'` import.

```sh
npm install @tanstack/query-persist-client-core
```

or

```sh
pnpm add @tanstack/query-persist-client-core
```

or

```sh
yarn add @tanstack/query-persist-client-core
```

or

```sh
bun add @tanstack/query-persist-client-core
```

> Note: This util is also included in the `@tanstack/react-query-persist-client` package, so you do not need to install it separately if you are using that package.

## Usage

- Import the `experimental_createQueryPersister` function
- Create a new `experimental_createQueryPersister`
  - you can pass any `storage` to it that adheres to the `AsyncStorage` interface - the example below uses the async-storage from React Native.
- Pass that `persister` as an option to your Query. This can be done either by passing it to the `defaultOptions` of the `QueryClient` or to any `useQuery` hook instance.
  - If you pass this `persister` as `defaultOptions`, all queries will be persisted to the provided `storage`. You can additionally narrow this down by passing `filters`. In contrast to the `persistClient` plugin, this will not persist the whole query client as a single item, but each query separately. As a key, the query hash is used.
  - If you provide this `persister` to a single `useQuery` hook, only this Query will be persisted.
- The persister saves the fetched data even if you call `queryClient.setQueryData()` before the save runs. To save your manual update instead, call `persister.persistQueryByKey(queryKey, queryClient)`. See [#6310](https://github.com/TanStack/query/issues/6310).

This way, you do not need to store whole `QueryClient`, but choose what is worth to be persisted in your application. Each query is lazily restored (when the Query is first used) and persisted (after each run of the `queryFn`), so it does not need to be throttled. `staleTime` is also respected after restoring the Query, so if data is considered `stale`, it will be refetched immediately after restoring. If data is `fresh`, the `queryFn` will not run.

Garbage collecting a Query from memory **does not** affect the persisted data. That means Queries can be kept in memory for a shorter period of time to be more **memory efficient**. If they are used the next time, they will just be restored from the persistent storage again.

```tsx
import AsyncStorage from '@react-native-async-storage/async-storage'
import { experimental_createQueryPersister } from '@tanstack/query-persist-client-core'
import { QueryClient } from '@tanstack/react-query'

const persister = experimental_createQueryPersister({
  storage: AsyncStorage,
  maxAge: 12 * 60 * 60 * 1000, // 12 hours
})

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      gcTime: 30 * 1000, // 30 seconds
      persister: persister.persisterFn,
    },
  },
})
```

### Adapted defaults

The `createPersister` plugin technically wraps the `queryFn`, so it doesn't restore if the `queryFn` doesn't run. In that way, it acts as a caching layer between the Query and the network. Thus, the `networkMode` defaults to `'offlineFirst'` when a persister is used, so that restoring from the persistent storage can also happen even if there is no network connection.

## Additional utilities

Invoking `experimental_createQueryPersister` returns additional utilities in addition to `persisterFn` for easier implementation of userland functionalities.

### `persistQueryByKey(queryKey: QueryKey, queryClient: QueryClient): Promise<void>`

This function will persist `Query` to storage and key defined when creating persister.  
This utility might be used along `setQueryData` to persist optimistic update to storage without waiting for invalidation.

```tsx
const persister = experimental_createQueryPersister({
  storage: AsyncStorage,
  maxAge: 12 * 60 * 60 * 1000, // 12 hours
})

const queryClient = useQueryClient()

useMutation({
  mutationFn: updateTodo,
  onMutate: async (newTodo) => {
    ...
    // Optimistically update to the new value
    queryClient.setQueryData(['todos'], (old) => [...old, newTodo])
    // And persist it to storage
    persister.persistQueryByKey(['todos'], queryClient)
    ...
  },
})
```

### `retrieveQuery<T>(queryHash: string): Promise<T | undefined>`

This function reads the stored query by `queryHash`. If the entry has expired, has a different `buster`, or cannot be read, the persister tries to remove it. It returns `undefined` even if removal fails, so the query can fetch fresh data.

Persisted entries must have a string `queryHash`, an array `queryKey`, and a `state` object with a finite numeric `dataUpdatedAt`. The persister tries to remove malformed entries during retrieval, garbage collection, restoration, and filtered removal. `null` remains valid query data.

### `persisterGc(): Promise<void>`

This function can be used to sporadically clean up storage from `expired`, `busted` or `malformed` entries.

For this function to work, your storage must expose `entries` method that would return a `key-value tuple array`.  
For example `Object.entries(localStorage)` for `localStorage` or `entries` from `idb-keyval`.

### `restoreQueries(queryClient: QueryClient, filters): Promise<void>`

This function restores queries from storage. For example, an app that starts offline can show data from the previous session without an intermediate `loading` state.

If the persister cannot remove an expired or unreadable entry, or one with a different `buster`, it continues with the remaining entries.

If a query is already in the cache, `restoreQueries` replaces its data only when the stored entry has a later `dataUpdatedAt` timestamp. If the timestamps match, it keeps the cached data.

The filter object supports the following properties:

- `queryKey?: QueryKey`
  - Set this property to define a query key to match on.
- `exact?: boolean`
  - If you don't want to search queries inclusively by query key, you can pass the `exact: true` option to return only the query with the exact query key you have passed.

For this function to work, your storage must expose `entries` method that would return a `key-value tuple array`.  
For example `Object.entries(localStorage)` for `localStorage` or `entries` from `idb-keyval`.

### `removeQueries(filters): Promise<void>`

`queryClient.removeQueries()` removes queries from memory and leaves the stored data in place. If you remove a query or update its data just after a restore, the persister skips the scheduled timestamp update and refetch.

`persister.removeQueries()` removes matching records from storage. It also cancels matching saves that this persister has scheduled but has not started. It cannot stop a write that is already in progress, but that write is not retried if it fails.

The filter object supports the following properties:

- `queryKey?: QueryKey`
  - Set this property to define a query key to match on.
- `exact?: boolean`
  - If you don't want to search queries inclusively by query key, you can pass the `exact: true` option to return only the query with the exact query key you have passed.

For this function to work, your storage must expose `entries` method that would return a `key-value tuple array`.  
For example `Object.entries(localStorage)` for `localStorage` or `entries` from `idb-keyval`.

## Handling failed saves

Saving a query can fail, for example when the storage is full. By default, the persister does not try again. Pass a `retry` function to report the error, free up space, or change what is saved:

```tsx
const persister = experimental_createQueryPersister({
  storage: {
    getItem: (key) => localStorage.getItem(key),
    setItem: (key, value) => localStorage.setItem(key, value),
    removeItem: (key) => localStorage.removeItem(key),
    entries: () => Object.entries(localStorage), // required by `persisterGc`
  },
  retry: async ({ persistedQuery, error, errorCount }) => {
    reportError(error)
    if (errorCount > 1) return undefined // give up

    await persister.persisterGc() // free up space
    return persistedQuery // try saving again
  },
})
```

`retry` is called for errors from both `serialize` and `storage.setItem`. Return a query to try again, or `undefined` to give up. Always give up at some point, as the persister does not limit the number of retries.

A retry is skipped if a newer save of the same query has started, or if `persister.removeQueries()` has removed the query in the meantime.

## API

### `experimental_createQueryPersister`

```tsx
experimental_createQueryPersister(options: StoragePersisterOptions)
```

#### `Options`

```tsx
export interface StoragePersisterOptions {
  /** The storage client used for setting and retrieving items from cache.
   * For SSR pass in `undefined`.
   */
  storage: AsyncStorage | Storage | undefined | null
  /**
   * How to serialize the data to storage.
   * @default `JSON.stringify`
   */
  serialize?: (persistedQuery: PersistedQuery) => string
  /**
   * How to deserialize the data from storage.
   * @default `JSON.parse`
   */
  deserialize?: (cachedString: string) => PersistedQuery
  /**
   * A unique string that can be used to forcefully invalidate existing caches,
   * if they do not share the same buster string
   */
  buster?: string
  /**
   * The max-allowed age of the cache in milliseconds.
   * If a persisted cache is found that is older than this
   * time, it will be discarded
   * @default 24 hours
   */
  maxAge?: number
  /**
   * Prefix to be used for storage key.
   * Storage key is a combination of prefix and query hash in a form of `prefix-queryHash`.
   */
  prefix?: string
  /**
   * If set to `true`, the query will refetch on successful query restoration if the data is stale.
   * If set to `false`, the query will not refetch on successful query restoration.
   * If set to `'always'`, the query will refetch even if the restored data is fresh.
   * Defaults to `true`.
   */
  refetchOnRestore?: boolean | 'always'
  /**
   * Filters to narrow down which Queries should be persisted.
   */
  filters?: QueryFilters
  /**
   * Called when serializing a query or writing it to storage fails.
   * Return a query to try saving again, or `undefined` to give up.
   */
  retry?: PersistQueryRetryer
}

type PersistQueryRetryer = (props: {
  persistedQuery: PersistedQuery
  error: Error
  errorCount: number
}) => MaybePromise<PersistedQuery | undefined>

interface AsyncStorage<TStorageValue = string> {
  getItem: (key: string) => MaybePromise<TStorageValue | undefined | null>
  setItem: (key: string, value: TStorageValue) => MaybePromise<unknown>
  removeItem: (key: string) => MaybePromise<void>
  entries?: () => MaybePromise<Array<[key: string, value: TStorageValue]>>
}
```

The default options are:

```tsx
{
  prefix = 'tanstack-query',
  maxAge = 24 * 60 * 60 * 1000,
  serialize = JSON.stringify,
  deserialize = JSON.parse,
  refetchOnRestore = true,
}
```
