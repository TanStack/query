---
'@tanstack/query-core': patch
'@tanstack/react-query': patch
---

Reduce the bundle size of the React hooks. They subscribe to observers and read contexts with less code now. An update that is still waiting for the next flush when its component unmounts is skipped, so `useQuery` no longer brings back a query that was removed in the meantime. In production, the error for a missing `QueryClientProvider` is only "No QueryClient set", the advice is part of the message in development.
