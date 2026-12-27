---
'@tanstack/eslint-plugin-query': patch
---

Load the plugin without `eslint` installed, so linters that run ESLint plugins themselves (such as oxlint's JS plugins) can use it. The rules now import their runtime values from `@typescript-eslint/types` and `@typescript-eslint/utils/eslint-utils` instead of the `@typescript-eslint/utils` root, which requires `eslint` at load time.
