---
'@tanstack/query-core': patch
---

Check `fetchStatus` and `status` filters before the key in `matchQuery` and `matchMutation`. Most queries are idle and most cached mutations are finished, so keyed `isFetching` and `isMutating` calls, and the hooks that use them, skip the key comparison for them. The result of each filter is the same.
