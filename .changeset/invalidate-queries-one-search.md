---
'@tanstack/query-core': major
'@tanstack/vue-query': major
---

`invalidateQueries` searches the cache once and refetches only queries that it has invalidated. Before, it searched again with the same filters after the invalidation. This changes two cases:

- `invalidateQueries({ stale: false })` now refetches the queries. Before, it refetched nothing, because all of them were stale after the invalidation. Add `refetchType: 'none'` to only invalidate them.
- `invalidateQueries({ type: 'inactive', refetchType: 'all' })` no longer refetches active queries, because it does not invalidate them.

`invalidateQueries` also no longer calls the public `refetchQueries` method. If a test spies on `refetchQueries` or a subclass overrides it, use `invalidateQueries` for that.
