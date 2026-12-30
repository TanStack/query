---
'@tanstack/query-core': patch
---

Fix queries whose cache listeners, cache callbacks or abort listeners throw or fetch while a fetch starts, ends or is cancelled. A cancelled fetch no longer writes its result when a listener throws. Only one fetch goes on when a listener starts another one, so older data can't overwrite newer data. The state shows the new fetch when `onSuccess` of the `QueryCache` fetches again and then throws.
