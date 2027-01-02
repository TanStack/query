# @tanstack/query-devtools

## 5.109.1

### Patch Changes

- [#13016](https://github.com/TanStack/query/pull/13016) [`3412fe3`](https://github.com/TanStack/query/commit/3412fe3f76f9b7915cf3477427fd3e3f4b059e13) - refactor(query-devtools): render the sort options with 'For'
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

- [#12885](https://github.com/TanStack/query/pull/12885) [`af5dcd5`](https://github.com/TanStack/query/commit/af5dcd523398cc7dafa16a0fb3ca039fe2df41d3) - Raise the `solid-js` range to `^1.9.21`, which is published with npm provenance, so installs that use pnpm's `trustPolicy: no-downgrade` no longer resolve the rejected `1.9.20`.
- Updated dependencies [[`9e333de`](https://github.com/TanStack/query/commit/9e333de0cdb0847c0ae731dfa15a759dea2eb3d2), [`0caf457`](https://github.com/TanStack/query/commit/0caf457f1009165a959c63e1aa92bc7f80fb2c00)]:
  - @tanstack/query-core@5.108.10

## 5.108.9

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-core@5.108.9

## 5.108.8

### Patch Changes

- [#12803](https://github.com/TanStack/query/pull/12803) [`95d6c5e`](https://github.com/TanStack/query/commit/95d6c5ed5ab0ba2971ab92848be6669d148cdd3e) - Apply the query details actions and data explorer edits to the current `QueryClient` after the devtools client changes, instead of the client the details were opened with.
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

- [#12699](https://github.com/TanStack/query/pull/12699) [`18b1ade`](https://github.com/TanStack/query/commit/18b1aded329058c074cda6b1c1a08aba73fdc914) - fix(query-devtools): wrap query cache clear in 'batch' to update the list once instead of once per removed query

- [#12706](https://github.com/TanStack/query/pull/12706) [`72bd512`](https://github.com/TanStack/query/commit/72bd5125b12707d4d1061ec06c66fb4576f2e08e) - fix(query-devtools): coalesce query and mutation cache events per microtask so 'clear' and 'removeQueries' update the lists once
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

- [#12629](https://github.com/TanStack/query/pull/12629) [`f7abc93`](https://github.com/TanStack/query/commit/f7abc938a8a7fe801d78f4cfdb98d65422f276b2) - The picture-in-picture window no longer clears its document with `innerHTML`, which pages that enforce Trusted Types block.

- [#12628](https://github.com/TanStack/query/pull/12628) [`80d6c41`](https://github.com/TanStack/query/commit/80d6c41fb8ee27db069874d1be75646bf48a64b0) - The devtools no longer use goober. Their styles are a static stylesheet adopted into the document or shadow root the devtools render in, instead of a `<style>` element in `<head>`. This means:

  - The devtools are styled on pages with a Content Security Policy that blocks inline `<style>` elements. `styleNonce` is no longer needed and is deprecated.
  - Devtools rendered inside a shadow root are styled without passing `shadowDOMTarget`.
  - With `shadowDOMTarget`, the settings menu is styled.
  - The picture-in-picture window gets all styles, including ones the devtools use only after it opened.
  - The devtools no longer write to the shared `#_goober` style element or set `window.__nonce__`.
  - Browsers without adoptable stylesheets (before Safari 16.4 and Firefox 101) show the devtools unstyled.

- [#12643](https://github.com/TanStack/query/pull/12643) [`fd62c95`](https://github.com/TanStack/query/commit/fd62c9583ec0e1fe65ae56542876f47184534930) - Add a `trustedTypesPolicy` option, so the devtools render on pages that enforce `require-trusted-types-for 'script'`.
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

### Minor Changes

- [#12538](https://github.com/TanStack/query/pull/12538) [`a4d72f7`](https://github.com/TanStack/query/commit/a4d72f75c1c7a59e39aaf4f776f540c3814e46f7) - feat(query-devtools): add a filter scope toggle to filter queries and mutations by key, data (mutation variables or data), or both. Data and All scopes initialize explorer searches with the filter. Mutation explorers initialize searches only for matching variables or data, and filtering refreshes when mutation variables change in place.

### Patch Changes

- Updated dependencies [[`b6add89`](https://github.com/TanStack/query/commit/b6add891c1b846c1f276a4c0110edb58b62defaa)]:
  - @tanstack/query-core@5.107.0

## 5.106.1

### Patch Changes

- [#12528](https://github.com/TanStack/query/pull/12528) [`c4ed956`](https://github.com/TanStack/query/commit/c4ed956bb97e381a2875e59f134bb99eecb92a02) - fix({query,react-query,preact-query}-devtools): always render the devtools left-to-right regardless of the page direction or browser language
- Updated dependencies []:
  - @tanstack/query-core@5.106.1

## 5.106.0

### Minor Changes

- [#12522](https://github.com/TanStack/query/pull/12522) [`f69b28a`](https://github.com/TanStack/query/commit/f69b28a1dd2a2b4ca9b8f9117e0f60cc70443775) - Add search for nested property names and values in the query and mutation Data Explorer, with highlighted matches and automatic expansion.

### Patch Changes

- [#12499](https://github.com/TanStack/query/pull/12499) [`46d0477`](https://github.com/TanStack/query/commit/46d0477df2311d496cca006eb5ec885c024875a1) - Let inline devtools panels fill their container height while keeping a 500px default height when the container has no set height.

- [#12517](https://github.com/TanStack/query/pull/12517) [`1176d37`](https://github.com/TanStack/query/commit/1176d373d161e0acca98d00244203778ff99c4fb) - chore(query-devtools/tsdown.config): add '@refresh skip' banner so the app's 'solid-refresh' does not wrap the bundled Solid runtime

- [#12502](https://github.com/TanStack/query/pull/12502) [`254350f`](https://github.com/TanStack/query/commit/254350f9cba47fd87304e057fac1a314093423f0) - Virtualize query and mutation lists to keep large caches responsive, and reduce repeated cache scans.
- Updated dependencies []:
  - @tanstack/query-core@5.106.0

## 5.105.3

### Patch Changes

- Updated dependencies [[`3f4de1b`](https://github.com/TanStack/query/commit/3f4de1b40cce4314f7572b515ad8fd26dd85fe04), [`969e580`](https://github.com/TanStack/query/commit/969e58019bf650fb17c273fddd0e8d2adf56d4d9)]:
  - @tanstack/query-core@5.105.3

## 5.105.2

### Patch Changes

- Updated dependencies [[`2ee2fd9`](https://github.com/TanStack/query/commit/2ee2fd935acd88532255947c4b5e29baffd21ce8), [`8d0dc27`](https://github.com/TanStack/query/commit/8d0dc278a728a97eb677b6f2baf37d1677c2edc1), [`e69cac6`](https://github.com/TanStack/query/commit/e69cac69d99cc3c4f6f32b2ad8aad53da83b4a72), [`f2215d2`](https://github.com/TanStack/query/commit/f2215d25945e6461252b7c32bf822f31239e507e), [`86e7957`](https://github.com/TanStack/query/commit/86e79571fd45f29ab7d172102fdd718d3b8bde69), [`b6576b3`](https://github.com/TanStack/query/commit/b6576b388f2784839081358fa82744b0aacdeecd), [`af0e0ef`](https://github.com/TanStack/query/commit/af0e0ef5fc04e9d232fdc3aebd24ffe528b256d7), [`05d9b6a`](https://github.com/TanStack/query/commit/05d9b6a40b9d4ac49943e9d881789e098db5bdfa)]:
  - @tanstack/query-core@5.105.2

## 5.105.1

### Patch Changes

- Updated dependencies [[`6f8a48d`](https://github.com/TanStack/query/commit/6f8a48d543b499b6d9b0e95050c28183c8c18ae0), [`18e54bf`](https://github.com/TanStack/query/commit/18e54bfac3dc3756afdb8840418d831c61bc15bf)]:
  - @tanstack/query-core@5.105.1

## 5.105.0

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-core@5.105.0

## 5.104.5

### Patch Changes

- Updated dependencies [[`f608f93`](https://github.com/TanStack/query/commit/f608f933a36da30670082e90d0a56b2569290563)]:
  - @tanstack/query-core@5.104.5

## 5.104.4

### Patch Changes

- [#11983](https://github.com/TanStack/query/pull/11983) [`c8f5eac`](https://github.com/TanStack/query/commit/c8f5eac9df24c3cf987dc23865493ebd0d346caa) - fix(query-devtools): expose the pressed state of the boolean "Toggle value" button to assistive technologies

- [#11638](https://github.com/TanStack/query/pull/11638) [`b61abc2`](https://github.com/TanStack/query/commit/b61abc2033f9e2fbf24d6753baedeaa74b2f1c17) - fix(query-devtools/Devtools): apply the 'hideDisabledQueries' prop to the query list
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

- [#11799](https://github.com/TanStack/query/pull/11799) [`ec060b6`](https://github.com/TanStack/query/commit/ec060b6f74b2e51f4b0c78932beec656ef6f6878) - Isolate the signals and subscriptions used across the DevTools context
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

- [#11648](https://github.com/TanStack/query/pull/11648) [`d86ac36`](https://github.com/TanStack/query/commit/d86ac36663e3757a0ad35b5ead5f1d25dfb1b15d) - chore: update dependencies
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

- [#11501](https://github.com/TanStack/query/pull/11501) [`9567367`](https://github.com/TanStack/query/commit/9567367dd916fda01fc0d491348827225a011c49) - Declare dependencies used by the published devtools source and type declarations so they resolve with strict package managers. Keep runtime dependencies bundled in the compiled devtools.

  Declare the React types used by React Query Devtools as a peer dependency, compatible with React 18 and 19.

- Updated dependencies [[`e57f816`](https://github.com/TanStack/query/commit/e57f8163b18ab3abfe52ad69cdbdda4d31453393), [`fdae2ce`](https://github.com/TanStack/query/commit/fdae2ce4e5382af7326c7c38ce5d5a12751ada12), [`a1119e5`](https://github.com/TanStack/query/commit/a1119e5a3ffa52534de7390f17c7183d17658051), [`cbf77bf`](https://github.com/TanStack/query/commit/cbf77bf8e1a9ce09caef0cdd9a8ed10fef57edf0)]:
  - @tanstack/query-core@5.103.0

## 5.102.8

## 5.102.7

## 5.102.6

## 5.102.5

### Patch Changes

- [#11300](https://github.com/TanStack/query/pull/11300) [`ef1eff1`](https://github.com/TanStack/query/commit/ef1eff1b62a657d6ff6f2af819c1cb8b73ad2af5) - Remove an unintended `solid-js` import from the generated declaration files.

## 5.102.4

## 5.102.3

## 5.102.2

## 5.102.1

## 5.102.0

## 5.101.4

## 5.101.3

## 5.101.2

### Patch Changes

- [#10813](https://github.com/TanStack/query/pull/10813) [`f5bf180`](https://github.com/TanStack/query/commit/f5bf180d933d8b8d9d9e7b845e55b26a3a413b07) - fix(query-devtools/PiPContext): reset 'pip_open' in 'localStore' from 'closePipWindow' so the auto-open createEffect does not reopen the window after a programmatic close

- [#10812](https://github.com/TanStack/query/pull/10812) [`25cdd97`](https://github.com/TanStack/query/commit/25cdd975fed4703d2ca5b600ca5ccd2b600b3dd8) - fix(query-devtools/utils): make 'last updated' sort return 0 for queries with equal 'dataUpdatedAt' to follow the standard comparator contract

- [#10815](https://github.com/TanStack/query/pull/10815) [`ecd89c8`](https://github.com/TanStack/query/commit/ecd89c8faf7acc226f00633ea3a761d3ab842c1d) - fix(query-devtools/utils): scope the 'setupStyleSheet' dedup check to the target so a 'shadowDOMTarget' still receives its own '#\_goober' style tag when 'document.head' already has one

- [#10811](https://github.com/TanStack/query/pull/10811) [`01c7634`](https://github.com/TanStack/query/commit/01c763444e3cf3dfa9744f13911aa1533cac3c29) - fix(query-devtools/Devtools): correct the Theme sub-trigger className from 'position' to 'theme'

- [#10736](https://github.com/TanStack/query/pull/10736) [`49012db`](https://github.com/TanStack/query/commit/49012dbd5192dfe483d3b108b72ffaa7f2849e0f) - `setupStyleSheet` now sets `window.__nonce__` when a `styleNonce` is provided.

  The devtools use [goober](https://goober.js.org/) for CSS-in-JS, which reads `window.__nonce__` every time it creates or accesses its style element. Without this, goober overwrote the nonce with `undefined`, causing CSP violations even when `styleNonce` was correctly passed to `<ReactQueryDevtools>`.

## 5.101.1

## 5.101.0

### Patch Changes

- [#10772](https://github.com/TanStack/query/pull/10772) [`3042860`](https://github.com/TanStack/query/commit/3042860e3c8731c94ca4dec0e277e415d0484fce) - Avoid crashing devtools query rows when a cached query state is temporarily unavailable.

- [#10750](https://github.com/TanStack/query/pull/10750) [`e631dc3`](https://github.com/TanStack/query/commit/e631dc3fa17bff71f413246b7a770a730016d346) - Resolve devtools query rows from their stable query hash so mutated object query keys do not break row rendering.

## 5.100.14

## 5.100.13

## 5.100.12

## 5.100.11

## 5.100.10

### Patch Changes

- fix(query-devtools): remove experimentalDts to prevent solid-js type leak ([#10694](https://github.com/TanStack/query/pull/10694))

## 5.100.9

### Patch Changes

- Update the devtools panel `setOnClose` callback type to return `void`. ([#10607](https://github.com/TanStack/query/pull/10607))

## 5.100.8

## 5.100.7

## 5.100.6

## 5.100.5

## 5.100.4

### Patch Changes

- fix(devtools): change onClose callback type from () => unknown to () => void ([#10118](https://github.com/TanStack/query/pull/10118))

## 5.100.3

## 5.100.2

## 5.100.1

## 5.100.0

## 5.99.2

## 5.99.1

## 5.99.0

## 5.98.0

## 5.97.0

## 5.96.2

## 5.96.1

## 5.96.0

## 5.95.2

## 5.95.1

## 5.95.0

## 5.94.5

### Patch Changes

- fix(\*): resolve issue about excluded build directory ([#10312](https://github.com/TanStack/query/pull/10312))

## 5.94.4

### Patch Changes

- chore: fixed version ([#10064](https://github.com/TanStack/query/pull/10064))

## 5.93.0

### Minor Changes

- Set data to undefined on Trigger Error ([#10072](https://github.com/TanStack/query/pull/10072))

## 5.92.0

### Minor Changes

- improve a11y around screenreader + resizing ([#9961](https://github.com/TanStack/query/pull/9961))

### Patch Changes

- fix(devtools): handle PiP open failures by resetting persisted state ([#9983](https://github.com/TanStack/query/pull/9983))

## 5.91.1

### Patch Changes

- improves accessibility of devtools ([#9806](https://github.com/TanStack/query/pull/9806))

## 5.91.0

### Minor Changes

- feat(devtools): allow passing a theme via prop ([#9887](https://github.com/TanStack/query/pull/9887))
