---
'@tanstack/svelte-query': patch
---

Follow `client` prop changes in `QueryClientProvider`: provide the new `QueryClient` to descendants, and unmount the previous client and mount the new one instead of leaving the previous client mounted and unmounting a client that was never mounted.
