---
'@tanstack/query-core': major
---

`queryClient.defaultQueryOptions()` no longer fills in `refetchOnReconnect`, and `DefaultedQueryObserverOptions` and `DefaultedInfiniteQueryObserverOptions` no longer list it as required. The default is the same as before: a query refetches on reconnect unless its `networkMode` is `'always'`. If you read the option from defaulted options, use `options.refetchOnReconnect ?? options.networkMode !== 'always'`.
