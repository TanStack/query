---
'@tanstack/query-core': patch
---

Keep `submittedAt` at the time of the submission while `onMutate` runs. Before, it changed again when `onMutate` returned a value. Creating, running and observing mutations also needs less code and memory.
