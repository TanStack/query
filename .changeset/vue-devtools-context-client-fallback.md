---
'@tanstack/vue-query-devtools': patch
---

Fall back to the context `QueryClient` when a `client` prop passed at mount is removed, instead of keeping the removed client.
