---
id: query-cancellation
title: Query Cancellation
---

TanStack Query provides each query function with an [`AbortSignal` instance](https://developer.mozilla.org/en-US/docs/Web/API/AbortSignal). When a query becomes out-of-date or inactive, this `signal` will become aborted. This means that all queries are cancellable, and you can respond to the cancellation inside your query function if desired. The best part about this is that it allows you to continue to use normal async/await syntax while getting all the benefits of automatic cancellation.

The `AbortController` API is available in [most runtime environments](https://developer.mozilla.org/en-US/docs/Web/API/AbortController#browser_compatibility), but if your runtime environment does not support it, you will need to provide a polyfill. There are [several available](https://www.npmjs.com/search?q=abortcontroller%20polyfill).

## Default behavior

By default, queries that unmount or become unused before their promises are resolved are _not_ cancelled. This means that after the promise has resolved, the resulting data will be available in the cache. This is helpful if you've started receiving a query, but then unmount the component before it finishes. If you mount the component again and the query has not been garbage collected yet, data will be available.

However, if you consume the `AbortSignal`, the Promise will be cancelled (e.g. aborting the fetch) and therefore, also the Query must be cancelled. Cancelling the query will result in its state being _reverted_ to its previous state.

## Using `fetch`

[//]: # 'Example'

```tsx
const query = useQuery({
  queryKey: ['todos'],
  queryFn: async ({ signal }) => {
    const todosResponse = await fetch('/todos', {
      // Pass the signal to one fetch
      signal,
    })
    const todos = await todosResponse.json()

    const todoDetails = todos.map(async ({ details }) => {
      const response = await fetch(details, {
        // Or pass it to several
        signal,
      })
      return response.json()
    })

    return Promise.all(todoDetails)
  },
})
```

[//]: # 'Example'

## Using `axios` [v0.22.0+](https://github.com/axios/axios/releases/tag/v0.22.0)

[//]: # 'Example2'

```tsx
import axios from 'axios'

const query = useQuery({
  queryKey: ['todos'],
  queryFn: ({ signal }) =>
    axios.get('/todos', {
      // Pass the signal to `axios`
      signal,
    }),
})
```

[//]: # 'Example2'

### Using `axios` with version lower than v0.22.0

[//]: # 'Example3'

```tsx
import axios from 'axios'

const query = useQuery({
  queryKey: ['todos'],
  queryFn: ({ signal }) => {
    // Create a new CancelToken source for this request
    const CancelToken = axios.CancelToken
    const source = CancelToken.source()

    const promise = axios.get('/todos', {
      // Pass the source token to your request
      cancelToken: source.token,
    })

    // Cancel the request if TanStack Query signals to abort
    signal?.addEventListener('abort', () => {
      source.cancel('Query was cancelled by TanStack Query')
    })

    return promise
  },
})
```

[//]: # 'Example3'

## Using `XMLHttpRequest`

[//]: # 'Example4'

```tsx
const query = useQuery({
  queryKey: ['todos'],
  queryFn: ({ signal }) => {
    return new Promise((resolve, reject) => {
      var oReq = new XMLHttpRequest()
      oReq.addEventListener('load', () => {
        resolve(JSON.parse(oReq.responseText))
      })
      signal?.addEventListener('abort', () => {
        oReq.abort()
        reject()
      })
      oReq.open('GET', '/todos')
      oReq.send()
    })
  },
})
```

[//]: # 'Example4'

## Using `graphql-request`

An `AbortSignal` can be set in the client `request` method.

[//]: # 'Example5'

```tsx
const client = new GraphQLClient(endpoint)

const query = useQuery({
  queryKey: ['todos'],
  queryFn: ({ signal }) => {
    client.request({ document: query, signal })
  },
})
```

[//]: # 'Example5'

## Using `graphql-request` with version lower than v4.0.0

An `AbortSignal` can be set in the `GraphQLClient` constructor.

[//]: # 'Example6'

```tsx
const query = useQuery({
  queryKey: ['todos'],
  queryFn: ({ signal }) => {
    const client = new GraphQLClient(endpoint, {
      signal,
    })
    return client.request(query, variables)
  },
})
```

[//]: # 'Example6'

## Cancelling a route loader

When you navigate away from a page that is still loading, Query can stop requests that the next page no longer needs. Pass the [TanStack Router loader's signal](https://tanstack.com/router/latest/docs/framework/react/guide/data-loading#using-the-abort-signal) to `queryClient.query` or `queryClient.infiniteQuery`. Inside `queryFn`, pass **Query's own signal** to `fetch` so Query can keep a shared request running.

For example, a comparison page loads two products in parallel. Each product has its own query key.

```ts
const productOptions = (id: string) =>
  queryOptions({
    queryKey: ['product', id],
    queryFn: async ({ signal }) => {
      const response = await fetch(`/api/products/${id}`, { signal })
      if (!response.ok) throw new Error('Failed to load product')
      return response.json()
    },
  })

export const Route = createFileRoute('/compare/$left/$right')({
  loader: ({ context, params, abortController }) =>
    Promise.all(
      [params.left, params.right].map((id) =>
        context.queryClient.query({
          ...productOptions(id),
          signal: abortController.signal,
        }),
      ),
    ),
})
```

### When two loaders share a request

With [preloading on hover](https://tanstack.com/router/latest/docs/framework/react/guide/preloading) enabled, the same loader can run twice with different parameters and different signals. Suppose the cache is empty and all requests are still pending.

1. Hover over the link to `/compare/1/2`. Router preloads the page and Query starts requests for products 1 and 2.
2. Click the link to `/compare/1/3`. Query reuses the request for product 1 and starts a request for product 3.
3. Switch to `/compare/1/2`. Router reuses the preload and aborts the loader for `/compare/1/3`. Query cancels only the request for product 3. The requests for products 1 and 2 continue.

Both calls for product 1 can resolve, even the one from the cancelled loader. Aborting a loader tells Query that the loader no longer needs the result. It does not reject that call independently.

### What the promise returns

- If the loader's signal is already aborted when you call `queryClient.query` or `queryClient.infiniteQuery`, the promise rejects with `signal.reason` before Query reads the cache or starts a request.
- During a fetch, the request continues while another caller with a signal or a subscribed component still needs it.
- When the last such caller or component leaves, the [default cancellation behavior](#default-behavior) applies. If the query function reads its signal, Query cancels the fetch and restores the previous data. The promise resolves with that data or rejects with `CancelledError` if there was no data. If the query function ignores its signal, the request can still finish and populate the cache.

## Manual Cancellation

You might want to cancel a query manually. For example, if the request takes a long time to finish, you can allow the user to click a cancel button to stop the request. To do this, you just need to call `queryClient.cancelQueries({ queryKey })`, which will cancel the query and revert it back to its previous state. If you have consumed the `signal` passed to the query function, TanStack Query will additionally also cancel the Promise.

[//]: # 'Example7'

```tsx
const query = useQuery({
  queryKey: ['todos'],
  queryFn: async ({ signal }) => {
    const resp = await fetch('/todos', { signal })
    return resp.json()
  },
})

const queryClient = useQueryClient()

return (
  <button
    onClick={(e) => {
      e.preventDefault()
      queryClient.cancelQueries({ queryKey: ['todos'] })
    }}
  >
    Cancel
  </button>
)
```

[//]: # 'Example7'

## `Cancel Options`

Cancel options are used to control the behavior of query cancellation operations.

```tsx
// Cancel specific queries silently
await queryClient.cancelQueries({ queryKey: ['posts'] }, { silent: true })
```

A cancel options object supports the following properties:

- `silent?: boolean`
  - When set to `true`, suppresses propagation of `CancelledError` to observers (e.g., `onError` callbacks) and related notifications, and returns the retry promise instead of rejecting.
  - Defaults to `false`
- `revert?: boolean`
  - When set to `true`, restores the query’s state (data and status) from immediately before the in-flight fetch, sets `fetchStatus` back to `idle`, and only throws if there was no prior data. Cancellation keeps data written with `setQueryData` or hydrated from a newer snapshot during the fetch.
  - Defaults to `true`

## Limitations

[//]: # 'Limitations'

Cancellation does not work when working with `Suspense` hooks: `useSuspenseQuery`, `useSuspenseQueries` and `useSuspenseInfiniteQuery`.

[//]: # 'Limitations'
