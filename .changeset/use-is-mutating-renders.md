---
'@tanstack/react-query': patch
---

`useIsMutating` only renders when the number of pending mutations changes. Before, it also rendered when one of them changed, for example after each failed attempt.
