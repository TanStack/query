---
'@tanstack/query-core': patch
---

Preserve a `Mutation`'s registered `scope` across `setOptions` updates so changing or removing `scope` on an active `MutationObserver` does not deadlock queued followers or leak entries in `MutationCache`.
