---
'@tanstack/query-core': patch
---

Start, retry and continue fetches and mutations through one function, which makes the bundle smaller. If the last observer leaves during a retry delay, and the app is offline or in the background when that delay is over, the query fetches once more as soon as it can. Before, it failed with the error of the last attempt. This does not apply to query functions that use `signal`, because their fetch is cancelled when the last observer leaves.
