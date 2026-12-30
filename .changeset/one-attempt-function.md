---
'@tanstack/query-core': major
---

Once a query function runs, the query keeps its configured retries after the last observer unsubscribes. Previously, unsubscribing stopped further retries. With `retry: true`, an unused query can now retry indefinitely. Read `signal` in the query function to cancel the fetch on unsubscribe, or call `queryClient.cancelQueries` to cancel it explicitly.
