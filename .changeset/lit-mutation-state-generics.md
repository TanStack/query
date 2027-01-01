---
'@tanstack/lit-query': patch
---

fix(types): propagate generic type parameters to the `useMutationState` select callback, and default the `error` type to `Error | null` instead of `unknown`
