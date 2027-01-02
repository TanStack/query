# @tanstack/eslint-plugin-query

## 5.109.1

No changes in this release.

## 5.109.0

### Minor Changes

- [#12759](https://github.com/TanStack/query/pull/12759) [`3118447`](https://github.com/TanStack/query/commit/3118447117c1a4874e20feb1bce9855e3e7cb120) - Add `no-unfiltered-cache-subscribe` rule to catch unfiltered `QueryCache.subscribe()` and `MutationCache.subscribe()` callbacks

### Patch Changes

- [#11756](https://github.com/TanStack/query/pull/11756) [`173af92`](https://github.com/TanStack/query/commit/173af92f2a39d372b5d68954e81f75a6c1d2ff27) - fix(eslint-plugin-query/exhaustive-deps): normalize optional computed member access like `ids?.[0]` to `ids[0]`

- [#12922](https://github.com/TanStack/query/pull/12922) [`ece0b54`](https://github.com/TanStack/query/commit/ece0b548e54a932cf5c6a720c89a3dc83aeb8f88) - Detect aliased `QueryClient` imports in `stable-query-client` and ignore unrelated constructors with the same local name. For aliases, only offer the automatic fix when a runtime React import is in scope.

- [#11513](https://github.com/TanStack/query/pull/11513) [`7e8f207`](https://github.com/TanStack/query/commit/7e8f207e0ff5d28b6ee984a2941a075610001401) - Recognize `query` and `infiniteQuery` client calls in the `prefer-query-options` rule.

## 5.108.11

No changes in this release.

## 5.108.10

No changes in this release.

## 5.108.9

No changes in this release.

## 5.108.8

No changes in this release.

## 5.108.7

No changes in this release.

## 5.108.6

No changes in this release.

## 5.108.5

No changes in this release.

## 5.108.4

No changes in this release.

## 5.108.3

No changes in this release.

## 5.108.2

No changes in this release.

## 5.108.1

No changes in this release.

## 5.108.0

No changes in this release.

## 5.107.2

No changes in this release.

## 5.107.1

No changes in this release.

## 5.107.0

No changes in this release.

## 5.106.1

No changes in this release.

## 5.106.0

No changes in this release.

## 5.105.3

No changes in this release.

## 5.105.2

No changes in this release.

## 5.105.1

### Patch Changes

- [#12409](https://github.com/TanStack/query/pull/12409) [`ec19101`](https://github.com/TanStack/query/commit/ec1910188588b182394a589313678714bc6a1798) - Fix stable-query-client detection for arrow functions, function expressions, and clients created directly in JSX. Keep state initializers and nested helper functions valid.

## 5.105.0

No changes in this release.

## 5.104.5

No changes in this release.

## 5.104.4

### Patch Changes

- [#12044](https://github.com/TanStack/query/pull/12044) [`a5f1b09`](https://github.com/TanStack/query/commit/a5f1b092bb7b733b85f50575b93e2e3b1db3d09c) - refactor(eslint-plugin-query/exhaustive-deps): remove the unused `fixable` from the rule metadata, as the rule only provides suggestions

- [#11889](https://github.com/TanStack/query/pull/11889) [`1cf6eb4`](https://github.com/TanStack/query/commit/1cf6eb4e9e3f5ce8937d6f0313c8b822812c7a00) - Detect unstable query dependencies in aliased React hooks imported from `react`.

## 5.104.3

No changes in this release.

## 5.104.2

No changes in this release.

## 5.104.1

No changes in this release.

## 5.104.0

### Minor Changes

- [#11650](https://github.com/TanStack/query/pull/11650) [`5279b05`](https://github.com/TanStack/query/commit/5279b05211223dd719803ca22a9d1fa46c98638e) - Build projects with Vite 8

## 5.103.3

No changes in this release.

## 5.103.2

## 5.103.1

## 5.103.0

## 5.102.8

## 5.102.7

## 5.102.6

## 5.102.5

## 5.102.4

## 5.102.3

## 5.102.2

## 5.102.1

## 5.102.0

### Patch Changes

- [#11212](https://github.com/TanStack/query/pull/11212) [`279bb55`](https://github.com/TanStack/query/commit/279bb5508b81ce0d88b8f0f72441d96abf7ca03c) - TypeScript 7 compatibility

- [#11188](https://github.com/TanStack/query/pull/11188) [`3bc8edf`](https://github.com/TanStack/query/commit/3bc8edfa0199e6467458084e8802a99bce11b958) - Fix false-positive warnings in `no-unstable-deps` rule caused by `Object.prototype` property lookups (`toString`, `valueOf`, etc.).

- [#11115](https://github.com/TanStack/query/pull/11115) [`8582702`](https://github.com/TanStack/query/commit/858270215247d1dbdbe9d9a00068b4ffa5218da6) - Remove unused helper functions from the internal `ASTUtils` object (`getNestedIdentifiers`, `getNestedReturnStatements`, `getClosestVariableDeclarator`, `mapKeyNodeToText`, and `mapKeyNodeToBaseText`). They were not referenced by any rule and are not part of the public API.

## 5.101.4

### Patch Changes

- [#11067](https://github.com/TanStack/query/pull/11067) [`7ac45ed`](https://github.com/TanStack/query/commit/7ac45ed45cbc28a54ac2fcfb1faccfcd87fb7b75) - Relax `exhaustive-deps` so function call targets are not required in query keys while values referenced in nested callbacks are still checked.

## 5.101.3

## 5.101.2

## 5.101.1

## 5.101.0

### Minor Changes

- [#10775](https://github.com/TanStack/query/pull/10775) [`dc54932`](https://github.com/TanStack/query/commit/dc549328642e3d5b7417c0ad070d9fbf38c195a4) - `no-rest-destructuring` now also flags rest destructuring on custom hooks that return a TanStack Query result. Detection uses the TypeScript type checker and runs only when typed linting is enabled, so untyped projects are unaffected. Closes [#8951](https://github.com/TanStack/query/issues/8951).

## 5.100.14

## 5.100.13

## 5.100.12

### Patch Changes

- fix(no-unstable-deps): handle array-destructured useQueries and useSuspenseQueries results ([#10747](https://github.com/TanStack/query/pull/10747))

- Fix `no-unstable-deps` false positives for `useSuspenseQueries` results returned from `combine`. ([#10642](https://github.com/TanStack/query/pull/10642))

## 5.100.11

## 5.100.10

## 5.100.9

## 5.100.8

## 5.100.7

## 5.100.6

## 5.100.5

## 5.100.4

## 5.100.3

## 5.100.2

## 5.100.1

## 5.100.0

## 5.99.2

## 5.99.1

### Patch Changes

- fix(eslint-plugin-query): fix `no-void-query-fn` false positive on enum returns for typescript 6. ([#10460](https://github.com/TanStack/query/pull/10460))

## 5.99.0

## 5.98.0

## 5.97.0

### Minor Changes

- feat(eslint): support eslint v10 and typescript v6 ([#10182](https://github.com/TanStack/query/pull/10182))

## 5.96.2

### Patch Changes

- fix(eslint-plugin): normalize whitespace in allowList variable matching for multiline expressions ([#10337](https://github.com/TanStack/query/pull/10337))

## 5.96.1

## 5.96.0

### Minor Changes

- Add `prefer-query-options` rule and `recommendedStrict` config ([#10359](https://github.com/TanStack/query/pull/10359))

## 5.95.2

## 5.95.1

## 5.95.0

### Minor Changes

- BREAKING (eslint-plugin): The `exhaustive-deps` rule now reports member expression dependencies more granularly for call expressions (e.g. `a.b.foo()` suggests `a.b`), which may cause existing code that previously passed the rule to now report missing dependencies. To accommodate stable variables and types, the rule now accepts an `allowlist` option with `variables` and `types` arrays to exclude specific dependencies from enforcement. ([#10295](https://github.com/TanStack/query/pull/10295))

## 5.94.5

### Patch Changes

- fix(\*): resolve issue about excluded build directory ([#10312](https://github.com/TanStack/query/pull/10312))

## 5.94.4

### Patch Changes

- chore: fixed version ([#10064](https://github.com/TanStack/query/pull/10064))

## 5.91.5

### Patch Changes

- Fix `exhaustive-deps` to detect dependencies used inside nested `queryFn` callbacks/control flow, and avoid false positives when those dependencies are already present in complex `queryKey` expressions. ([#10258](https://github.com/TanStack/query/pull/10258))

## 5.91.4

### Patch Changes

- fix(eslint-plugin-query): declare typescript as optional peer dependency ([#10007](https://github.com/TanStack/query/pull/10007))

## 5.91.3

### Patch Changes

- exhaustive-deps rule fixed for vue files ([#10011](https://github.com/TanStack/query/pull/10011))

## 5.91.2

### Patch Changes

- fix: allow useQueries with combine property in no-unstable-deps rule ([#9720](https://github.com/TanStack/query/pull/9720))

## 5.91.1

### Patch Changes

- avoid typescript import in no-void-query-fn rule ([#9759](https://github.com/TanStack/query/pull/9759))

## 5.91.0

### Minor Changes

- feat: improve type of exported plugin ([#9700](https://github.com/TanStack/query/pull/9700))

## 5.90.2

### Patch Changes

- fix: exhaustive-deps with variables and type assertions ([#9687](https://github.com/TanStack/query/pull/9687))
