---
"@tanstack/react-query": patch
---

Make React query and mutation hooks follow changes to the `QueryClient` from context or an explicit argument. Queries read from the new cache immediately, and mutations start idle on the new client.
