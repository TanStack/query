---
'@tanstack/solid-query-devtools': patch
'@tanstack/svelte-query-devtools': patch
---

Forward a changed `client` prop to the devtools after mount, as the React, Preact, Vue and Angular devtools do. When the prop is removed, the devtools fall back to the context `QueryClient`.
