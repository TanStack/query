---
'@tanstack/eslint-plugin-query': patch
---

Check `mutationOptions()` in the `mutation-property-order` rule, so `onMutate` is required to come before `onError` and `onSettled` there too, matching how `useMutation()` and `infiniteQueryOptions()` are already checked.
