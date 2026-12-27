---
'@tanstack/react-query': patch
'@tanstack/preact-query': patch
---

Throw `select` errors on initial render to the error boundary when `initialData` or `placeholderData` is provided and no fetch is in flight.
