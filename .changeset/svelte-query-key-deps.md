---
'@tanstack/eslint-plugin-query': patch
---

The `exhaustive-deps` rule now includes top-level variables captured by a Svelte `createQuery` options callback, in both `.svelte` components and `.svelte.ts`/`.svelte.js` rune modules.
