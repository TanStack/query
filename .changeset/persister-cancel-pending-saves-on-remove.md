---
'@tanstack/query-persist-client-core': patch
---

Cancel pending and in-flight query saves matching `removeQueries` filters so earlier fetches cannot recreate removed storage entries.
