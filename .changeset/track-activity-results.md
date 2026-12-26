---
'@tanstack/query-core': patch
'@tanstack/react-query': patch
'@tanstack/svelte-query': patch
'@tanstack/vue-query': patch
---

Avoid an extra render when React shows a hidden `<Activity>` again and only query properties the component does not read have changed.

When one query updates, Svelte and Vue read the current results of all queries in the list. This keeps data current when the component starts reading a field on another query.
