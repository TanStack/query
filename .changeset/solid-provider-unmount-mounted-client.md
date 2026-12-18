---
'@tanstack/solid-query': patch
---

Unmount the `QueryClient` that `QueryClientProvider` mounted when the provider is removed, instead of reading the `client` prop again. Removing the provider no longer throws when the `client` expression can no longer be evaluated, and no longer leaves the previous client subscribed to focus/online events when the `client` prop changes in the same batch.
