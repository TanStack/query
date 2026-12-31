---
'@tanstack/query-core': patch
---

Keep `submittedAt` at the time of the submission while `onMutate` runs. Before, it changed again when `onMutate` returned a value. Running a mutation is also faster, and mutations need less code.
