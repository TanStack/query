---
'@tanstack/lit-query': patch
---

Add `mutationOptions` overloads for options with and without a `mutationKey`, so options without a `mutationKey` can no longer be passed as filters to `useIsMutating`, `useMutationState` or `queryClient.isMutating`, where they would match every mutation.
