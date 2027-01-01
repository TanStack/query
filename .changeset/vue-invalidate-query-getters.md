---
'@tanstack/vue-query': patch
---

Apply filters returned by a getter in `queryClient.invalidateQueries` so unrelated queries are no longer invalidated or refetched.
