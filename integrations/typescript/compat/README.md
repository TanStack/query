# TanStack Query TypeScript Compatibility

Checks that the published packages work with the last five minor versions of TypeScript: 5.8, 5.9, 6.0, 7.0, and 7.1.

## What it checks

- The type tests (`*.test-d.*`) and regular tests (`*.test.*`) of the packages are type-checked against the built packages with `skipLibCheck: false`, so errors in our declarations fail as well. The regular tests are not executed. Errors in the declarations of other libraries are ignored.
- Every version also checks the declarations of all published entry points, because not every package has tests that are checked here. TypeScript 7.1 checks each entry point on its own. There, a package that does not declare a dependency its types need fails.
- `run-installed.mjs` runs the check in a copy of this project outside the repository. `pnpm deploy` packs the packages for it as for publishing, so nothing resolves to `src`.
- Tests named `*.internal.test-d.*` or `*.internal.test.*` cover things a package does not export, and are left out.
- The regular tests of the ESLint plugin and the devtools packages are left out, because they import their sources.
- The Angular packages are left out, because each Angular version supports fewer TypeScript versions. `integrations/angular/types-*` check them.

To run it from the repository root:

- `pnpm nx run @tanstack/query-integration-typescript-compat:test:types` for all versions
- `pnpm nx run @tanstack/query-integration-typescript-compat:test:types--58` for one version
