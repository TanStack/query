---
'@tanstack/solid-query-devtools': patch
'@tanstack/svelte-query-devtools': patch
---

Forward a changed `client` prop to the devtools after mount, and fall back to the context `QueryClient` when the prop is removed, as the React, Preact, Vue and Angular devtools do.
