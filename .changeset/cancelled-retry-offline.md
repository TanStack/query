---
'@tanstack/query-core': patch
---

Reject a retry that was cancelled with `cancelRetry` instead of pausing it while offline or unfocused, so the fetch settles with its error when the last observer unmounts during a retry.
