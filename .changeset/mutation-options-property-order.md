---
'@tanstack/eslint-plugin-query': patch
---

Check `mutationOptions()` in the `mutation-property-order` rule, so `onMutate` is required to come before `onError` and `onSettled` there too, matching `useMutation()`. The property-order rules also no longer autofix when reordering would move a property across a spread, since the spread may contain that property and the fix could change which value wins; those cases are still reported, just without an autofix.
