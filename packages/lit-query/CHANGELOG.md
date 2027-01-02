# @tanstack/lit-query

## 0.3.5

### Patch Changes

- [#13001](https://github.com/TanStack/query/pull/13001) [`e4629ba`](https://github.com/TanStack/query/commit/e4629ba0cceb80555f481bdacc4d5df2d6850aa2) - fix(types): propagate generic type parameters to the `useMutationState` select callback, and default the `error` type to `Error | null` instead of `unknown`

- [#12854](https://github.com/TanStack/query/pull/12854) [`aaaedb6`](https://github.com/TanStack/query/commit/aaaedb65d387420d4f758123007e89b348e78f0f) - Resolve the `QueryClient` from `QueryClientProvider` before the host's first render so `createQueryController` and `createInfiniteQueryController` render `initialData` immediately, type `data` as never `undefined` in the `createQueryController` result when `initialData` is defined, and reject `infiniteQueryOptions` output, as `useQuery` does in React.
- Updated dependencies [[`490a3cd`](https://github.com/TanStack/query/commit/490a3cd6f0808079aec7768a63e6f32e6006815d), [`e322467`](https://github.com/TanStack/query/commit/e322467f80117f0e69176c662f7a79d5297b78f7)]:
  - @tanstack/query-core@5.109.1

## 0.3.4

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-core@5.109.0

## 0.3.3

### Patch Changes

- Updated dependencies [[`0e6b624`](https://github.com/TanStack/query/commit/0e6b6246e72db1f9e5dad11f49234c5c85bb103a), [`afb2305`](https://github.com/TanStack/query/commit/afb2305b6c06855f89e4affd9fc30579e4d2369a), [`0de1673`](https://github.com/TanStack/query/commit/0de1673499a2cfa7e58b3c18a426cb768432dce0)]:
  - @tanstack/query-core@5.108.11

## 0.3.2

### Patch Changes

- Updated dependencies [[`9e333de`](https://github.com/TanStack/query/commit/9e333de0cdb0847c0ae731dfa15a759dea2eb3d2), [`0caf457`](https://github.com/TanStack/query/commit/0caf457f1009165a959c63e1aa92bc7f80fb2c00)]:
  - @tanstack/query-core@5.108.10

## 0.3.1

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-core@5.108.9

## 0.3.0

### Minor Changes

- [#12861](https://github.com/TanStack/query/pull/12861) [`9feec3a`](https://github.com/TanStack/query/commit/9feec3a19124a155af548db2e2c7f7499197d8fc) - Add render method to controllers based on Tasks API

### Patch Changes

- [#12839](https://github.com/TanStack/query/pull/12839) [`3dfcf36`](https://github.com/TanStack/query/commit/3dfcf36b669dd86f6591a2947a60f137cc885d56) - Add `mutationOptions` overloads for options with and without a `mutationKey`, so options without a `mutationKey` can no longer be passed as filters to `useIsMutating`, `useMutationState` or `queryClient.isMutating`, where they would match every mutation.
- Updated dependencies []:
  - @tanstack/query-core@5.108.8

## 0.2.47

### Patch Changes

- Updated dependencies [[`ff9d9f9`](https://github.com/TanStack/query/commit/ff9d9f96dd6b5ea2605d26b087a55d602823f003)]:
  - @tanstack/query-core@5.108.7

## 0.2.46

### Patch Changes

- Updated dependencies [[`1961863`](https://github.com/TanStack/query/commit/196186315e6df976e4e4b532b9598372faab8f09)]:
  - @tanstack/query-core@5.108.6

## 0.2.45

### Patch Changes

- Updated dependencies [[`c7a77c6`](https://github.com/TanStack/query/commit/c7a77c62393d1287326cf2302443094d02805453), [`331f45a`](https://github.com/TanStack/query/commit/331f45a2dedc8d9ba3661e86bacf86cf518facee), [`bee5eb0`](https://github.com/TanStack/query/commit/bee5eb04c355f623b8b66986cf4eace737567249)]:
  - @tanstack/query-core@5.108.5

## 0.2.44

### Patch Changes

- Updated dependencies [[`89bb082`](https://github.com/TanStack/query/commit/89bb0820d8cf4b0ffd4819af6534c8c4057607db)]:
  - @tanstack/query-core@5.108.4

## 0.2.43

### Patch Changes

- Updated dependencies [[`7843249`](https://github.com/TanStack/query/commit/78432497d348ca7977c6700a5b0339591bbf8bfe), [`6b849cf`](https://github.com/TanStack/query/commit/6b849cff275dfa1a39d9fd56a47804fbcacdadd0), [`08de6c5`](https://github.com/TanStack/query/commit/08de6c5a88234dc37cd06362e4e23feca3930428), [`0538c98`](https://github.com/TanStack/query/commit/0538c98330f0a78c2d01d7fbc009275aa7215a47), [`3e36f30`](https://github.com/TanStack/query/commit/3e36f30e00530f9dffead1d6fe75c3c49fc9217c), [`a1e2497`](https://github.com/TanStack/query/commit/a1e24973a8d4e540b7f6f48bc9b33131cbe6dc77)]:
  - @tanstack/query-core@5.108.3

## 0.2.42

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-core@5.108.2

## 0.2.41

### Patch Changes

- Updated dependencies [[`0cf8f49`](https://github.com/TanStack/query/commit/0cf8f49e8f9cf24a8c6a7f17efb7cf4d91ea8f01)]:
  - @tanstack/query-core@5.108.1

## 0.2.40

### Patch Changes

- Updated dependencies [[`5fc9a3e`](https://github.com/TanStack/query/commit/5fc9a3e9a8768eb3bc23da4ae903c966423a2286)]:
  - @tanstack/query-core@5.108.0

## 0.2.39

### Patch Changes

- Updated dependencies [[`b160291`](https://github.com/TanStack/query/commit/b160291d135f82ec650cc12365b53d567cac94fb)]:
  - @tanstack/query-core@5.107.2

## 0.2.38

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-core@5.107.1

## 0.2.37

### Patch Changes

- Updated dependencies [[`b6add89`](https://github.com/TanStack/query/commit/b6add891c1b846c1f276a4c0110edb58b62defaa)]:
  - @tanstack/query-core@5.107.0

## 0.2.36

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-core@5.106.1

## 0.2.35

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-core@5.106.0

## 0.2.34

### Patch Changes

- Updated dependencies [[`3f4de1b`](https://github.com/TanStack/query/commit/3f4de1b40cce4314f7572b515ad8fd26dd85fe04), [`969e580`](https://github.com/TanStack/query/commit/969e58019bf650fb17c273fddd0e8d2adf56d4d9)]:
  - @tanstack/query-core@5.105.3

## 0.2.33

### Patch Changes

- [#12480](https://github.com/TanStack/query/pull/12480) [`8d0dc27`](https://github.com/TanStack/query/commit/8d0dc278a728a97eb677b6f2baf37d1677c2edc1) - Exclude `status` from the filters accepted by `QueryClient.isMutating`, `useIsMutating`, and `injectIsMutating`. These APIs always count mutations with `status: 'pending'`.
- Updated dependencies [[`2ee2fd9`](https://github.com/TanStack/query/commit/2ee2fd935acd88532255947c4b5e29baffd21ce8), [`8d0dc27`](https://github.com/TanStack/query/commit/8d0dc278a728a97eb677b6f2baf37d1677c2edc1), [`e69cac6`](https://github.com/TanStack/query/commit/e69cac69d99cc3c4f6f32b2ad8aad53da83b4a72), [`f2215d2`](https://github.com/TanStack/query/commit/f2215d25945e6461252b7c32bf822f31239e507e), [`86e7957`](https://github.com/TanStack/query/commit/86e79571fd45f29ab7d172102fdd718d3b8bde69), [`b6576b3`](https://github.com/TanStack/query/commit/b6576b388f2784839081358fa82744b0aacdeecd), [`af0e0ef`](https://github.com/TanStack/query/commit/af0e0ef5fc04e9d232fdc3aebd24ffe528b256d7), [`05d9b6a`](https://github.com/TanStack/query/commit/05d9b6a40b9d4ac49943e9d881789e098db5bdfa)]:
  - @tanstack/query-core@5.105.2

## 0.2.32

### Patch Changes

- [#12189](https://github.com/TanStack/query/pull/12189) [`5c5c11c`](https://github.com/TanStack/query/commit/5c5c11c6e729160a856a327af64fe08467cf80f2) - fix(lit-query/package.json): remove '@tanstack/query-core' from 'peerDependencies' and move 'lit' to 'devDependencies'

- [#12390](https://github.com/TanStack/query/pull/12390) [`18e54bf`](https://github.com/TanStack/query/commit/18e54bfac3dc3756afdb8840418d831c61bc15bf) - Exclude `fetchStatus` from the filters accepted by `QueryClient.isFetching`, `useIsFetching`, and `injectIsFetching`. These APIs always count queries with `fetchStatus: 'fetching'`.
- Updated dependencies [[`6f8a48d`](https://github.com/TanStack/query/commit/6f8a48d543b499b6d9b0e95050c28183c8c18ae0), [`18e54bf`](https://github.com/TanStack/query/commit/18e54bfac3dc3756afdb8840418d831c61bc15bf)]:
  - @tanstack/query-core@5.105.1

## 0.2.31

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-core@5.105.0

## 0.2.30

### Patch Changes

- Updated dependencies [[`f608f93`](https://github.com/TanStack/query/commit/f608f933a36da30670082e90d0a56b2569290563)]:
  - @tanstack/query-core@5.104.5

## 0.2.29

### Patch Changes

- Updated dependencies [[`1fee044`](https://github.com/TanStack/query/commit/1fee0443dbeb346b8401557ca286a66cdec7ad71), [`fce89dd`](https://github.com/TanStack/query/commit/fce89ddf7a35b14252096ff64a1217efd81b415c)]:
  - @tanstack/query-core@5.104.4

## 0.2.28

### Patch Changes

- Updated dependencies [[`0f15bc9`](https://github.com/TanStack/query/commit/0f15bc925db5813be6a17527988ec7d7b3c8cfc0)]:
  - @tanstack/query-core@5.104.3

## 0.2.27

### Patch Changes

- Updated dependencies [[`03e8c39`](https://github.com/TanStack/query/commit/03e8c3955ddbf20f0a07b79982b52dfad8df5323)]:
  - @tanstack/query-core@5.104.2

## 0.2.26

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-core@5.104.1

## 0.2.25

### Patch Changes

- Updated dependencies [[`5279b05`](https://github.com/TanStack/query/commit/5279b05211223dd719803ca22a9d1fa46c98638e)]:
  - @tanstack/query-core@5.104.0

## 0.2.24

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-core@5.103.3

## 0.2.23

### Patch Changes

- Updated dependencies [[`8a28904`](https://github.com/TanStack/query/commit/8a28904aaccb6bc26398b751400a181c0f6d7f0e)]:
  - @tanstack/query-core@5.103.2

## 0.2.22

### Patch Changes

- Updated dependencies [[`8330b2f`](https://github.com/TanStack/query/commit/8330b2f2d431f226d7bb95eb727c637be9d4c6d8), [`3212966`](https://github.com/TanStack/query/commit/3212966a3681e02d14eb79e9cce0d3265b046877)]:
  - @tanstack/query-core@5.103.1

## 0.2.21

### Patch Changes

- Updated dependencies [[`e57f816`](https://github.com/TanStack/query/commit/e57f8163b18ab3abfe52ad69cdbdda4d31453393), [`fdae2ce`](https://github.com/TanStack/query/commit/fdae2ce4e5382af7326c7c38ce5d5a12751ada12), [`a1119e5`](https://github.com/TanStack/query/commit/a1119e5a3ffa52534de7390f17c7183d17658051), [`cbf77bf`](https://github.com/TanStack/query/commit/cbf77bf8e1a9ce09caef0cdd9a8ed10fef57edf0)]:
  - @tanstack/query-core@5.103.0

## 0.2.20

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-core@5.102.8

## 0.2.19

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-core@5.102.7

## 0.2.18

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-core@5.102.6

## 0.2.17

### Patch Changes

- Updated dependencies [[`578e5c2`](https://github.com/TanStack/query/commit/578e5c26e8ebd0d7351b4b8e2bafba695e672b8d)]:
  - @tanstack/query-core@5.102.5

## 0.2.16

### Patch Changes

- Updated dependencies [[`a05df6a`](https://github.com/TanStack/query/commit/a05df6aefb0e2489ec2c879ae16e2ee7cb3123ec)]:
  - @tanstack/query-core@5.102.4

## 0.2.15

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-core@5.102.3

## 0.2.14

### Patch Changes

- Updated dependencies [[`80fbf73`](https://github.com/TanStack/query/commit/80fbf73e77892d702c107e14a84c219a8ed825dc)]:
  - @tanstack/query-core@5.102.2

## 0.2.13

### Patch Changes

- Updated dependencies [[`134890d`](https://github.com/TanStack/query/commit/134890dbdc60e4fb0313e44b512d29284ca82f96)]:
  - @tanstack/query-core@5.102.1

## 0.2.12

### Patch Changes

- [#10943](https://github.com/TanStack/query/pull/10943) [`64a8035`](https://github.com/TanStack/query/commit/64a8035303a7d979d54d9fff9220904f218246c7) - fix(lit-query): migrate to the standard tsdown build so the `build` output is cached by nx and `test:build` passes

- [#8737](https://github.com/TanStack/query/pull/8737) [`2215bb0`](https://github.com/TanStack/query/commit/2215bb031139cdc8a84751b37a485c38ca9d2b6e) - fix: make mutation variables optional when `undefined extends TVariables`

- [#11221](https://github.com/TanStack/query/pull/11221) [`1ef4208`](https://github.com/TanStack/query/commit/1ef42087c9a266c2137d2ef645cbcc662f60ac93) - Remove experimental render-time prefetching and the `promise` property from query results.

- [#11146](https://github.com/TanStack/query/pull/11146) [`5633820`](https://github.com/TanStack/query/commit/563382018149c2f0994551ac383eb4531062227c) - Brand the `queryKey` returned by `infiniteQueryOptions` with `DataTag` so `getQueryData` and `setQueryData` infer `InfiniteData` instead of `unknown`.

- Updated dependencies [[`34f7cee`](https://github.com/TanStack/query/commit/34f7ceed09c10e4a3aa2df31a106ddf02ec4e787), [`b4368c4`](https://github.com/TanStack/query/commit/b4368c43792349f6c29d1fb41f7ee1ef3a8bdd2c), [`5bb089d`](https://github.com/TanStack/query/commit/5bb089d153d33933983b7ea80f8d69b51d423698), [`ba4650c`](https://github.com/TanStack/query/commit/ba4650c05e61e33c609e051b948c9f7d31ce70d1), [`294d4e6`](https://github.com/TanStack/query/commit/294d4e62c4f7d674574a4903eef2a1bc3dd1413b), [`1f631b3`](https://github.com/TanStack/query/commit/1f631b3604aab6567fb3f6c90646a5a304641546), [`01a02bf`](https://github.com/TanStack/query/commit/01a02bfad32f9efbc17796be31d6399f1197a655), [`18c1c1e`](https://github.com/TanStack/query/commit/18c1c1ef94883e781ad36d36f9ea4a043ce4260b), [`5448063`](https://github.com/TanStack/query/commit/5448063f828d2270dccd41ae375e1afde35e91f2), [`2215bb0`](https://github.com/TanStack/query/commit/2215bb031139cdc8a84751b37a485c38ca9d2b6e), [`1ef4208`](https://github.com/TanStack/query/commit/1ef42087c9a266c2137d2ef645cbcc662f60ac93), [`5981771`](https://github.com/TanStack/query/commit/5981771abec9330b344a2617543eb05ba7c99e24), [`4a9bef6`](https://github.com/TanStack/query/commit/4a9bef6cf19b1cd6b014032d696129f12a848185), [`bef4bc7`](https://github.com/TanStack/query/commit/bef4bc780ce7cca32b7e3dea85f77d92f82a62a2), [`9656dc4`](https://github.com/TanStack/query/commit/9656dc4e5fef5f8c502579b52459f9e8c72e787c), [`326aaf1`](https://github.com/TanStack/query/commit/326aaf1333e5d9cbc46569c53f218d31684162d2), [`3e83601`](https://github.com/TanStack/query/commit/3e836010032c2586e9f1c66a271fa9114a6401f9), [`c6fc17c`](https://github.com/TanStack/query/commit/c6fc17cfad6e452261c585fabfb8c210e60531ed)]:
  - @tanstack/query-core@5.102.0

## 0.2.11

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-core@5.101.4

## 0.2.10

### Patch Changes

- Updated dependencies [[`7e3c822`](https://github.com/TanStack/query/commit/7e3c822a10896f41a8f1031c16b85096277af677)]:
  - @tanstack/query-core@5.101.3

## 0.2.9

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-core@5.101.2

## 0.2.8

### Patch Changes

- Updated dependencies [[`9eff92e`](https://github.com/TanStack/query/commit/9eff92ed86e284ec0125b3a3539d028688235bd1)]:
  - @tanstack/query-core@5.101.1

## 0.2.7

### Patch Changes

- [#10789](https://github.com/TanStack/query/pull/10789) [`3023dad`](https://github.com/TanStack/query/commit/3023dadec37ce74d4fbeb28f94adebacc6d43d60) - Fix redundant Lit host updates for function-backed query options, mutation state selectors, and tracked query result reads.

- Updated dependencies []:
  - @tanstack/query-core@5.101.0

## 0.2.6

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-core@5.100.14

## 0.2.5

### Patch Changes

- Updated dependencies [[`d423168`](https://github.com/TanStack/query/commit/d423168f6261a5cb3d353e53b27c8150cc271151)]:
  - @tanstack/query-core@5.100.13

## 0.2.4

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-core@5.100.12

## 0.2.3

### Patch Changes

- Avoid scheduling redundant host updates when accessor function options resolve to an unchanged query result. ([#10716](https://github.com/TanStack/query/pull/10716))

## 0.2.2

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-core@5.100.11

## 0.2.1

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-core@5.100.10

## 0.2.0

### Minor Changes

- Add initial @tanstack/lit-query package ([#10652](https://github.com/TanStack/query/pull/10652))
