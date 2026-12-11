---
'@tanstack/solid-query': patch
---

fix: run `setMutationDefaults` and `defaultOptions.mutations` callbacks in
`useMutation`. The hook resolved its options without the client defaults and
then stripped the four callbacks as explicit `undefined`, so default callbacks
never fired even though a default `mutationFn` ran. Options now go through
`defaultMutationOptions` first, matching core: a callback set on the hook
still wins over the default for that callback.
