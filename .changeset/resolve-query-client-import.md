---
'@tanstack/eslint-plugin-query': patch
---

Detect aliased `QueryClient` imports in `stable-query-client` and ignore unrelated constructors with the same local name. For aliases, only offer the automatic fix when a runtime React import is in scope.
