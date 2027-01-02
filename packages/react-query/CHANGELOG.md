# @tanstack/react-query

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

- [#12833](https://github.com/TanStack/query/pull/12833) [`1265af9`](https://github.com/TanStack/query/commit/1265af9d9d14de2b93be35893e84ebfb57259e7a) - Throw `select` errors on initial render to the error boundary when `initialData` or `placeholderData` is provided and no fetch is in flight.
- Updated dependencies [[`0e6b624`](https://github.com/TanStack/query/commit/0e6b6246e72db1f9e5dad11f49234c5c85bb103a), [`afb2305`](https://github.com/TanStack/query/commit/afb2305b6c06855f89e4affd9fc30579e4d2369a), [`0de1673`](https://github.com/TanStack/query/commit/0de1673499a2cfa7e58b3c18a426cb768432dce0)]:
  - @tanstack/query-core@5.108.11

## 5.108.10

### Patch Changes

- Updated dependencies [[`9e333de`](https://github.com/TanStack/query/commit/9e333de0cdb0847c0ae731dfa15a759dea2eb3d2), [`0caf457`](https://github.com/TanStack/query/commit/0caf457f1009165a959c63e1aa92bc7f80fb2c00)]:
  - @tanstack/query-core@5.108.10

## 5.108.9

### Patch Changes

- [#12843](https://github.com/TanStack/query/pull/12843) [`cd5a8ff`](https://github.com/TanStack/query/commit/cd5a8ff455e4e01c85eca127f047072a5ed5fb2e) - Infer the type of `data.pageParams` from `initialPageParam` in `useInfiniteQuery` and `useSuspenseInfiniteQuery`, including when using `infiniteQueryOptions`. The key returned by `infiniteQueryOptions` now preserves the page parameter type in `getQueryData` and `setQueryData`.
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

- [#12757](https://github.com/TanStack/query/pull/12757) [`c7a77c6`](https://github.com/TanStack/query/commit/c7a77c62393d1287326cf2302443094d02805453) - Coalesce cache notifications for fetching counts and mutation state so each React or Preact subscription reads the latest snapshot once per burst.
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

### Patch Changes

- Updated dependencies [[`5fc9a3e`](https://github.com/TanStack/query/commit/5fc9a3e9a8768eb3bc23da4ae903c966423a2286)]:
  - @tanstack/query-core@5.108.0

## 5.107.2

### Patch Changes

- [#12587](https://github.com/TanStack/query/pull/12587) [`b160291`](https://github.com/TanStack/query/commit/b160291d135f82ec650cc12365b53d567cac94fb) - Replace star exports with explicit exports while preserving the current public API. Adapters continue to re-export all of their corresponding core package.
- Updated dependencies [[`b160291`](https://github.com/TanStack/query/commit/b160291d135f82ec650cc12365b53d567cac94fb)]:
  - @tanstack/query-core@5.107.2

## 5.107.1

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-core@5.107.1

## 5.107.0

### Patch Changes

- Updated dependencies [[`b6add89`](https://github.com/TanStack/query/commit/b6add891c1b846c1f276a4c0110edb58b62defaa)]:
  - @tanstack/query-core@5.107.0

## 5.106.1

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-core@5.106.1

## 5.106.0

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-core@5.106.0

## 5.105.3

### Patch Changes

- Updated dependencies [[`3f4de1b`](https://github.com/TanStack/query/commit/3f4de1b40cce4314f7572b515ad8fd26dd85fe04), [`969e580`](https://github.com/TanStack/query/commit/969e58019bf650fb17c273fddd0e8d2adf56d4d9)]:
  - @tanstack/query-core@5.105.3

## 5.105.2

### Patch Changes

- [#12230](https://github.com/TanStack/query/pull/12230) [`1e1caa5`](https://github.com/TanStack/query/commit/1e1caa5a32847969f7157627cd805bd8103cd873) - Update the observer options before subscribing so revealing an `<Activity>` tree whose query key changed while hidden no longer fetches the previous key.

- [#12480](https://github.com/TanStack/query/pull/12480) [`8d0dc27`](https://github.com/TanStack/query/commit/8d0dc278a728a97eb677b6f2baf37d1677c2edc1) - Exclude `status` from the filters accepted by `QueryClient.isMutating`, `useIsMutating`, and `injectIsMutating`. These APIs always count mutations with `status: 'pending'`.
- Updated dependencies [[`2ee2fd9`](https://github.com/TanStack/query/commit/2ee2fd935acd88532255947c4b5e29baffd21ce8), [`8d0dc27`](https://github.com/TanStack/query/commit/8d0dc278a728a97eb677b6f2baf37d1677c2edc1), [`e69cac6`](https://github.com/TanStack/query/commit/e69cac69d99cc3c4f6f32b2ad8aad53da83b4a72), [`f2215d2`](https://github.com/TanStack/query/commit/f2215d25945e6461252b7c32bf822f31239e507e), [`86e7957`](https://github.com/TanStack/query/commit/86e79571fd45f29ab7d172102fdd718d3b8bde69), [`b6576b3`](https://github.com/TanStack/query/commit/b6576b388f2784839081358fa82744b0aacdeecd), [`af0e0ef`](https://github.com/TanStack/query/commit/af0e0ef5fc04e9d232fdc3aebd24ffe528b256d7), [`05d9b6a`](https://github.com/TanStack/query/commit/05d9b6a40b9d4ac49943e9d881789e098db5bdfa)]:
  - @tanstack/query-core@5.105.2

## 5.105.1

### Patch Changes

- [#11373](https://github.com/TanStack/query/pull/11373) [`7ccba6e`](https://github.com/TanStack/query/commit/7ccba6e959fcb9c51e691db9e2b09ff41d21e0b6) - fix({react,preact,angular,solid,vue}-query/infiniteQueryOptions): correct the overload selected for a possibly-undefined 'initialData'

- [#12390](https://github.com/TanStack/query/pull/12390) [`18e54bf`](https://github.com/TanStack/query/commit/18e54bfac3dc3756afdb8840418d831c61bc15bf) - Exclude `fetchStatus` from the filters accepted by `QueryClient.isFetching`, `useIsFetching`, and `injectIsFetching`. These APIs always count queries with `fetchStatus: 'fetching'`.
- Updated dependencies [[`6f8a48d`](https://github.com/TanStack/query/commit/6f8a48d543b499b6d9b0e95050c28183c8c18ae0), [`18e54bf`](https://github.com/TanStack/query/commit/18e54bfac3dc3756afdb8840418d831c61bc15bf)]:
  - @tanstack/query-core@5.105.1

## 5.105.0

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-core@5.105.0

## 5.104.5

### Patch Changes

- [#12117](https://github.com/TanStack/query/pull/12117) [`1f8d134`](https://github.com/TanStack/query/commit/1f8d134ea3fa356072b40c69d5cd0227886b89bd) - Recompute `useMutationState` and `useIsMutating` results when their filters, selector, or query client change, without waiting for a mutation cache update.
- Updated dependencies [[`f608f93`](https://github.com/TanStack/query/commit/f608f933a36da30670082e90d0a56b2569290563)]:
  - @tanstack/query-core@5.104.5

## 5.104.4

### Patch Changes

- [#11328](https://github.com/TanStack/query/pull/11328) [`c208861`](https://github.com/TanStack/query/commit/c20886163a3759725cceafb421e864e7d213ec26) - Allow queries with falsy errors to retry on mount when `throwOnError` returns false.

- [#11728](https://github.com/TanStack/query/pull/11728) [`a108398`](https://github.com/TanStack/query/commit/a10839824cecec8ea141330191c2e0ad0ae2b53f) - fix(react-query*): declare '@types/react' as an optional peer dependency
- Updated dependencies [[`1fee044`](https://github.com/TanStack/query/commit/1fee0443dbeb346b8401557ca286a66cdec7ad71), [`fce89dd`](https://github.com/TanStack/query/commit/fce89ddf7a35b14252096ff64a1217efd81b415c)]:
  - @tanstack/query-core@5.104.4

## 5.104.3

### Patch Changes

- Updated dependencies [[`0f15bc9`](https://github.com/TanStack/query/commit/0f15bc925db5813be6a17527988ec7d7b3c8cfc0)]:
  - @tanstack/query-core@5.104.3

## 5.104.2

### Patch Changes

- Updated dependencies [[`03e8c39`](https://github.com/TanStack/query/commit/03e8c3955ddbf20f0a07b79982b52dfad8df5323)]:
  - @tanstack/query-core@5.104.2

## 5.104.1

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-core@5.104.1

## 5.104.0

### Minor Changes

- [#11650](https://github.com/TanStack/query/pull/11650) [`5279b05`](https://github.com/TanStack/query/commit/5279b05211223dd719803ca22a9d1fa46c98638e) - Build projects with Vite 8

### Patch Changes

- Updated dependencies [[`5279b05`](https://github.com/TanStack/query/commit/5279b05211223dd719803ca22a9d1fa46c98638e)]:
  - @tanstack/query-core@5.104.0

## 5.103.3

### Patch Changes

- [#11647](https://github.com/TanStack/query/pull/11647) [`1c9693e`](https://github.com/TanStack/query/commit/1c9693eac75495a04ae4328a35818b1fdf264978) - fix(codemods): avoid copying unnecessary files from codemods project
- Updated dependencies []:
  - @tanstack/query-core@5.103.3

## 5.103.2

### Patch Changes

- Updated dependencies [[`8a28904`](https://github.com/TanStack/query/commit/8a28904aaccb6bc26398b751400a181c0f6d7f0e)]:
  - @tanstack/query-core@5.103.2

## 5.103.1

### Patch Changes

- Updated dependencies [[`8330b2f`](https://github.com/TanStack/query/commit/8330b2f2d431f226d7bb95eb727c637be9d4c6d8), [`3212966`](https://github.com/TanStack/query/commit/3212966a3681e02d14eb79e9cce0d3265b046877)]:
  - @tanstack/query-core@5.103.1

## 5.103.0

### Patch Changes

- Updated dependencies [[`e57f816`](https://github.com/TanStack/query/commit/e57f8163b18ab3abfe52ad69cdbdda4d31453393), [`fdae2ce`](https://github.com/TanStack/query/commit/fdae2ce4e5382af7326c7c38ce5d5a12751ada12), [`a1119e5`](https://github.com/TanStack/query/commit/a1119e5a3ffa52534de7390f17c7183d17658051), [`cbf77bf`](https://github.com/TanStack/query/commit/cbf77bf8e1a9ce09caef0cdd9a8ed10fef57edf0)]:
  - @tanstack/query-core@5.103.0

## 5.102.8

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-core@5.102.8

## 5.102.7

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-core@5.102.7

## 5.102.6

### Patch Changes

- [#11305](https://github.com/TanStack/query/pull/11305) [`ac2b612`](https://github.com/TanStack/query/commit/ac2b61230ea35b90b177ba35dc030598bac9c9a6) - fix(react-query): throw falsy errors from `useQueries` and `useSuspenseQueries` to the error boundary

- Updated dependencies []:
  - @tanstack/query-core@5.102.6

## 5.102.5

### Patch Changes

- Updated dependencies [[`578e5c2`](https://github.com/TanStack/query/commit/578e5c26e8ebd0d7351b4b8e2bafba695e672b8d)]:
  - @tanstack/query-core@5.102.5

## 5.102.4

### Patch Changes

- Updated dependencies [[`a05df6a`](https://github.com/TanStack/query/commit/a05df6aefb0e2489ec2c879ae16e2ee7cb3123ec)]:
  - @tanstack/query-core@5.102.4

## 5.102.3

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-core@5.102.3

## 5.102.2

### Patch Changes

- Updated dependencies [[`80fbf73`](https://github.com/TanStack/query/commit/80fbf73e77892d702c107e14a84c219a8ed825dc)]:
  - @tanstack/query-core@5.102.2

## 5.102.1

### Patch Changes

- Updated dependencies [[`134890d`](https://github.com/TanStack/query/commit/134890dbdc60e4fb0313e44b512d29284ca82f96)]:
  - @tanstack/query-core@5.102.1

## 5.102.0

### Minor Changes

- [#10668](https://github.com/TanStack/query/pull/10668) [`e674826`](https://github.com/TanStack/query/commit/e6748265c86294704f6c872e6f435d9ec5a92b28) - react-query: update usePrefetchQuery and usePrefetchInfiniteQuery to use queryClient.query and queryClient.infiniteQuery

### Patch Changes

- [#11245](https://github.com/TanStack/query/pull/11245) [`37127db`](https://github.com/TanStack/query/commit/37127dbe479a4892dbbe28ac8ceabf8832b5f1a3) - revert: remove NoInfer from useQuery return types

- [#10373](https://github.com/TanStack/query/pull/10373) [`6e3d521`](https://github.com/TanStack/query/commit/6e3d521fe54f78624e53c1c6f9cadd678504bee8) - fix(types): propagate generic type parameters to `useMutationState` select callback

- [#11224](https://github.com/TanStack/query/pull/11224) [`294d4e6`](https://github.com/TanStack/query/commit/294d4e62c4f7d674574a4903eef2a1bc3dd1413b) - Fix `queryOptions` and `infiniteQueryOptions` return types so exported inferred options can be emitted in declaration files without leaking internal data tag symbols.

- [#11147](https://github.com/TanStack/query/pull/11147) [`cb6c9d3`](https://github.com/TanStack/query/commit/cb6c9d3725db0fed94fb5133820e41b7c326d2ef) - Default `TData` of `UseInfiniteQueryOptions` and `UseSuspenseInfiniteQueryOptions` to `InfiniteData<TQueryFnData>` so it matches the hook generics.

- [#8737](https://github.com/TanStack/query/pull/8737) [`2215bb0`](https://github.com/TanStack/query/commit/2215bb031139cdc8a84751b37a485c38ca9d2b6e) - fix: make mutation variables optional when `undefined extends TVariables`

- [#11221](https://github.com/TanStack/query/pull/11221) [`1ef4208`](https://github.com/TanStack/query/commit/1ef42087c9a266c2137d2ef645cbcc662f60ac93) - Remove experimental render-time prefetching and the `promise` property from query results.

- [#11228](https://github.com/TanStack/query/pull/11228) [`fb6c3fa`](https://github.com/TanStack/query/commit/fb6c3fabda4cb6b291cccc6651ed88a7db901915) - Avoid emitting a runtime import for React Query's type-only exports.

- [#11130](https://github.com/TanStack/query/pull/11130) [`8834267`](https://github.com/TanStack/query/commit/88342670eca6e4949416aab832b1f81cc7b881f8) - fix(react-query): don't show optimistic fetching for unsubscribed useQueries

- [#11233](https://github.com/TanStack/query/pull/11233) [`b866a95`](https://github.com/TanStack/query/commit/b866a95adde7e8465462526df5870ebc12340b36) - remove unused experimental_beforeQuery and experimental_afterQuery hooks

- [#11144](https://github.com/TanStack/query/pull/11144) [`e546d03`](https://github.com/TanStack/query/commit/e546d03bef116c66a05dbf42ccfd70b6d8600a8f) - fix: remove placeholderData from suspense infinite query

- Updated dependencies [[`34f7cee`](https://github.com/TanStack/query/commit/34f7ceed09c10e4a3aa2df31a106ddf02ec4e787), [`b4368c4`](https://github.com/TanStack/query/commit/b4368c43792349f6c29d1fb41f7ee1ef3a8bdd2c), [`5bb089d`](https://github.com/TanStack/query/commit/5bb089d153d33933983b7ea80f8d69b51d423698), [`ba4650c`](https://github.com/TanStack/query/commit/ba4650c05e61e33c609e051b948c9f7d31ce70d1), [`294d4e6`](https://github.com/TanStack/query/commit/294d4e62c4f7d674574a4903eef2a1bc3dd1413b), [`1f631b3`](https://github.com/TanStack/query/commit/1f631b3604aab6567fb3f6c90646a5a304641546), [`01a02bf`](https://github.com/TanStack/query/commit/01a02bfad32f9efbc17796be31d6399f1197a655), [`18c1c1e`](https://github.com/TanStack/query/commit/18c1c1ef94883e781ad36d36f9ea4a043ce4260b), [`5448063`](https://github.com/TanStack/query/commit/5448063f828d2270dccd41ae375e1afde35e91f2), [`2215bb0`](https://github.com/TanStack/query/commit/2215bb031139cdc8a84751b37a485c38ca9d2b6e), [`1ef4208`](https://github.com/TanStack/query/commit/1ef42087c9a266c2137d2ef645cbcc662f60ac93), [`5981771`](https://github.com/TanStack/query/commit/5981771abec9330b344a2617543eb05ba7c99e24), [`4a9bef6`](https://github.com/TanStack/query/commit/4a9bef6cf19b1cd6b014032d696129f12a848185), [`bef4bc7`](https://github.com/TanStack/query/commit/bef4bc780ce7cca32b7e3dea85f77d92f82a62a2), [`9656dc4`](https://github.com/TanStack/query/commit/9656dc4e5fef5f8c502579b52459f9e8c72e787c), [`326aaf1`](https://github.com/TanStack/query/commit/326aaf1333e5d9cbc46569c53f218d31684162d2), [`3e83601`](https://github.com/TanStack/query/commit/3e836010032c2586e9f1c66a271fa9114a6401f9), [`c6fc17c`](https://github.com/TanStack/query/commit/c6fc17cfad6e452261c585fabfb8c210e60531ed)]:
  - @tanstack/query-core@5.102.0

## 5.101.4

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-core@5.101.4

## 5.101.3

### Patch Changes

- Updated dependencies [[`7e3c822`](https://github.com/TanStack/query/commit/7e3c822a10896f41a8f1031c16b85096277af677)]:
  - @tanstack/query-core@5.101.3

## 5.101.2

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-core@5.101.2

## 5.101.1

### Patch Changes

- Updated dependencies [[`9eff92e`](https://github.com/TanStack/query/commit/9eff92ed86e284ec0125b3a3539d028688235bd1)]:
  - @tanstack/query-core@5.101.1

## 5.101.0

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-core@5.101.0

## 5.100.14

### Patch Changes

- fix(react-query): do not go into optimistic fetching state when not subscribed ([#10759](https://github.com/TanStack/query/pull/10759))

- Updated dependencies []:
  - @tanstack/query-core@5.100.14

## 5.100.13

### Patch Changes

- Updated dependencies [[`d423168`](https://github.com/TanStack/query/commit/d423168f6261a5cb3d353e53b27c8150cc271151)]:
  - @tanstack/query-core@5.100.13

## 5.100.12

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-core@5.100.12

## 5.100.11

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-core@5.100.11

## 5.100.10

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-core@5.100.10

## 5.100.9

### Patch Changes

- Updated dependencies [[`fcee7bd`](https://github.com/TanStack/query/commit/fcee7bdc429385ae8ffa224fa8a7a9ec7b8ee380)]:
  - @tanstack/query-core@5.100.9

## 5.100.8

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-core@5.100.8

## 5.100.7

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-core@5.100.7

## 5.100.6

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-core@5.100.6

## 5.100.5

### Patch Changes

- Updated dependencies [[`a53ef97`](https://github.com/TanStack/query/commit/a53ef97f87decb8ea2431710f5199431d3c94c8d)]:
  - @tanstack/query-core@5.100.5

## 5.100.4

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-core@5.100.4

## 5.100.3

### Patch Changes

- fix(suspense): skip calling combine when queries would suspend ([#10576](https://github.com/TanStack/query/pull/10576))

- Updated dependencies [[`f85d825`](https://github.com/TanStack/query/commit/f85d825e02efbbff02e2081528ed28f5e5382f7a)]:
  - @tanstack/query-core@5.100.3

## 5.100.2

### Patch Changes

- Updated dependencies [[`ea4497e`](https://github.com/TanStack/query/commit/ea4497e8aa00d8c1c3a36fb1e17563a889d6ab31), [`d6a7bf3`](https://github.com/TanStack/query/commit/d6a7bf3e3e024c1a77d0536813238cc8007a5fa7), [`645d5d1`](https://github.com/TanStack/query/commit/645d5d130f5e8017cb1bf1a37987f7b980aed705)]:
  - @tanstack/query-core@5.100.2

## 5.100.1

### Patch Changes

- Updated dependencies [[`1bb0d23`](https://github.com/TanStack/query/commit/1bb0d234280fd4ae1725c439088426a20593a8df)]:
  - @tanstack/query-core@5.100.1

## 5.100.0

### Patch Changes

- Updated dependencies [[`6540a41`](https://github.com/TanStack/query/commit/6540a4126b1c087d86d64525e78f32d9920dcd31)]:
  - @tanstack/query-core@5.100.0

## 5.99.2

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-core@5.99.2

## 5.99.1

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-core@5.99.1

## 5.99.0

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-core@5.99.0

## 5.98.0

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-core@5.98.0

## 5.97.0

### Patch Changes

- Updated dependencies [[`2bfb12c`](https://github.com/TanStack/query/commit/2bfb12cc44f1d8495106136e4ddacb817135f8f9)]:
  - @tanstack/query-core@5.97.0

## 5.96.2

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-core@5.96.2

## 5.96.1

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-core@5.96.1

## 5.96.0

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-core@5.96.0

## 5.95.2

### Patch Changes

- Updated dependencies [[`cd5a35b`](https://github.com/TanStack/query/commit/cd5a35b328837781aa4f9305bb2bd7877ca934e9)]:
  - @tanstack/query-core@5.95.2

## 5.95.1

### Patch Changes

- Updated dependencies [[`1f1775c`](https://github.com/TanStack/query/commit/1f1775ca92f2b6c035682947ff3b3424804ff31a)]:
  - @tanstack/query-core@5.95.1

## 5.95.0

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-core@5.95.0

## 5.94.5

### Patch Changes

- fix(\*): resolve issue about excluded build directory ([#10312](https://github.com/TanStack/query/pull/10312))

- Updated dependencies [[`4b6536d`](https://github.com/TanStack/query/commit/4b6536dfce99036f4e37f52943c6fed3ad0e0a18)]:
  - @tanstack/query-core@5.94.5

## 5.94.4

### Patch Changes

- chore: fixed version ([#10064](https://github.com/TanStack/query/pull/10064))

- Updated dependencies [[`4c75210`](https://github.com/TanStack/query/commit/4c75210ce8235fe3d39b67e1029eff11278927cc)]:
  - @tanstack/query-core@5.94.4

## 5.91.3

### Patch Changes

- fix: stop node types from leaking into browser ([#10302](https://github.com/TanStack/query/pull/10302))

## 5.91.2

### Patch Changes

- fix(streamedQuery): maintain error state on reset refetch with initialData defined ([#10287](https://github.com/TanStack/query/pull/10287))

- Updated dependencies [[`248975e`](https://github.com/TanStack/query/commit/248975e896f585f6eaa505c796e73fcf7bfd1eec)]:
  - @tanstack/query-core@5.91.2

## 5.91.1

### Patch Changes

- fix(core): cancel paused initial fetch when last observer unsubscribes ([#10291](https://github.com/TanStack/query/pull/10291))

- Updated dependencies [[`a89aab9`](https://github.com/TanStack/query/commit/a89aab975581c25c113a26c8af486b4cafad272a)]:
  - @tanstack/query-core@5.91.1

## 5.91.0

### Minor Changes

- feat: environmentManager ([#10199](https://github.com/TanStack/query/pull/10199))

### Patch Changes

- Updated dependencies [[`6fa901b`](https://github.com/TanStack/query/commit/6fa901b97a22a80d0fca3f6ed86237ff0cbdd13b)]:
  - @tanstack/query-core@5.91.0

## 5.90.21

### Patch Changes

- refactor(react-query/useQueries): remove unreachable 'willFetch' branch in suspense promise collection ([#10082](https://github.com/TanStack/query/pull/10082))

## 5.90.20

### Patch Changes

- Updated dependencies [[`e7258c5`](https://github.com/TanStack/query/commit/e7258c5cb30cafa456cdb4e6bc75b43bf619954d)]:
  - @tanstack/query-core@5.90.20

## 5.90.19

### Patch Changes

- Updated dependencies [[`53fc74e`](https://github.com/TanStack/query/commit/53fc74ebb16730bd3317f039a69c6821386bae93)]:
  - @tanstack/query-core@5.90.19

## 5.90.18

### Patch Changes

- Updated dependencies [[`dea1614`](https://github.com/TanStack/query/commit/dea1614aaad5c572cf43cea54b64ac09dc4d5b41)]:
  - @tanstack/query-core@5.90.18

## 5.90.17

### Patch Changes

- Updated dependencies [[`269351b`](https://github.com/TanStack/query/commit/269351b8ce4b4846da3d320ac5b850ee6aada0d6)]:
  - @tanstack/query-core@5.90.17

## 5.90.16

### Patch Changes

- fix(react-query): allow retryOnMount when throwOnError is function ([#9338](https://github.com/TanStack/query/pull/9338))

- Updated dependencies [[`7f47906`](https://github.com/TanStack/query/commit/7f47906eaccc3f3aa5ce24b77a83bd7a620a237b)]:
  - @tanstack/query-core@5.90.16

## 5.90.15

### Patch Changes

- Updated dependencies [[`fccef79`](https://github.com/TanStack/query/commit/fccef797d57d4a9566517bba87c8377f363920f2)]:
  - @tanstack/query-core@5.90.15

## 5.90.14

### Patch Changes

- Updated dependencies [[`d576092`](https://github.com/TanStack/query/commit/d576092e2ece4ca3936add3eb0da5234c1d82ed4)]:
  - @tanstack/query-core@5.90.14

## 5.90.13

### Patch Changes

- Updated dependencies [[`4a0a78a`](https://github.com/TanStack/query/commit/4a0a78afbc2432f8cb6828035965853fa98c86a0)]:
  - @tanstack/query-core@5.90.13

## 5.90.12

### Patch Changes

- Updated dependencies [[`72d8ac5`](https://github.com/TanStack/query/commit/72d8ac5c592004b8f9c3ee086fcb9c3cd615ca05)]:
  - @tanstack/query-core@5.90.12

## 5.90.11

### Patch Changes

- Prevent infinite render loops when useSuspenseQueries has duplicate queryKeys ([#9886](https://github.com/TanStack/query/pull/9886))

- Updated dependencies [[`c01b150`](https://github.com/TanStack/query/commit/c01b150e3673e11d6533768529a5e6fe3ebee68c)]:
  - @tanstack/query-core@5.90.11

## 5.90.10

### Patch Changes

- Updated dependencies [[`8e2e174`](https://github.com/TanStack/query/commit/8e2e174e9fd2e7b94cd232041e49c9d014d74e26), [`eb559a6`](https://github.com/TanStack/query/commit/eb559a66dc0d77dd46435f624fa64fc068bef9ae)]:
  - @tanstack/query-core@5.90.10

## 5.90.9

### Patch Changes

- Updated dependencies [[`08b211f`](https://github.com/TanStack/query/commit/08b211f8aa475e05d2f13a36517fc556861ef962)]:
  - @tanstack/query-core@5.90.9

## 5.90.8

### Patch Changes

- Updated dependencies [[`c0ec9fe`](https://github.com/TanStack/query/commit/c0ec9fe0d1426fe3f233adda3ebf23989ffaa110)]:
  - @tanstack/query-core@5.90.8

## 5.90.7

### Patch Changes

- Updated dependencies [[`b4cd121`](https://github.com/TanStack/query/commit/b4cd121a39d07cefaa3a3411136d342cc54ce8fb)]:
  - @tanstack/query-core@5.90.7

## 5.90.6

### Patch Changes

- Updated dependencies [[`1638c02`](https://github.com/TanStack/query/commit/1638c028df55648995d04431179904371a189772)]:
  - @tanstack/query-core@5.90.6

## 5.90.5

### Patch Changes

- Updated dependencies [[`e42ddfe`](https://github.com/TanStack/query/commit/e42ddfe919f34f847ca101aeef162c69845f9a1e)]:
  - @tanstack/query-core@5.90.5

## 5.90.4

### Patch Changes

- Updated dependencies [[`20ef922`](https://github.com/TanStack/query/commit/20ef922a0a7c3aee00150bf69123c338b0922922)]:
  - @tanstack/query-core@5.90.4

## 5.90.3

### Patch Changes

- Avoid unhandled promise rejection errors during de/rehydration of pending queries. ([#9752](https://github.com/TanStack/query/pull/9752))

- Updated dependencies [[`4e1c433`](https://github.com/TanStack/query/commit/4e1c4338a72f7384600bbda99e44bc1891695df4)]:
  - @tanstack/query-core@5.90.3
