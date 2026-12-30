---
'@tanstack/query-core': patch
---

Count all failed attempts of a `streamedQuery` with `refetchMode: 'reset'`. `failureCount` started again from 1 after the last attempt when a chunk had arrived before the failure.
