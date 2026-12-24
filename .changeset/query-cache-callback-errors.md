---
'@tanstack/query-core': patch
---

fix(query-core): keep query state and the original fetch error intact when a `QueryCache` callback throws. Callback errors are now reported as unhandled rejections instead of rejecting the fetch or skipping `onSettled`.
