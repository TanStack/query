---
'@tanstack/svelte-query': patch
---

Hydrate the new `state` in `HydrationBoundary` when the `state` or `queryClient` prop changes after mount, instead of hydrating only once at initialization.
