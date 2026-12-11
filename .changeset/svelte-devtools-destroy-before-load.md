---
'@tanstack/svelte-query-devtools': patch
---

Skip creating and mounting the devtools when `SvelteQueryDevtools` is destroyed before `@tanstack/query-devtools` finishes loading, instead of mounting them into the removed container.
