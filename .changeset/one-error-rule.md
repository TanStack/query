---
'@tanstack/react-query': patch
'@tanstack/preact-query': patch
---

Use one rule to decide when `useQuery` and `useQueries` throw an error to the error boundary. In React, the hooks without Suspense get smaller, because the Suspense hooks bring their own rules now. `useSuspenseQuery` also refetches when it switches to a query with data whose last refetch failed.

Some rare cases change:

- A query with `throwOnError` that fails between the render and the subscription gets one more attempt.
- `useSuspenseQueries` throws the error of a query that has already failed at once, and does not fetch the queries after it.
- In React, the error of a `select` that fails during a refetch, again after the boundary was reset, or for placeholder data is thrown. Before, the component rendered without data.
- In React, a Suspense hook with `placeholderData` shows it while a failed query is fetched again after a reset. Before, it showed the fallback.
