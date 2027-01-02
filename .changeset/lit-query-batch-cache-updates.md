---
'@tanstack/lit-query': patch
---

Batch cache updates in `useIsFetching`, `useIsMutating` and `useMutationState`, so many queries or mutations changing at once cause one host update instead of one for each change
