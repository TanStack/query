---
'@tanstack/vue-query': patch
---

Make the Vue `QueryClient` assignable to the core `QueryClient` when `exactOptionalPropertyTypes` is enabled. `isMutating` still accepts reactive filters.
