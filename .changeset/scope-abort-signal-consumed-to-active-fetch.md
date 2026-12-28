---
'@tanstack/query-core': patch
---

Scope abort-signal consumption tracking to each active fetch and reset it between fetches so a replaced fetch, an earlier infinite query fetch, or an earlier fetch before a paused refetch does not cancel an unrelated refetch on unmount.
