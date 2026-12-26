---
'@tanstack/query-core': major
'@tanstack/query-devtools': patch
---

A query or mutation now uses the `gcTime` from the options that were applied to it last. Before, it kept the longest `gcTime` it had seen, so a long value could not be shortened and `Infinity` stayed forever. Options without a `gcTime` now set it back to the default of five minutes, so use the same `gcTime` wherever a query is used, for example with shared `queryOptions`. The devtools no longer pass `gcTime: -1` when they trigger the loading state.
