---
'@tanstack/query-core': patch
---

`QueriesObserver` now uses a `combine` function passed to its constructor right away, not only after a `setQueries` call that passes it again. Listeners are no longer notified when the combined result stays the same.
