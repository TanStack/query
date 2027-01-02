# @tanstack/preact-query-devtools

## 5.109.1

### Patch Changes

- Updated dependencies [[`3412fe3`](https://github.com/TanStack/query/commit/3412fe3f76f9b7915cf3477427fd3e3f4b059e13)]:
  - @tanstack/query-devtools@5.109.1
  - @tanstack/preact-query@5.109.1

## 5.109.0

### Patch Changes

- Updated dependencies []:
  - @tanstack/preact-query@5.109.0
  - @tanstack/query-devtools@5.109.0

## 5.108.11

### Patch Changes

- Updated dependencies [[`1265af9`](https://github.com/TanStack/query/commit/1265af9d9d14de2b93be35893e84ebfb57259e7a)]:
  - @tanstack/preact-query@5.108.11
  - @tanstack/query-devtools@5.108.11

## 5.108.10

### Patch Changes

- Updated dependencies [[`af5dcd5`](https://github.com/TanStack/query/commit/af5dcd523398cc7dafa16a0fb3ca039fe2df41d3)]:
  - @tanstack/query-devtools@5.108.10
  - @tanstack/preact-query@5.108.10

## 5.108.9

### Patch Changes

- Updated dependencies [[`cd5a8ff`](https://github.com/TanStack/query/commit/cd5a8ff455e4e01c85eca127f047072a5ed5fb2e)]:
  - @tanstack/preact-query@5.108.9
  - @tanstack/query-devtools@5.108.9

## 5.108.8

### Patch Changes

- [#12829](https://github.com/TanStack/query/pull/12829) [`8ad8640`](https://github.com/TanStack/query/commit/8ad8640617b67ecc0b7a4786683dbc9bf31c2d94) - Reset the devtools to the default `buttonPosition` and `position` when those props are removed after mount, as the Vue, Angular and Svelte devtools do, instead of keeping the removed values.
- Updated dependencies [[`95d6c5e`](https://github.com/TanStack/query/commit/95d6c5ed5ab0ba2971ab92848be6669d148cdd3e), [`4694105`](https://github.com/TanStack/query/commit/4694105592e18ec96307e73e90f49e90f491aea3)]:
  - @tanstack/query-devtools@5.108.8
  - @tanstack/preact-query@5.108.8

## 5.108.7

### Patch Changes

- Updated dependencies []:
  - @tanstack/preact-query@5.108.7
  - @tanstack/query-devtools@5.108.7

## 5.108.6

### Patch Changes

- Updated dependencies []:
  - @tanstack/preact-query@5.108.6
  - @tanstack/query-devtools@5.108.6

## 5.108.5

### Patch Changes

- Updated dependencies [[`18b1ade`](https://github.com/TanStack/query/commit/18b1aded329058c074cda6b1c1a08aba73fdc914), [`c7a77c6`](https://github.com/TanStack/query/commit/c7a77c62393d1287326cf2302443094d02805453), [`72bd512`](https://github.com/TanStack/query/commit/72bd5125b12707d4d1061ec06c66fb4576f2e08e)]:
  - @tanstack/query-devtools@5.108.5
  - @tanstack/preact-query@5.108.5

## 5.108.4

### Patch Changes

- Updated dependencies []:
  - @tanstack/preact-query@5.108.4
  - @tanstack/query-devtools@5.108.4

## 5.108.3

### Patch Changes

- Updated dependencies []:
  - @tanstack/preact-query@5.108.3
  - @tanstack/query-devtools@5.108.3

## 5.108.2

### Patch Changes

- [#12628](https://github.com/TanStack/query/pull/12628) [`80d6c41`](https://github.com/TanStack/query/commit/80d6c41fb8ee27db069874d1be75646bf48a64b0) - The devtools no longer use goober. Their styles are a static stylesheet adopted into the document or shadow root the devtools render in, instead of a `<style>` element in `<head>`. This means:

  - The devtools are styled on pages with a Content Security Policy that blocks inline `<style>` elements. `styleNonce` is no longer needed and is deprecated.
  - Devtools rendered inside a shadow root are styled without passing `shadowDOMTarget`.
  - With `shadowDOMTarget`, the settings menu is styled.
  - The picture-in-picture window gets all styles, including ones the devtools use only after it opened.
  - The devtools no longer write to the shared `#_goober` style element or set `window.__nonce__`.
  - Browsers without adoptable stylesheets (before Safari 16.4 and Firefox 101) show the devtools unstyled.

- [#12643](https://github.com/TanStack/query/pull/12643) [`fd62c95`](https://github.com/TanStack/query/commit/fd62c9583ec0e1fe65ae56542876f47184534930) - Add a `trustedTypesPolicy` option, so the devtools render on pages that enforce `require-trusted-types-for 'script'`.
- Updated dependencies [[`f7abc93`](https://github.com/TanStack/query/commit/f7abc938a8a7fe801d78f4cfdb98d65422f276b2), [`80d6c41`](https://github.com/TanStack/query/commit/80d6c41fb8ee27db069874d1be75646bf48a64b0), [`fd62c95`](https://github.com/TanStack/query/commit/fd62c9583ec0e1fe65ae56542876f47184534930)]:
  - @tanstack/query-devtools@5.108.2
  - @tanstack/preact-query@5.108.2

## 5.108.1

### Patch Changes

- Updated dependencies []:
  - @tanstack/preact-query@5.108.1
  - @tanstack/query-devtools@5.108.1

## 5.108.0

### Patch Changes

- Updated dependencies []:
  - @tanstack/preact-query@5.108.0
  - @tanstack/query-devtools@5.108.0

## 5.107.2

### Patch Changes

- Updated dependencies [[`b160291`](https://github.com/TanStack/query/commit/b160291d135f82ec650cc12365b53d567cac94fb)]:
  - @tanstack/query-devtools@5.107.2
  - @tanstack/preact-query@5.107.2

## 5.107.1

### Patch Changes

- Updated dependencies []:
  - @tanstack/preact-query@5.107.1
  - @tanstack/query-devtools@5.107.1

## 5.107.0

### Patch Changes

- Updated dependencies [[`a4d72f7`](https://github.com/TanStack/query/commit/a4d72f75c1c7a59e39aaf4f776f540c3814e46f7)]:
  - @tanstack/query-devtools@5.107.0
  - @tanstack/preact-query@5.107.0

## 5.106.1

### Patch Changes

- [#12528](https://github.com/TanStack/query/pull/12528) [`c4ed956`](https://github.com/TanStack/query/commit/c4ed956bb97e381a2875e59f134bb99eecb92a02) - fix({query,react-query,preact-query}-devtools): always render the devtools left-to-right regardless of the page direction or browser language
- Updated dependencies [[`c4ed956`](https://github.com/TanStack/query/commit/c4ed956bb97e381a2875e59f134bb99eecb92a02)]:
  - @tanstack/query-devtools@5.106.1
  - @tanstack/preact-query@5.106.1

## 5.106.0

### Patch Changes

- [#12499](https://github.com/TanStack/query/pull/12499) [`46d0477`](https://github.com/TanStack/query/commit/46d0477df2311d496cca006eb5ec885c024875a1) - Let inline devtools panels fill their container height while keeping a 500px default height when the container has no set height.
- Updated dependencies [[`46d0477`](https://github.com/TanStack/query/commit/46d0477df2311d496cca006eb5ec885c024875a1), [`f69b28a`](https://github.com/TanStack/query/commit/f69b28a1dd2a2b4ca9b8f9117e0f60cc70443775), [`1176d37`](https://github.com/TanStack/query/commit/1176d373d161e0acca98d00244203778ff99c4fb), [`254350f`](https://github.com/TanStack/query/commit/254350f9cba47fd87304e057fac1a314093423f0)]:
  - @tanstack/query-devtools@5.106.0
  - @tanstack/preact-query@5.106.0

## 5.105.3

### Patch Changes

- Updated dependencies []:
  - @tanstack/preact-query@5.105.3
  - @tanstack/query-devtools@5.105.3

## 5.105.2

### Patch Changes

- Updated dependencies [[`1e1caa5`](https://github.com/TanStack/query/commit/1e1caa5a32847969f7157627cd805bd8103cd873), [`8d0dc27`](https://github.com/TanStack/query/commit/8d0dc278a728a97eb677b6f2baf37d1677c2edc1)]:
  - @tanstack/preact-query@5.105.2
  - @tanstack/query-devtools@5.105.2

## 5.105.1

### Patch Changes

- Updated dependencies [[`7ccba6e`](https://github.com/TanStack/query/commit/7ccba6e959fcb9c51e691db9e2b09ff41d21e0b6), [`18e54bf`](https://github.com/TanStack/query/commit/18e54bfac3dc3756afdb8840418d831c61bc15bf)]:
  - @tanstack/preact-query@5.105.1
  - @tanstack/query-devtools@5.105.1

## 5.105.0

### Patch Changes

- Updated dependencies []:
  - @tanstack/preact-query@5.105.0
  - @tanstack/query-devtools@5.105.0

## 5.104.5

### Patch Changes

- Updated dependencies [[`1f8d134`](https://github.com/TanStack/query/commit/1f8d134ea3fa356072b40c69d5cd0227886b89bd)]:
  - @tanstack/preact-query@5.104.5
  - @tanstack/query-devtools@5.104.5

## 5.104.4

### Patch Changes

- Updated dependencies [[`c8f5eac`](https://github.com/TanStack/query/commit/c8f5eac9df24c3cf987dc23865493ebd0d346caa), [`fc3a384`](https://github.com/TanStack/query/commit/fc3a3848f25adec750e6ee6d3abf9280c7e3a990), [`0addcd2`](https://github.com/TanStack/query/commit/0addcd2a9ae7371dbb7a860277b08ad4c2444975), [`b61abc2`](https://github.com/TanStack/query/commit/b61abc2033f9e2fbf24d6753baedeaa74b2f1c17), [`2ce5190`](https://github.com/TanStack/query/commit/2ce51902de300c9639b0594a2e64b53c7bf1fce9)]:
  - @tanstack/query-devtools@5.104.4
  - @tanstack/preact-query@5.104.4

## 5.104.3

### Patch Changes

- Updated dependencies []:
  - @tanstack/preact-query@5.104.3
  - @tanstack/query-devtools@5.104.3

## 5.104.2

### Patch Changes

- [#11711](https://github.com/TanStack/query/pull/11711) [`a94c7ca`](https://github.com/TanStack/query/commit/a94c7caeec624d0714ee00be3a703943ec2ddbeb) - Add Preact v11 to peerDependencies
- Updated dependencies [[`a94c7ca`](https://github.com/TanStack/query/commit/a94c7caeec624d0714ee00be3a703943ec2ddbeb)]:
  - @tanstack/preact-query@5.104.2
  - @tanstack/query-devtools@5.104.2

## 5.104.1

### Patch Changes

- Updated dependencies [[`ec060b6`](https://github.com/TanStack/query/commit/ec060b6f74b2e51f4b0c78932beec656ef6f6878)]:
  - @tanstack/query-devtools@5.104.1
  - @tanstack/preact-query@5.104.1

## 5.104.0

### Patch Changes

- Updated dependencies [[`5279b05`](https://github.com/TanStack/query/commit/5279b05211223dd719803ca22a9d1fa46c98638e)]:
  - @tanstack/query-devtools@5.104.0
  - @tanstack/preact-query@5.104.0

## 5.103.3

### Patch Changes

- Updated dependencies [[`1c9693e`](https://github.com/TanStack/query/commit/1c9693eac75495a04ae4328a35818b1fdf264978), [`d86ac36`](https://github.com/TanStack/query/commit/d86ac36663e3757a0ad35b5ead5f1d25dfb1b15d)]:
  - @tanstack/preact-query@5.103.3
  - @tanstack/query-devtools@5.103.3

## 5.103.2

### Patch Changes

- Updated dependencies []:
  - @tanstack/preact-query@5.103.2
  - @tanstack/query-devtools@5.103.2

## 5.103.1

### Patch Changes

- Updated dependencies []:
  - @tanstack/preact-query@5.103.1
  - @tanstack/query-devtools@5.103.1

## 5.103.0

### Patch Changes

- Updated dependencies [[`9567367`](https://github.com/TanStack/query/commit/9567367dd916fda01fc0d491348827225a011c49)]:
  - @tanstack/query-devtools@5.103.0
  - @tanstack/preact-query@5.103.0

## 5.102.8

### Patch Changes

- Updated dependencies [[`6c27607`](https://github.com/TanStack/query/commit/6c27607d7ffc87612a8f1222a95f28bf5f9a045e)]:
  - @tanstack/preact-query@5.102.8
  - @tanstack/query-devtools@5.102.8

## 5.102.7

### Patch Changes

- Updated dependencies [[`67fddee`](https://github.com/TanStack/query/commit/67fddee6310ca0dd87749ed7a1b4a7178c6e6aae)]:
  - @tanstack/preact-query@5.102.7
  - @tanstack/query-devtools@5.102.7

## 5.102.6

### Patch Changes

- Updated dependencies []:
  - @tanstack/preact-query@5.102.6
  - @tanstack/query-devtools@5.102.6

## 5.102.5

### Patch Changes

- Updated dependencies [[`ef1eff1`](https://github.com/TanStack/query/commit/ef1eff1b62a657d6ff6f2af819c1cb8b73ad2af5)]:
  - @tanstack/query-devtools@5.102.5
  - @tanstack/preact-query@5.102.5

## 5.102.4

### Patch Changes

- Updated dependencies []:
  - @tanstack/preact-query@5.102.4
  - @tanstack/query-devtools@5.102.4

## 5.102.3

### Patch Changes

- Updated dependencies [[`714c285`](https://github.com/TanStack/query/commit/714c2856e09bbaf7448ccc02364887e36c18b37c)]:
  - @tanstack/preact-query@5.102.3
  - @tanstack/query-devtools@5.102.3

## 5.102.2

### Patch Changes

- Updated dependencies []:
  - @tanstack/preact-query@5.102.2
  - @tanstack/query-devtools@5.102.2

## 5.102.1

### Patch Changes

- Updated dependencies []:
  - @tanstack/preact-query@5.102.1
  - @tanstack/query-devtools@5.102.1

## 5.102.0

### Patch Changes

- Updated dependencies [[`4e48c58`](https://github.com/TanStack/query/commit/4e48c581b70216e9c66a72cc328b61789194db4f), [`37127db`](https://github.com/TanStack/query/commit/37127dbe479a4892dbbe28ac8ceabf8832b5f1a3), [`6e3d521`](https://github.com/TanStack/query/commit/6e3d521fe54f78624e53c1c6f9cadd678504bee8), [`294d4e6`](https://github.com/TanStack/query/commit/294d4e62c4f7d674574a4903eef2a1bc3dd1413b), [`cb6c9d3`](https://github.com/TanStack/query/commit/cb6c9d3725db0fed94fb5133820e41b7c326d2ef), [`2215bb0`](https://github.com/TanStack/query/commit/2215bb031139cdc8a84751b37a485c38ca9d2b6e), [`4913802`](https://github.com/TanStack/query/commit/49138028953f38097cfac4a6e9843c987705325f), [`1ef4208`](https://github.com/TanStack/query/commit/1ef42087c9a266c2137d2ef645cbcc662f60ac93), [`b866a95`](https://github.com/TanStack/query/commit/b866a95adde7e8465462526df5870ebc12340b36), [`e546d03`](https://github.com/TanStack/query/commit/e546d03bef116c66a05dbf42ccfd70b6d8600a8f)]:
  - @tanstack/preact-query@5.102.0
  - @tanstack/query-devtools@5.102.0

## 5.101.4

### Patch Changes

- Updated dependencies []:
  - @tanstack/preact-query@5.101.4
  - @tanstack/query-devtools@5.101.4

## 5.101.3

### Patch Changes

- Updated dependencies []:
  - @tanstack/preact-query@5.101.3
  - @tanstack/query-devtools@5.101.3

## 5.101.2

### Patch Changes

- Updated dependencies [[`f5bf180`](https://github.com/TanStack/query/commit/f5bf180d933d8b8d9d9e7b845e55b26a3a413b07), [`25cdd97`](https://github.com/TanStack/query/commit/25cdd975fed4703d2ca5b600ca5ccd2b600b3dd8), [`ecd89c8`](https://github.com/TanStack/query/commit/ecd89c8faf7acc226f00633ea3a761d3ab842c1d), [`01c7634`](https://github.com/TanStack/query/commit/01c763444e3cf3dfa9744f13911aa1533cac3c29), [`49012db`](https://github.com/TanStack/query/commit/49012dbd5192dfe483d3b108b72ffaa7f2849e0f)]:
  - @tanstack/query-devtools@5.101.2
  - @tanstack/preact-query@5.101.2

## 5.101.1

### Patch Changes

- Updated dependencies []:
  - @tanstack/preact-query@5.101.1
  - @tanstack/query-devtools@5.101.1

## 5.101.0

### Patch Changes

- Updated dependencies [[`3042860`](https://github.com/TanStack/query/commit/3042860e3c8731c94ca4dec0e277e415d0484fce), [`e631dc3`](https://github.com/TanStack/query/commit/e631dc3fa17bff71f413246b7a770a730016d346)]:
  - @tanstack/query-devtools@5.101.0
  - @tanstack/preact-query@5.101.0

## 5.100.14

### Patch Changes

- Updated dependencies []:
  - @tanstack/preact-query@5.100.14
  - @tanstack/query-devtools@5.100.14

## 5.100.13

### Patch Changes

- Updated dependencies []:
  - @tanstack/preact-query@5.100.13
  - @tanstack/query-devtools@5.100.13

## 5.100.12

### Patch Changes

- Updated dependencies []:
  - @tanstack/preact-query@5.100.12
  - @tanstack/query-devtools@5.100.12

## 5.100.11

### Patch Changes

- Updated dependencies []:
  - @tanstack/preact-query@5.100.11
  - @tanstack/query-devtools@5.100.11

## 5.100.10

### Patch Changes

- Updated dependencies [[`4d130b9`](https://github.com/TanStack/query/commit/4d130b992d2ac396d75f921bfc530dd3a9d50577)]:
  - @tanstack/query-devtools@5.100.10
  - @tanstack/preact-query@5.100.10

## 5.100.9

### Patch Changes

- Updated dependencies [[`3d21cac`](https://github.com/TanStack/query/commit/3d21cacdec3028b700c4c2e3e0ff8dbe7a235e8c)]:
  - @tanstack/query-devtools@5.100.9
  - @tanstack/preact-query@5.100.9

## 5.100.8

### Patch Changes

- refactor(preact-query-devtools): replace deprecated 'JSX.CSSProperties' with 'CSSProperties' from Preact namespace ([#10622](https://github.com/TanStack/query/pull/10622))

- Updated dependencies []:
  - @tanstack/preact-query@5.100.8
  - @tanstack/query-devtools@5.100.8

## 5.100.7

### Patch Changes

- docs(devtools): align logo, panel, and 'buttonPosition' union descriptions across docs and JSDoc ([#10617](https://github.com/TanStack/query/pull/10617))

- Updated dependencies []:
  - @tanstack/preact-query@5.100.7
  - @tanstack/query-devtools@5.100.7

## 5.100.6

### Patch Changes

- Updated dependencies []:
  - @tanstack/preact-query@5.100.6
  - @tanstack/query-devtools@5.100.6

## 5.100.5

### Patch Changes

- Updated dependencies []:
  - @tanstack/preact-query@5.100.5
  - @tanstack/query-devtools@5.100.5

## 5.100.4

### Patch Changes

- Updated dependencies [[`3d1a62e`](https://github.com/TanStack/query/commit/3d1a62e63bd864359e369bb21356fa80d043f2ba)]:
  - @tanstack/query-devtools@5.100.4
  - @tanstack/preact-query@5.100.4

## 5.100.3

### Patch Changes

- Updated dependencies []:
  - @tanstack/preact-query@5.100.3
  - @tanstack/query-devtools@5.100.3

## 5.100.2

### Patch Changes

- Updated dependencies []:
  - @tanstack/preact-query@5.100.2
  - @tanstack/query-devtools@5.100.2

## 5.100.1

### Patch Changes

- Updated dependencies []:
  - @tanstack/preact-query@5.100.1
  - @tanstack/query-devtools@5.100.1

## 5.100.0

### Patch Changes

- Updated dependencies []:
  - @tanstack/preact-query@5.100.0
  - @tanstack/query-devtools@5.100.0

## 5.99.2

### Patch Changes

- Updated dependencies []:
  - @tanstack/preact-query@5.99.2
  - @tanstack/query-devtools@5.99.2

## 5.99.1

### Patch Changes

- Updated dependencies []:
  - @tanstack/preact-query@5.99.1
  - @tanstack/query-devtools@5.99.1

## 5.99.0

### Patch Changes

- Updated dependencies []:
  - @tanstack/preact-query@5.99.0
  - @tanstack/query-devtools@5.99.0

## 5.98.0

### Patch Changes

- Updated dependencies []:
  - @tanstack/preact-query@5.98.0
  - @tanstack/query-devtools@5.98.0

## 5.97.0

### Patch Changes

- Updated dependencies []:
  - @tanstack/preact-query@5.97.0
  - @tanstack/query-devtools@5.97.0

## 5.96.2

### Patch Changes

- Updated dependencies []:
  - @tanstack/preact-query@5.96.2
  - @tanstack/query-devtools@5.96.2

## 5.96.1

### Patch Changes

- Updated dependencies []:
  - @tanstack/preact-query@5.96.1
  - @tanstack/query-devtools@5.96.1

## 5.96.0

### Patch Changes

- Updated dependencies []:
  - @tanstack/preact-query@5.96.0
  - @tanstack/query-devtools@5.96.0

## 5.95.2

### Patch Changes

- Updated dependencies []:
  - @tanstack/preact-query@5.95.2
  - @tanstack/query-devtools@5.95.2

## 5.95.1

### Patch Changes

- Updated dependencies []:
  - @tanstack/preact-query@5.95.1
  - @tanstack/query-devtools@5.95.1

## 5.95.0

### Patch Changes

- Updated dependencies []:
  - @tanstack/preact-query@5.95.0
  - @tanstack/query-devtools@5.95.0

## 5.94.5

### Patch Changes

- fix(\*): resolve issue about excluded build directory ([#10312](https://github.com/TanStack/query/pull/10312))

- Updated dependencies [[`4b6536d`](https://github.com/TanStack/query/commit/4b6536dfce99036f4e37f52943c6fed3ad0e0a18)]:
  - @tanstack/preact-query@5.94.5
  - @tanstack/query-devtools@5.94.5

## 5.94.4

### Patch Changes

- chore: fixed version ([#10064](https://github.com/TanStack/query/pull/10064))

- Updated dependencies [[`4c75210`](https://github.com/TanStack/query/commit/4c75210ce8235fe3d39b67e1029eff11278927cc)]:
  - @tanstack/query-devtools@5.94.4
  - @tanstack/preact-query@5.94.4

## 5.92.0

### Minor Changes

- feat: Add preact query devtools ([#10119](https://github.com/TanStack/query/pull/10119))

### Patch Changes

- Updated dependencies [[`8fb3a5a`](https://github.com/TanStack/query/commit/8fb3a5a6f1b367f4bf4f148fa1ac073fbc1dcfbd)]:
  - @tanstack/preact-query@5.92.0
