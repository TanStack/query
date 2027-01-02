# @tanstack/angular-query

## 5.109.1

### Patch Changes

- Updated dependencies [[`490a3cd`](https://github.com/TanStack/query/commit/490a3cd6f0808079aec7768a63e6f32e6006815d), [`e322467`](https://github.com/TanStack/query/commit/e322467f80117f0e69176c662f7a79d5297b78f7)]:
  - @tanstack/query-core@5.109.1

## 5.109.0

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-core@5.109.0

## 5.108.11

### Patch Changes

- Updated dependencies [[`0e6b624`](https://github.com/TanStack/query/commit/0e6b6246e72db1f9e5dad11f49234c5c85bb103a), [`afb2305`](https://github.com/TanStack/query/commit/afb2305b6c06855f89e4affd9fc30579e4d2369a), [`0de1673`](https://github.com/TanStack/query/commit/0de1673499a2cfa7e58b3c18a426cb768432dce0)]:
  - @tanstack/query-core@5.108.11

## 5.108.10

### Patch Changes

- Updated dependencies [[`9e333de`](https://github.com/TanStack/query/commit/9e333de0cdb0847c0ae731dfa15a759dea2eb3d2), [`0caf457`](https://github.com/TanStack/query/commit/0caf457f1009165a959c63e1aa92bc7f80fb2c00)]:
  - @tanstack/query-core@5.108.10

## 5.108.9

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-core@5.108.9

## 5.108.8

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-core@5.108.8

## 5.108.7

### Patch Changes

- Updated dependencies [[`ff9d9f9`](https://github.com/TanStack/query/commit/ff9d9f96dd6b5ea2605d26b087a55d602823f003)]:
  - @tanstack/query-core@5.108.7

## 5.108.6

### Patch Changes

- Updated dependencies [[`1961863`](https://github.com/TanStack/query/commit/196186315e6df976e4e4b532b9598372faab8f09)]:
  - @tanstack/query-core@5.108.6

## 5.108.5

### Patch Changes

- Updated dependencies [[`c7a77c6`](https://github.com/TanStack/query/commit/c7a77c62393d1287326cf2302443094d02805453), [`331f45a`](https://github.com/TanStack/query/commit/331f45a2dedc8d9ba3661e86bacf86cf518facee), [`bee5eb0`](https://github.com/TanStack/query/commit/bee5eb04c355f623b8b66986cf4eace737567249)]:
  - @tanstack/query-core@5.108.5

## 5.108.4

### Patch Changes

- Updated dependencies [[`89bb082`](https://github.com/TanStack/query/commit/89bb0820d8cf4b0ffd4819af6534c8c4057607db)]:
  - @tanstack/query-core@5.108.4

## 5.108.3

### Patch Changes

- Updated dependencies [[`7843249`](https://github.com/TanStack/query/commit/78432497d348ca7977c6700a5b0339591bbf8bfe), [`6b849cf`](https://github.com/TanStack/query/commit/6b849cff275dfa1a39d9fd56a47804fbcacdadd0), [`08de6c5`](https://github.com/TanStack/query/commit/08de6c5a88234dc37cd06362e4e23feca3930428), [`0538c98`](https://github.com/TanStack/query/commit/0538c98330f0a78c2d01d7fbc009275aa7215a47), [`3e36f30`](https://github.com/TanStack/query/commit/3e36f30e00530f9dffead1d6fe75c3c49fc9217c), [`a1e2497`](https://github.com/TanStack/query/commit/a1e24973a8d4e540b7f6f48bc9b33131cbe6dc77)]:
  - @tanstack/query-core@5.108.3

## 5.108.2

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-core@5.108.2

## 5.108.1

### Patch Changes

- Updated dependencies [[`0cf8f49`](https://github.com/TanStack/query/commit/0cf8f49e8f9cf24a8c6a7f17efb7cf4d91ea8f01)]:
  - @tanstack/query-core@5.108.1

## 5.108.0

### Minor Changes

- [#12610](https://github.com/TanStack/query/pull/12610) [`5fc9a3e`](https://github.com/TanStack/query/commit/5fc9a3e9a8768eb3bc23da4ae903c966423a2286) - Release the Angular adapter packages in the same fixed version group as `@tanstack/query-core`, so they share the core version from now on.

### Patch Changes

- Updated dependencies [[`5fc9a3e`](https://github.com/TanStack/query/commit/5fc9a3e9a8768eb3bc23da4ae903c966423a2286)]:
  - @tanstack/query-core@5.108.0

## 5.0.0

### Major Changes

- [#12534](https://github.com/TanStack/query/pull/12534) [`d687805`](https://github.com/TanStack/query/commit/d68780535edd1f4837e66ee42260889b762dfab1) - Add the stable Angular Query adapter for Angular 20.1+. It includes SSR support, experimental Resource API interoperability, persistence integration, improved internal subscription and pending tasks management, stable `injectQueries` and consistency improvements in the API.

### Minor Changes

- [#12534](https://github.com/TanStack/query/pull/12534) [`d687805`](https://github.com/TanStack/query/commit/d68780535edd1f4837e66ee42260889b762dfab1) - Bundle an Angular 20.1-compatible migrate-from-experimental schematic that updates imports, migrates Angular and Nx workspace dependencies, and reports remaining API changes. Include opt-in migrations for ambiguous client references and query-core imports, with optional peer dependencies for schematic tooling.

## 5.0.0-rc.5

### Patch Changes

- [#12054](https://github.com/TanStack/query/pull/12054) [`9464a5e`](https://github.com/TanStack/query/commit/9464a5e71f68c95cc12a07068ae30a2f1b13b0ea) - Update the Angular packages to the latest Query core and incorporate upstream adapter fixes, type coverage, and tooling updates.

- [#12054](https://github.com/TanStack/query/pull/12054) [`9464a5e`](https://github.com/TanStack/query/commit/9464a5e71f68c95cc12a07068ae30a2f1b13b0ea) - Build the Angular packages with Vite 8 while preserving their module entry points and external dependencies.

## 5.0.0-rc.4

### Patch Changes

- [#12033](https://github.com/TanStack/query/pull/12033) [`46da583`](https://github.com/TanStack/query/commit/46da583fa3760715d9fb13677bbe022f901e0730) - Fix the `migrate-from-experimental` schematic aborting with `Path "…" is a file.` when a project source imports a package subpath that names a file, such as `@noble/hashes/sha3.js`.

- [#12027](https://github.com/TanStack/query/pull/12027) [`1a2f6b3`](https://github.com/TanStack/query/commit/1a2f6b38d534245b957c7ea87ac830cc1e06d7f1) - Improve Angular migration and typing:
  - Replace experimental npm aliases for query and devtools packages and preserve exact dependency pins, including opted-in query-core migrations.
  - Discover application and test sources across Angular, Nx, manually configured runners, and standalone libraries, including project references. Respect explicit test configurations and TypeScript exclusions after merging project declarations.
  - Fix status-helper calls on heterogeneous `injectQueries` results while preserving signal typing and status-based narrowing. Keep optional initial data undefined-capable.
  - Document gradual migration, shared ngneat clients, import restrictions, and asynchronous testing patterns. Run Zone.js regression tests alongside zoneless library tests by default.

## 5.0.0-rc.3

### Minor Changes

- [#11787](https://github.com/TanStack/query/pull/11787) [`d83eef6`](https://github.com/TanStack/query/commit/d83eef68ae3484ec8254a9c28582ed41af30035b) - Bundle an Angular 20.1-compatible migrate-from-experimental schematic that updates imports, migrates Angular and Nx workspace dependencies, and reports remaining API changes. Include opt-in migrations for ambiguous client references and query-core imports, with optional peer dependencies for schematic tooling.

## 5.0.0-rc.2

## 5.0.0-rc.1

## 5.0.0-rc.0

### Major Changes

- [#11516](https://github.com/TanStack/query/pull/11516) [`7da5a24`](https://github.com/TanStack/query/commit/7da5a24becd506c0d121c4c1d264251e62e53d96) - Add the stable Angular Query adapter for Angular 20.1+. It includes SSR support, Resource API interoperability, persistence integration, improved internal subscription and pending tasks management, stable `injectQueries` and consistency improvements in the API.
