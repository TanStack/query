# @tanstack/vue-query-devtools

## 6.4.16

### Patch Changes

- Updated dependencies [[`3412fe3`](https://github.com/TanStack/query/commit/3412fe3f76f9b7915cf3477427fd3e3f4b059e13), [`c8678f3`](https://github.com/TanStack/query/commit/c8678f38d853c34836639710d62613cdefc8bc77)]:
  - @tanstack/query-devtools@5.109.1
  - @tanstack/vue-query@5.109.1

## 6.4.15

### Patch Changes

- Updated dependencies [[`c2163f2`](https://github.com/TanStack/query/commit/c2163f24f4cb9b160aa4a6470297b68756e2bf7c)]:
  - @tanstack/vue-query@5.109.0
  - @tanstack/query-devtools@5.109.0

## 6.4.14

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-devtools@5.108.11
  - @tanstack/vue-query@5.108.11

## 6.4.13

### Patch Changes

- Updated dependencies [[`af5dcd5`](https://github.com/TanStack/query/commit/af5dcd523398cc7dafa16a0fb3ca039fe2df41d3), [`9e333de`](https://github.com/TanStack/query/commit/9e333de0cdb0847c0ae731dfa15a759dea2eb3d2)]:
  - @tanstack/query-devtools@5.108.10
  - @tanstack/vue-query@5.108.10

## 6.4.12

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-devtools@5.108.9
  - @tanstack/vue-query@5.108.9

## 6.4.11

### Patch Changes

- [#12810](https://github.com/TanStack/query/pull/12810) [`92d70a9`](https://github.com/TanStack/query/commit/92d70a956173c66bb23379e2b769e41b260b95a1) - Fall back to the context `QueryClient` when a `client` prop passed at mount is removed, instead of keeping the removed client.
- Updated dependencies [[`95d6c5e`](https://github.com/TanStack/query/commit/95d6c5ed5ab0ba2971ab92848be6669d148cdd3e)]:
  - @tanstack/query-devtools@5.108.8
  - @tanstack/vue-query@5.108.8

## 6.4.10

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-devtools@5.108.7
  - @tanstack/vue-query@5.108.7

## 6.4.9

### Patch Changes

- Updated dependencies [[`1961863`](https://github.com/TanStack/query/commit/196186315e6df976e4e4b532b9598372faab8f09)]:
  - @tanstack/vue-query@5.108.6
  - @tanstack/query-devtools@5.108.6

## 6.4.8

### Patch Changes

- Updated dependencies [[`18b1ade`](https://github.com/TanStack/query/commit/18b1aded329058c074cda6b1c1a08aba73fdc914), [`72bd512`](https://github.com/TanStack/query/commit/72bd5125b12707d4d1061ec06c66fb4576f2e08e)]:
  - @tanstack/query-devtools@5.108.5
  - @tanstack/vue-query@5.108.5

## 6.4.7

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-devtools@5.108.4
  - @tanstack/vue-query@5.108.4

## 6.4.6

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-devtools@5.108.3
  - @tanstack/vue-query@5.108.3

## 6.4.5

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
  - @tanstack/vue-query@5.108.2

## 6.4.4

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-devtools@5.108.1
  - @tanstack/vue-query@5.108.1

## 6.4.3

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-devtools@5.108.0
  - @tanstack/vue-query@5.108.0

## 6.4.2

### Patch Changes

- Updated dependencies [[`b160291`](https://github.com/TanStack/query/commit/b160291d135f82ec650cc12365b53d567cac94fb)]:
  - @tanstack/query-devtools@5.107.2
  - @tanstack/vue-query@5.107.2

## 6.4.1

### Patch Changes

- Updated dependencies [[`025773a`](https://github.com/TanStack/query/commit/025773a83a7375078fb5ac46280222fe52c9b212), [`f4199ab`](https://github.com/TanStack/query/commit/f4199ab51f4e54044e97bcbd520977728538a649)]:
  - @tanstack/vue-query@5.107.1
  - @tanstack/query-devtools@5.107.1

## 6.4.0

### Patch Changes

- Updated dependencies [[`a4d72f7`](https://github.com/TanStack/query/commit/a4d72f75c1c7a59e39aaf4f776f540c3814e46f7), [`00dc8de`](https://github.com/TanStack/query/commit/00dc8de8fe04f78ed24405f3ec19f20880b1c9f6), [`2cdba60`](https://github.com/TanStack/query/commit/2cdba6053c8f3b03094b55b3fd64880b8fbd596b)]:
  - @tanstack/query-devtools@5.107.0
  - @tanstack/vue-query@5.107.0

## 6.3.11

### Patch Changes

- Updated dependencies [[`c4ed956`](https://github.com/TanStack/query/commit/c4ed956bb97e381a2875e59f134bb99eecb92a02)]:
  - @tanstack/query-devtools@5.106.1
  - @tanstack/vue-query@5.106.1

## 6.3.10

### Patch Changes

- [#12499](https://github.com/TanStack/query/pull/12499) [`46d0477`](https://github.com/TanStack/query/commit/46d0477df2311d496cca006eb5ec885c024875a1) - Let inline devtools panels fill their container height while keeping a 500px default height when the container has no set height.
- Updated dependencies [[`46d0477`](https://github.com/TanStack/query/commit/46d0477df2311d496cca006eb5ec885c024875a1), [`f69b28a`](https://github.com/TanStack/query/commit/f69b28a1dd2a2b4ca9b8f9117e0f60cc70443775), [`1176d37`](https://github.com/TanStack/query/commit/1176d373d161e0acca98d00244203778ff99c4fb), [`254350f`](https://github.com/TanStack/query/commit/254350f9cba47fd87304e057fac1a314093423f0), [`e712412`](https://github.com/TanStack/query/commit/e7124128ccab29f8dbbbdf1297df05aa13171b6d), [`3ccb007`](https://github.com/TanStack/query/commit/3ccb007cbda7bc44b0c449ff20e5533422ef5c85)]:
  - @tanstack/query-devtools@5.106.0
  - @tanstack/vue-query@5.106.0

## 6.3.9

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-devtools@5.105.3
  - @tanstack/vue-query@5.105.3

## 6.3.8

### Patch Changes

- Updated dependencies [[`8d0dc27`](https://github.com/TanStack/query/commit/8d0dc278a728a97eb677b6f2baf37d1677c2edc1)]:
  - @tanstack/vue-query@5.105.2
  - @tanstack/query-devtools@5.105.2

## 6.3.7

### Patch Changes

- Updated dependencies [[`7ccba6e`](https://github.com/TanStack/query/commit/7ccba6e959fcb9c51e691db9e2b09ff41d21e0b6), [`18e54bf`](https://github.com/TanStack/query/commit/18e54bfac3dc3756afdb8840418d831c61bc15bf)]:
  - @tanstack/vue-query@5.105.1
  - @tanstack/query-devtools@5.105.1

## 6.3.6

### Patch Changes

- [#12312](https://github.com/TanStack/query/pull/12312) [`a282bf8`](https://github.com/TanStack/query/commit/a282bf807a29f3b59a706021c1077377326659cc) - fix(vue-query-devtools): stop defaulting the 'theme' prop to 'system' so the theme chosen in the devtools settings applies when the prop is omitted
- Updated dependencies [[`c5de051`](https://github.com/TanStack/query/commit/c5de051d61f1ed20e5266b4086349589d51e2950)]:
  - @tanstack/vue-query@5.105.0
  - @tanstack/query-devtools@5.105.0

## 6.3.5

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-devtools@5.104.5
  - @tanstack/vue-query@5.104.5

## 6.3.4

### Patch Changes

- Updated dependencies [[`c8f5eac`](https://github.com/TanStack/query/commit/c8f5eac9df24c3cf987dc23865493ebd0d346caa), [`b61abc2`](https://github.com/TanStack/query/commit/b61abc2033f9e2fbf24d6753baedeaa74b2f1c17)]:
  - @tanstack/query-devtools@5.104.4
  - @tanstack/vue-query@5.104.4

## 6.3.3

### Patch Changes

- [#11413](https://github.com/TanStack/query/pull/11413) [`67705fd`](https://github.com/TanStack/query/commit/67705fd6ad164dc8ca99d44374206f62dd6a03f2) - Update floating and embedded devtools when the client prop changes, preserving the initially resolved client as the fallback when the override is removed.
- Updated dependencies []:
  - @tanstack/query-devtools@5.104.3
  - @tanstack/vue-query@5.104.3

## 6.3.2

### Patch Changes

- Updated dependencies [[`69e114a`](https://github.com/TanStack/query/commit/69e114aecfdbd0a05625065aea4e43415fa386b3)]:
  - @tanstack/vue-query@5.104.2
  - @tanstack/query-devtools@5.104.2

## 6.3.1

### Patch Changes

- Updated dependencies [[`ec060b6`](https://github.com/TanStack/query/commit/ec060b6f74b2e51f4b0c78932beec656ef6f6878)]:
  - @tanstack/query-devtools@5.104.1
  - @tanstack/vue-query@5.104.1

## 6.3.0

### Minor Changes

- [#11650](https://github.com/TanStack/query/pull/11650) [`5279b05`](https://github.com/TanStack/query/commit/5279b05211223dd719803ca22a9d1fa46c98638e) - Build projects with Vite 8

### Patch Changes

- Updated dependencies [[`5279b05`](https://github.com/TanStack/query/commit/5279b05211223dd719803ca22a9d1fa46c98638e)]:
  - @tanstack/query-devtools@5.104.0
  - @tanstack/vue-query@5.104.0

## 6.2.5

### Patch Changes

- Updated dependencies [[`d86ac36`](https://github.com/TanStack/query/commit/d86ac36663e3757a0ad35b5ead5f1d25dfb1b15d)]:
  - @tanstack/query-devtools@5.103.3
  - @tanstack/vue-query@5.103.3

## 6.2.4

## 6.2.3

## 6.2.2

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-devtools@5.103.2
  - @tanstack/vue-query@5.103.2

## 6.2.1

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-devtools@5.103.1
  - @tanstack/vue-query@5.103.1

## 6.2.0

### Patch Changes

- Updated dependencies [[`9567367`](https://github.com/TanStack/query/commit/9567367dd916fda01fc0d491348827225a011c49), [`12027ef`](https://github.com/TanStack/query/commit/12027efd5c709b95064848239e67fa7bb0155864), [`2bc8ecf`](https://github.com/TanStack/query/commit/2bc8ecf39bef623ed0680a11898b6e757d7de78b)]:
  - @tanstack/query-devtools@5.103.0
  - @tanstack/vue-query@5.103.0

## 6.1.48

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-devtools@5.102.8
  - @tanstack/vue-query@5.102.8

## 6.1.47

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-devtools@5.102.7
  - @tanstack/vue-query@5.102.7

## 6.1.46

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-devtools@5.102.6
  - @tanstack/vue-query@5.102.6

## 6.1.45

### Patch Changes

- Updated dependencies [[`ef1eff1`](https://github.com/TanStack/query/commit/ef1eff1b62a657d6ff6f2af819c1cb8b73ad2af5)]:
  - @tanstack/query-devtools@5.102.5
  - @tanstack/vue-query@5.102.5

## 6.1.44

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-devtools@5.102.4
  - @tanstack/vue-query@5.102.4

## 6.1.43

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-devtools@5.102.3
  - @tanstack/vue-query@5.102.3

## 6.1.42

## 6.1.41

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-devtools@5.102.2
  - @tanstack/vue-query@5.102.2

## 6.1.40

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-devtools@5.102.1
  - @tanstack/vue-query@5.102.1

## 6.1.39

### Patch Changes

- [#10849](https://github.com/TanStack/query/pull/10849) [`3196e06`](https://github.com/TanStack/query/commit/3196e06b76ce430e35b22798094d4d551ef64c64) - fix(vue-query-devtools): use class instead of className in templates

- Updated dependencies [[`97ce30b`](https://github.com/TanStack/query/commit/97ce30b51e3040752f3f4172e9fd11be4edea774), [`6e3d521`](https://github.com/TanStack/query/commit/6e3d521fe54f78624e53c1c6f9cadd678504bee8), [`294d4e6`](https://github.com/TanStack/query/commit/294d4e62c4f7d674574a4903eef2a1bc3dd1413b), [`2215bb0`](https://github.com/TanStack/query/commit/2215bb031139cdc8a84751b37a485c38ca9d2b6e), [`1ef4208`](https://github.com/TanStack/query/commit/1ef42087c9a266c2137d2ef645cbcc662f60ac93), [`5199f08`](https://github.com/TanStack/query/commit/5199f0884ca59878bd9e5d352606af13bc5f51fb)]:
  - @tanstack/vue-query@5.102.0
  - @tanstack/query-devtools@5.102.0

## 6.1.38

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-devtools@5.101.4
  - @tanstack/vue-query@5.101.4

## 6.1.37

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-devtools@5.101.3
  - @tanstack/vue-query@5.101.3

## 6.1.36

### Patch Changes

- Updated dependencies [[`f5bf180`](https://github.com/TanStack/query/commit/f5bf180d933d8b8d9d9e7b845e55b26a3a413b07), [`25cdd97`](https://github.com/TanStack/query/commit/25cdd975fed4703d2ca5b600ca5ccd2b600b3dd8), [`ecd89c8`](https://github.com/TanStack/query/commit/ecd89c8faf7acc226f00633ea3a761d3ab842c1d), [`01c7634`](https://github.com/TanStack/query/commit/01c763444e3cf3dfa9744f13911aa1533cac3c29), [`49012db`](https://github.com/TanStack/query/commit/49012dbd5192dfe483d3b108b72ffaa7f2849e0f)]:
  - @tanstack/query-devtools@5.101.2
  - @tanstack/vue-query@5.101.2

## 6.1.35

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-devtools@5.101.1
  - @tanstack/vue-query@5.101.1

## 6.1.34

### Patch Changes

- Updated dependencies [[`3042860`](https://github.com/TanStack/query/commit/3042860e3c8731c94ca4dec0e277e415d0484fce), [`e631dc3`](https://github.com/TanStack/query/commit/e631dc3fa17bff71f413246b7a770a730016d346), [`1348095`](https://github.com/TanStack/query/commit/134809544c27cc033ef696d79e3fe4bf75d1e6a8)]:
  - @tanstack/query-devtools@5.101.0
  - @tanstack/vue-query@5.101.0

## 6.1.33

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-devtools@5.100.14
  - @tanstack/vue-query@5.100.14

## 6.1.32

### Patch Changes

- Updated dependencies [[`d423168`](https://github.com/TanStack/query/commit/d423168f6261a5cb3d353e53b27c8150cc271151)]:
  - @tanstack/vue-query@5.100.13
  - @tanstack/query-devtools@5.100.13

## 6.1.31

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-devtools@5.100.12
  - @tanstack/vue-query@5.100.12

## 6.1.30

### Patch Changes

- Use the Vue `class` attribute for devtools template containers. ([#10635](https://github.com/TanStack/query/pull/10635))

- Updated dependencies [[`139e67c`](https://github.com/TanStack/query/commit/139e67ccab2c8efba7c4dccdffa6f447350446ae)]:
  - @tanstack/vue-query@5.100.11
  - @tanstack/query-devtools@5.100.11

## 6.1.29

### Patch Changes

- Updated dependencies [[`4d130b9`](https://github.com/TanStack/query/commit/4d130b992d2ac396d75f921bfc530dd3a9d50577)]:
  - @tanstack/query-devtools@5.100.10
  - @tanstack/vue-query@5.100.10

## 6.1.28

### Patch Changes

- Updated dependencies [[`3d21cac`](https://github.com/TanStack/query/commit/3d21cacdec3028b700c4c2e3e0ff8dbe7a235e8c)]:
  - @tanstack/query-devtools@5.100.9
  - @tanstack/vue-query@5.100.9

## 6.1.27

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-devtools@5.100.8
  - @tanstack/vue-query@5.100.8

## 6.1.26

### Patch Changes

- docs(devtools): align logo, panel, and 'buttonPosition' union descriptions across docs and JSDoc ([#10617](https://github.com/TanStack/query/pull/10617))

- Updated dependencies []:
  - @tanstack/query-devtools@5.100.7
  - @tanstack/vue-query@5.100.7

## 6.1.25

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-devtools@5.100.6
  - @tanstack/vue-query@5.100.6

## 6.1.24

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-devtools@5.100.5
  - @tanstack/vue-query@5.100.5

## 6.1.23

### Patch Changes

- fix(devtools): change onClose callback type from () => unknown to () => void ([#10118](https://github.com/TanStack/query/pull/10118))

- Updated dependencies [[`3d1a62e`](https://github.com/TanStack/query/commit/3d1a62e63bd864359e369bb21356fa80d043f2ba)]:
  - @tanstack/query-devtools@5.100.4
  - @tanstack/vue-query@5.100.4

## 6.1.22

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-devtools@5.100.3
  - @tanstack/vue-query@5.100.3

## 6.1.21

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-devtools@5.100.2
  - @tanstack/vue-query@5.100.2

## 6.1.20

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-devtools@5.100.1
  - @tanstack/vue-query@5.100.1

## 6.1.19

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-devtools@5.100.0
  - @tanstack/vue-query@5.100.0

## 6.1.18

### Patch Changes

- Updated dependencies [[`c2d0dff`](https://github.com/TanStack/query/commit/c2d0dfff5704406a8920348c602f8b97cfda34e7)]:
  - @tanstack/vue-query@5.99.2
  - @tanstack/query-devtools@5.99.2

## 6.1.17

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-devtools@5.99.1
  - @tanstack/vue-query@5.99.1

## 6.1.16

### Patch Changes

- Updated dependencies [[`f279ad2`](https://github.com/TanStack/query/commit/f279ad24887051e81185aff64864a938ff7c139b)]:
  - @tanstack/vue-query@5.99.0
  - @tanstack/query-devtools@5.99.0

## 6.1.15

### Patch Changes

- Fix Vue SSR devtools cleanup by only registering `unmount()` after `mount()` has run. ([#10439](https://github.com/TanStack/query/pull/10439))

- Updated dependencies [[`b97513f`](https://github.com/TanStack/query/commit/b97513f2888ed1310a5b39bf91d559c5bc6b83e0), [`29e80d9`](https://github.com/TanStack/query/commit/29e80d9f79d7b71ac89f2c37ee254a5f718abac7)]:
  - @tanstack/vue-query@5.98.0
  - @tanstack/query-devtools@5.98.0

## 6.1.14

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-devtools@5.97.0
  - @tanstack/vue-query@5.97.0

## 6.1.13

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-devtools@5.96.2
  - @tanstack/vue-query@5.96.2

## 6.1.12

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-devtools@5.96.1
  - @tanstack/vue-query@5.96.1

## 6.1.11

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-devtools@5.96.0
  - @tanstack/vue-query@5.96.0

## 6.1.10

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-devtools@5.95.2
  - @tanstack/vue-query@5.95.2

## 6.1.9

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-devtools@5.95.1
  - @tanstack/vue-query@5.95.1

## 6.1.8

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-devtools@5.95.0
  - @tanstack/vue-query@5.95.0

## 6.1.7

### Patch Changes

- fix(\*): resolve issue about excluded build directory ([#10312](https://github.com/TanStack/query/pull/10312))

- Updated dependencies [[`4b6536d`](https://github.com/TanStack/query/commit/4b6536dfce99036f4e37f52943c6fed3ad0e0a18)]:
  - @tanstack/query-devtools@5.94.5
  - @tanstack/vue-query@5.94.5

## 6.1.6

### Patch Changes

- chore: fixed version ([#10064](https://github.com/TanStack/query/pull/10064))

- Updated dependencies [[`4c75210`](https://github.com/TanStack/query/commit/4c75210ce8235fe3d39b67e1029eff11278927cc)]:
  - @tanstack/query-devtools@5.94.4
  - @tanstack/vue-query@5.94.4

## 6.1.5

### Patch Changes

- fix: style prop type ([#10087](https://github.com/TanStack/query/pull/10087))

## 6.1.4

### Patch Changes

- Updated dependencies [[`83366c4`](https://github.com/TanStack/query/commit/83366c46a6825b5c591399c705d8128743c527dd)]:
  - @tanstack/query-devtools@5.93.0

## 6.1.3

### Patch Changes

- Updated dependencies [[`f9fc56a`](https://github.com/TanStack/query/commit/f9fc56a9b8724bcfae46f8f6cb229123478eb4db), [`0b29b6f`](https://github.com/TanStack/query/commit/0b29b6f877d4b3a6d05b1c85fb9cb1e6ea736291)]:
  - @tanstack/query-devtools@5.92.0
  - @tanstack/vue-query@5.92.3

## 6.1.2

### Patch Changes

- Updated dependencies [[`758414f`](https://github.com/TanStack/query/commit/758414fcecb9b56142014edf3ff455c283fb556e)]:
  - @tanstack/vue-query@5.92.0

## 6.1.1

### Patch Changes

- Updated dependencies [[`b261b6f`](https://github.com/TanStack/query/commit/b261b6f29eee2a9bdbe1bc20035fe9b83b15376b)]:
  - @tanstack/query-devtools@5.91.1

## 6.1.0

### Minor Changes

- feat(devtools): allow passing a theme via prop ([#9887](https://github.com/TanStack/query/pull/9887))

### Patch Changes

- Updated dependencies [[`0e9d5b5`](https://github.com/TanStack/query/commit/0e9d5b565276f0de2a1a14ffbb079b5988581c27)]:
  - @tanstack/query-devtools@5.91.0

## 6.0.0

### Patch Changes

- Updated dependencies [[`b2bd79d`](https://github.com/TanStack/query/commit/b2bd79d0a6b2707461897c426b0d2275a3318e4b)]:
  - @tanstack/vue-query@5.91.0

## 5.91.0

### Minor Changes

- feat(vue-query-devtools): Add embedded panel mode ([#9790](https://github.com/TanStack/query/pull/9790))
