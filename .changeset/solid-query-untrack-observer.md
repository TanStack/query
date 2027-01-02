---
'@tanstack/solid-query': patch
---

Wrap the initial `client()`/`options()` reads in `untrack()` when creating the `MutationObserver` and query `Observer` inside `useMutation` and `useBaseQuery`, so Solid 2 does not report a `STRICT_READ_UNTRACKED` diagnostic for these intentional one-shot reads.
