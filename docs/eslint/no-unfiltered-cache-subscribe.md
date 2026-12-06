---
id: no-unfiltered-cache-subscribe
title: Disallow unfiltered QueryCache and MutationCache subscribe callbacks
---

`QueryCache.subscribe()` and `MutationCache.subscribe()` fire for **every** event on the cache, including noisy observer lifecycle events (`observerAdded`, `observerRemoved`, `observerOptionsUpdated`, and `observerResultsUpdated` on `QueryCache`).

Subscribing without filtering on `event.type`, or passing `notifyManager.batchCalls(...)` directly to `.subscribe()`, causes the subscriber (or notification batch) to run whenever any component mounts, unmounts, or updates observer options, which can lead to excessive work and unnecessary re-renders.

## Rule Details

This rule flags `QueryCache.subscribe()` and `MutationCache.subscribe()` calls (including via local cache variables or `new QueryCache()` / `new MutationCache()`) when:

- The callback takes no parameters or does not use its `event` parameter.
- The callback only reads `event.query` or `event.mutation` without discriminating on `event.type` (or narrowing with `'action' in event` / `'observer' in event`).
- The callback checks `event.type` with a positive `if` / `else if` condition or `switch (event.type)` that falls through into an unguarded catch-all `else` or `default` branch performing side effects on unhandled observer lifecycle events.
- `notifyManager.batchCalls(...)` is passed directly to `.subscribe(...)`, which schedules a notification batch on every cache event before any filter can run.
- `<cache>.subscribe` (or `<cache>.subscribe.bind(...)`) is passed directly as the subscribe argument to `useSyncExternalStore`, or a `useSyncExternalStore` subscribe callback forwards its `onStoreChange` parameter directly to `<cache>.subscribe(onStoreChange)`.
- A local function reference (including one wrapped in `useCallback`) passed to `.subscribe(...)` does not filter on the cache event.

Examples of **incorrect** code for this rule:

```tsx
/* eslint "@tanstack/query/no-unfiltered-cache-subscribe": "warn" */

queryClient.getQueryCache().subscribe(() => {
  syncState()
})
```

```tsx
/* eslint "@tanstack/query/no-unfiltered-cache-subscribe": "warn" */

queryClient.getQueryCache().subscribe((event) => {
  if (event.query.queryKey[0] === 'todos') {
    syncTodos(event.query.state.data)
  }
})
```

```tsx
/* eslint "@tanstack/query/no-unfiltered-cache-subscribe": "warn" */

queryClient.getQueryCache().subscribe((event) => {
  if (event.type === 'removed') {
    teardown(event.query)
  } else {
    // Runs for observerAdded, observerRemoved, observerOptionsUpdated, etc.
    reconcile(event.query)
  }
})
```

```tsx
/* eslint "@tanstack/query/no-unfiltered-cache-subscribe": "warn" */

const queryCache = queryClient.getQueryCache()
useSyncExternalStore(queryCache.subscribe.bind(queryCache), getSnapshot)

useSyncExternalStore(
  (onStoreChange) => queryClient.getQueryCache().subscribe(onStoreChange),
  getSnapshot,
)
```

```tsx
/* eslint "@tanstack/query/no-unfiltered-cache-subscribe": "warn" */

const mutationCache = queryClient.getMutationCache()
mutationCache.subscribe(notifyManager.batchCalls(onStoreChange))
```

```tsx
/* eslint "@tanstack/query/no-unfiltered-cache-subscribe": "warn" */

const checkRefreshState = () => {
  setNeedsRefresh(true)
}

queryClient.getQueryCache().subscribe(checkRefreshState)
```

Examples of **correct** code for this rule:

```tsx
queryClient.getQueryCache().subscribe((event) => {
  if (event.type === 'updated' && event.query.queryKey[0] === 'todos') {
    syncTodos(event.query.state.data)
  }
})
```

```tsx
queryClient.getQueryCache().subscribe(({ type, query }) => {
  switch (type) {
    case 'added':
    case 'updated':
      trackQuery(query)
      break
  }
})
```

```tsx
queryClient.getQueryCache().subscribe(({ type, query }) => {
  switch (type) {
    case 'observerAdded':
    case 'observerRemoved':
    case 'observerOptionsUpdated':
    case 'observerResultsUpdated':
      return
    default:
      persistQuery(query)
  }
})
```

```tsx
const batchedOnStoreChange = notifyManager.batchCalls(onStoreChange)

queryClient.getMutationCache().subscribe((event) => {
  if (
    event.type === 'added' ||
    event.type === 'updated' ||
    event.type === 'removed'
  ) {
    batchedOnStoreChange()
  }
})
```

```tsx
queryClient.getQueryCache().subscribe((event) => {
  handleCacheEvent(event)
})
```

## When Not To Use It

If you intentionally want a subscriber to react to every cache event (including observer lifecycle events) without checking `event.type`, you can disable this rule for that call site.

## Attributes

- [x] ✅ Recommended
- [ ] 🔧 Fixable
