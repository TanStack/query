---
'@tanstack/query-core': minor
---

Accept an optional `signal` in `queryClient.query` and `queryClient.infiniteQuery`. A route loader can now stop waiting for a shared request without cancelling it for other loaders that pass a signal or for subscribed components.
