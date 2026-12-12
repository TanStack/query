---
'@tanstack/svelte-query': patch
---

Unsubscribe `createQuery` and `createInfiniteQuery` observers when their `$effect.root` is disposed.
