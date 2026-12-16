---
'@tanstack/react-query-devtools': patch
'@tanstack/preact-query-devtools': patch
'@tanstack/solid-query-devtools': patch
---

Reset the devtools to the default `buttonPosition` and `position` when those props are removed after mount, as the Vue, Angular and Svelte devtools do, instead of keeping the removed values.
