---
'@tanstack/lit-query': patch
---

Type `data` as never `undefined` in the `createQueryController` result when `initialData` is defined, and reject `infiniteQueryOptions` output, as `useQuery` does in React.
