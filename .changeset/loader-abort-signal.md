---
'@tanstack/query-core': minor
---

Accept an optional `signal` in `queryClient.query` and `queryClient.infiniteQuery`. A route loader can now cancel an unused request when you navigate away. Other loaders with a signal and subscribed components keep a shared request running.
