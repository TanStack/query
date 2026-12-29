---
'@tanstack/query-core': major
---

Notifications go through one queue, and all notifications of a tick are delivered together. `notifyManager.batch` only calls its callback, because it is no longer needed to group updates. A function passed to `notifyManager.setScheduler` is now called once per notification instead of once per batch. Notifications that are scheduled while a flush runs are delivered in the same flush. Before, they waited for the next call of the scheduler. A function passed to `notifyManager.setBatchNotifyFunction` now wraps every flush, also for a single notification outside of a batch, and is called once per flush instead of once per batch. With a synchronous scheduler, `batch` no longer delays notifications. If a flush never runs or a callback throws, the notifications that are left are no longer lost, and the next flush delivers them.
