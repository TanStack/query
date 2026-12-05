---
'@tanstack/query-core': patch
---

Wrap `queueMicrotask` in `defaultScheduler` so calling it as a method does not throw `TypeError: Illegal invocation` and spies on `globalThis.queueMicrotask` intercept calls.
