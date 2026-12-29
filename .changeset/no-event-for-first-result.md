---
'@tanstack/query-core': patch
---

A new observer no longer sends an `observerResultsUpdated` event for its first result. React creates an observer for every try to render a component that suspends. If a transition was waiting and another query threw its error, each of these events made `useIsFetching` start the next try, and the page rendered endlessly.
