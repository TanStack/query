---
'@tanstack/query-core': patch
---

`dehydrate` now redacts `fetchFailureReason` too, unless `shouldRedactErrors` returns `false`. Before, a query that was retrying was dehydrated with the original error, so a server error could reach the client. This also applies to persisted queries. Queries in `error` status, which are not dehydrated by default, still keep their original errors.
