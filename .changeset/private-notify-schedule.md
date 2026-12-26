---
'@tanstack/query-core': major
---

Remove `notifyManager.schedule` from the public API. To schedule a callback through the notify manager, use `notifyManager.batchCalls(callback)()`.
