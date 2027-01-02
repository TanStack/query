---
'@tanstack/react-query': patch
'@tanstack/preact-query': patch
---

Keep the reset of a `QueryErrorResetBoundary` until a component subscribes. If the user retries while the screen has `subscribed: false`, the failed query now fetches when the screen becomes active, instead of showing the old error again. Until then, other components in the boundary don't throw their errors to it.
