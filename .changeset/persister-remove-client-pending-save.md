---
'@tanstack/query-sync-storage-persister': patch
'@tanstack/query-async-storage-persister': patch
---

Drop a save that has not written to the storage yet when `removeClient` is called, so the removed client is not written back to the storage.
