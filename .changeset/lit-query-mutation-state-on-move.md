---
'@tanstack/lit-query': patch
---

Keep the state of a mutation when its host element is moved or reconnected with the same `QueryClient`. While the host is disconnected, `mutate`, `mutateAsync` and `reset` keep using the last `QueryClient` instead of failing or doing nothing.
