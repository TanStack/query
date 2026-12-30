---
'@tanstack/query-core': major
---

On a server, notifications are not delivered together. Each one is delivered on its own, so that it runs in the async context (`AsyncLocalStorage`) of the request that caused it, also when several requests get their data at the same time. A function passed to `notifyManager.setBatchNotifyFunction` is not used there.
