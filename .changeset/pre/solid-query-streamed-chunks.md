---
'@tanstack/solid-query': patch
---

fix(solid-query): show each chunk of a `streamedQuery`, and any `setQueryData` write, while a fetch is in flight instead of holding until the fetch ends
