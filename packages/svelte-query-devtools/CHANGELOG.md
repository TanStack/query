# @tanstack/svelte-query-devtools

## 6.4.16

### Patch Changes

- Updated dependencies [[`3412fe3`](https://github.com/TanStack/query/commit/3412fe3f76f9b7915cf3477427fd3e3f4b059e13)]:
  - @tanstack/query-devtools@5.109.1
  - @tanstack/svelte-query@6.4.16

## 6.4.15

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-devtools@5.109.0
  - @tanstack/svelte-query@6.4.15

## 6.4.14

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-devtools@5.108.11
  - @tanstack/svelte-query@6.4.14

## 6.4.13

### Patch Changes

- Updated dependencies [[`af5dcd5`](https://github.com/TanStack/query/commit/af5dcd523398cc7dafa16a0fb3ca039fe2df41d3)]:
  - @tanstack/query-devtools@5.108.10
  - @tanstack/svelte-query@6.4.13

## 6.4.12

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-devtools@5.108.9
  - @tanstack/svelte-query@6.4.12

## 6.4.11

### Patch Changes

- [#12802](https://github.com/TanStack/query/pull/12802) [`52ac2e5`](https://github.com/TanStack/query/commit/52ac2e58b23ee4c81fbf1eb349770f6ce6805cd1) - Forward a changed `client` prop to the devtools after mount, as the React, Preact, Vue and Angular devtools do. When the prop is removed, the devtools fall back to the context `QueryClient`.

- [#12815](https://github.com/TanStack/query/pull/12815) [`f77b5c2`](https://github.com/TanStack/query/commit/f77b5c25f989d9793b36a26090b87373feefd2bf) - Skip creating and mounting the devtools when `SvelteQueryDevtools` is destroyed before `@tanstack/query-devtools` finishes loading, instead of mounting them into the removed container.
- Updated dependencies [[`95d6c5e`](https://github.com/TanStack/query/commit/95d6c5ed5ab0ba2971ab92848be6669d148cdd3e)]:
  - @tanstack/query-devtools@5.108.8
  - @tanstack/svelte-query@6.4.11

## 6.4.10

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-devtools@5.108.7
  - @tanstack/svelte-query@6.4.10

## 6.4.9

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-devtools@5.108.6
  - @tanstack/svelte-query@6.4.9

## 6.4.8

### Patch Changes

- Updated dependencies [[`18b1ade`](https://github.com/TanStack/query/commit/18b1aded329058c074cda6b1c1a08aba73fdc914), [`72bd512`](https://github.com/TanStack/query/commit/72bd5125b12707d4d1061ec06c66fb4576f2e08e)]:
  - @tanstack/query-devtools@5.108.5
  - @tanstack/svelte-query@6.4.8

## 6.4.7

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-devtools@5.108.4
  - @tanstack/svelte-query@6.4.7

## 6.4.6

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-devtools@5.108.3
  - @tanstack/svelte-query@6.4.6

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
  - @tanstack/svelte-query@6.4.5

## 6.4.4

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-devtools@5.108.1
  - @tanstack/svelte-query@6.4.4

## 6.4.3

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-devtools@5.108.0
  - @tanstack/svelte-query@6.4.3

## 6.4.2

### Patch Changes

- Updated dependencies [[`b160291`](https://github.com/TanStack/query/commit/b160291d135f82ec650cc12365b53d567cac94fb)]:
  - @tanstack/query-devtools@5.107.2
  - @tanstack/svelte-query@6.4.2

## 6.4.1

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-devtools@5.107.1
  - @tanstack/svelte-query@6.4.1

## 6.4.0

### Minor Changes

- [#12530](https://github.com/TanStack/query/pull/12530) [`a8c2a17`](https://github.com/TanStack/query/commit/a8c2a17846ffcf873a041e4aa90ba341f89dd916) - feat({solid,svelte}-query-devtools): add './production' entry to lazy load the devtools in production builds

### Patch Changes

- Updated dependencies [[`a4d72f7`](https://github.com/TanStack/query/commit/a4d72f75c1c7a59e39aaf4f776f540c3814e46f7)]:
  - @tanstack/query-devtools@5.107.0
  - @tanstack/svelte-query@6.4.0

## 6.3.11

### Patch Changes

- Updated dependencies [[`c4ed956`](https://github.com/TanStack/query/commit/c4ed956bb97e381a2875e59f134bb99eecb92a02)]:
  - @tanstack/query-devtools@5.106.1
  - @tanstack/svelte-query@6.3.11

## 6.3.10

### Patch Changes

- Updated dependencies [[`46d0477`](https://github.com/TanStack/query/commit/46d0477df2311d496cca006eb5ec885c024875a1), [`f69b28a`](https://github.com/TanStack/query/commit/f69b28a1dd2a2b4ca9b8f9117e0f60cc70443775), [`1176d37`](https://github.com/TanStack/query/commit/1176d373d161e0acca98d00244203778ff99c4fb), [`254350f`](https://github.com/TanStack/query/commit/254350f9cba47fd87304e057fac1a314093423f0)]:
  - @tanstack/query-devtools@5.106.0
  - @tanstack/svelte-query@6.3.10

## 6.3.9

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-devtools@5.105.3
  - @tanstack/svelte-query@6.3.9

## 6.3.8

### Patch Changes

- Updated dependencies [[`8d0dc27`](https://github.com/TanStack/query/commit/8d0dc278a728a97eb677b6f2baf37d1677c2edc1)]:
  - @tanstack/svelte-query@6.3.8
  - @tanstack/query-devtools@5.105.2

## 6.3.7

### Patch Changes

- Updated dependencies [[`18e54bf`](https://github.com/TanStack/query/commit/18e54bfac3dc3756afdb8840418d831c61bc15bf)]:
  - @tanstack/svelte-query@6.3.7
  - @tanstack/query-devtools@5.105.1

## 6.3.6

### Patch Changes

- [#12313](https://github.com/TanStack/query/pull/12313) [`aff30e3`](https://github.com/TanStack/query/commit/aff30e36bd392acead10883f15172fff61c65063) - fix(svelte-query-devtools): stop defaulting the 'theme' prop to 'system' so the theme chosen in the devtools settings applies when the prop is omitted
- Updated dependencies []:
  - @tanstack/query-devtools@5.105.0
  - @tanstack/svelte-query@6.3.6

## 6.3.5

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-devtools@5.104.5
  - @tanstack/svelte-query@6.3.5

## 6.3.4

### Patch Changes

- Updated dependencies [[`c8f5eac`](https://github.com/TanStack/query/commit/c8f5eac9df24c3cf987dc23865493ebd0d346caa), [`fc3a384`](https://github.com/TanStack/query/commit/fc3a3848f25adec750e6ee6d3abf9280c7e3a990), [`b61abc2`](https://github.com/TanStack/query/commit/b61abc2033f9e2fbf24d6753baedeaa74b2f1c17), [`2bb82df`](https://github.com/TanStack/query/commit/2bb82dfd23dc570b06e452c30b12ec0fd1ea7daf)]:
  - @tanstack/query-devtools@5.104.4
  - @tanstack/svelte-query@6.3.4

## 6.3.3

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-devtools@5.104.3
  - @tanstack/svelte-query@6.3.3

## 6.3.2

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-devtools@5.104.2
  - @tanstack/svelte-query@6.3.2

## 6.3.1

### Patch Changes

- Updated dependencies [[`ec060b6`](https://github.com/TanStack/query/commit/ec060b6f74b2e51f4b0c78932beec656ef6f6878)]:
  - @tanstack/query-devtools@5.104.1
  - @tanstack/svelte-query@6.3.1

## 6.3.0

### Minor Changes

- [#11650](https://github.com/TanStack/query/pull/11650) [`5279b05`](https://github.com/TanStack/query/commit/5279b05211223dd719803ca22a9d1fa46c98638e) - Build projects with Vite 8

### Patch Changes

- Updated dependencies [[`5279b05`](https://github.com/TanStack/query/commit/5279b05211223dd719803ca22a9d1fa46c98638e)]:
  - @tanstack/query-devtools@5.104.0
  - @tanstack/svelte-query@6.3.0

## 6.2.5

### Patch Changes

- Updated dependencies [[`d038065`](https://github.com/TanStack/query/commit/d03806572aea427e34acc4cf53779942962874cb), [`d86ac36`](https://github.com/TanStack/query/commit/d86ac36663e3757a0ad35b5ead5f1d25dfb1b15d)]:
  - @tanstack/svelte-query@6.2.5
  - @tanstack/query-devtools@5.103.3

## 6.2.4

### Patch Changes

- [#11009](https://github.com/TanStack/query/pull/11009) [`535cd61`](https://github.com/TanStack/query/commit/535cd61221bbe9f663a3f9789d175d8c82c7ff68) - fix(svelte-query-devtools): update the devtools instance when options change after mount

- Updated dependencies []:
  - @tanstack/svelte-query@6.2.4

## 6.2.3

### Patch Changes

- [#10636](https://github.com/TanStack/query/pull/10636) [`847f471`](https://github.com/TanStack/query/commit/847f471e37c865a488ba891d9bac7a17af73e918) - Add theme option support to the floating devtools.

- Updated dependencies [[`1490a4b`](https://github.com/TanStack/query/commit/1490a4b2aef372bff00af88c31ab896646ce1e99)]:
  - @tanstack/svelte-query@6.2.3

## 6.2.2

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-devtools@5.103.2
  - @tanstack/svelte-query@6.2.2

## 6.2.1

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-devtools@5.103.1
  - @tanstack/svelte-query@6.2.1

## 6.2.0

### Patch Changes

- Updated dependencies [[`9567367`](https://github.com/TanStack/query/commit/9567367dd916fda01fc0d491348827225a011c49), [`f6ae1cc`](https://github.com/TanStack/query/commit/f6ae1ccdf74a61ea15e845d4643e6d4b0a0b7bdf)]:
  - @tanstack/query-devtools@5.103.0
  - @tanstack/svelte-query@6.2.0

## 6.1.48

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-devtools@5.102.8
  - @tanstack/svelte-query@6.1.48

## 6.1.47

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-devtools@5.102.7
  - @tanstack/svelte-query@6.1.47

## 6.1.46

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-devtools@5.102.6
  - @tanstack/svelte-query@6.1.46

## 6.1.45

### Patch Changes

- Updated dependencies [[`ef1eff1`](https://github.com/TanStack/query/commit/ef1eff1b62a657d6ff6f2af819c1cb8b73ad2af5)]:
  - @tanstack/query-devtools@5.102.5
  - @tanstack/svelte-query@6.1.45

## 6.1.44

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-devtools@5.102.4
  - @tanstack/svelte-query@6.1.44

## 6.1.43

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-devtools@5.102.3
  - @tanstack/svelte-query@6.1.43

## 6.1.42

### Patch Changes

- Updated dependencies [[`cafd540`](https://github.com/TanStack/query/commit/cafd540c02f78be260198c4e84d054390c02c6b8), [`320ed25`](https://github.com/TanStack/query/commit/320ed25caca4e219b53f778c59cbb380543a21f4), [`250050d`](https://github.com/TanStack/query/commit/250050d863d33fbc881c6e342c104d510403a9e1)]:
  - @tanstack/svelte-query@6.1.42

## 6.1.41

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-devtools@5.102.2
  - @tanstack/svelte-query@6.1.41

## 6.1.40

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-devtools@5.102.1
  - @tanstack/svelte-query@6.1.40

## 6.1.39

### Patch Changes

- Updated dependencies [[`6e3d521`](https://github.com/TanStack/query/commit/6e3d521fe54f78624e53c1c6f9cadd678504bee8), [`294d4e6`](https://github.com/TanStack/query/commit/294d4e62c4f7d674574a4903eef2a1bc3dd1413b), [`2215bb0`](https://github.com/TanStack/query/commit/2215bb031139cdc8a84751b37a485c38ca9d2b6e), [`1ef4208`](https://github.com/TanStack/query/commit/1ef42087c9a266c2137d2ef645cbcc662f60ac93)]:
  - @tanstack/svelte-query@6.1.39
  - @tanstack/query-devtools@5.102.0

## 6.1.38

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-devtools@5.101.4
  - @tanstack/svelte-query@6.1.38

## 6.1.37

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-devtools@5.101.3
  - @tanstack/svelte-query@6.1.37

## 6.1.36

### Patch Changes

- Updated dependencies [[`f5bf180`](https://github.com/TanStack/query/commit/f5bf180d933d8b8d9d9e7b845e55b26a3a413b07), [`25cdd97`](https://github.com/TanStack/query/commit/25cdd975fed4703d2ca5b600ca5ccd2b600b3dd8), [`ecd89c8`](https://github.com/TanStack/query/commit/ecd89c8faf7acc226f00633ea3a761d3ab842c1d), [`01c7634`](https://github.com/TanStack/query/commit/01c763444e3cf3dfa9744f13911aa1533cac3c29), [`49012db`](https://github.com/TanStack/query/commit/49012dbd5192dfe483d3b108b72ffaa7f2849e0f)]:
  - @tanstack/query-devtools@5.101.2
  - @tanstack/svelte-query@6.1.36

## 6.1.35

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-devtools@5.101.1
  - @tanstack/svelte-query@6.1.35

## 6.1.34

### Patch Changes

- Updated dependencies [[`3042860`](https://github.com/TanStack/query/commit/3042860e3c8731c94ca4dec0e277e415d0484fce), [`e631dc3`](https://github.com/TanStack/query/commit/e631dc3fa17bff71f413246b7a770a730016d346)]:
  - @tanstack/query-devtools@5.101.0
  - @tanstack/svelte-query@6.1.34

## 6.1.33

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-devtools@5.100.14
  - @tanstack/svelte-query@6.1.33

## 6.1.32

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-devtools@5.100.13
  - @tanstack/svelte-query@6.1.32

## 6.1.31

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-devtools@5.100.12
  - @tanstack/svelte-query@6.1.31

## 6.1.30

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-devtools@5.100.11
  - @tanstack/svelte-query@6.1.30

## 6.1.29

### Patch Changes

- Updated dependencies [[`4d130b9`](https://github.com/TanStack/query/commit/4d130b992d2ac396d75f921bfc530dd3a9d50577)]:
  - @tanstack/query-devtools@5.100.10
  - @tanstack/svelte-query@6.1.29

## 6.1.28

### Patch Changes

- Updated dependencies [[`3d21cac`](https://github.com/TanStack/query/commit/3d21cacdec3028b700c4c2e3e0ff8dbe7a235e8c)]:
  - @tanstack/query-devtools@5.100.9
  - @tanstack/svelte-query@6.1.28

## 6.1.27

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-devtools@5.100.8
  - @tanstack/svelte-query@6.1.27

## 6.1.26

### Patch Changes

- docs(devtools): align logo, panel, and 'buttonPosition' union descriptions across docs and JSDoc ([#10617](https://github.com/TanStack/query/pull/10617))

- Updated dependencies []:
  - @tanstack/query-devtools@5.100.7
  - @tanstack/svelte-query@6.1.26

## 6.1.25

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-devtools@5.100.6
  - @tanstack/svelte-query@6.1.25

## 6.1.24

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-devtools@5.100.5
  - @tanstack/svelte-query@6.1.24

## 6.1.23

### Patch Changes

- Updated dependencies [[`3d1a62e`](https://github.com/TanStack/query/commit/3d1a62e63bd864359e369bb21356fa80d043f2ba)]:
  - @tanstack/query-devtools@5.100.4
  - @tanstack/svelte-query@6.1.23

## 6.1.22

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-devtools@5.100.3
  - @tanstack/svelte-query@6.1.22

## 6.1.21

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-devtools@5.100.2
  - @tanstack/svelte-query@6.1.21

## 6.1.20

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-devtools@5.100.1
  - @tanstack/svelte-query@6.1.20

## 6.1.19

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-devtools@5.100.0
  - @tanstack/svelte-query@6.1.19

## 6.1.18

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-devtools@5.99.2
  - @tanstack/svelte-query@6.1.18

## 6.1.17

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-devtools@5.99.1
  - @tanstack/svelte-query@6.1.17

## 6.1.16

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-devtools@5.99.0
  - @tanstack/svelte-query@6.1.16

## 6.1.15

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-devtools@5.98.0
  - @tanstack/svelte-query@6.1.15

## 6.1.14

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-devtools@5.97.0
  - @tanstack/svelte-query@6.1.14

## 6.1.13

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-devtools@5.96.2
  - @tanstack/svelte-query@6.1.13

## 6.1.12

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-devtools@5.96.1
  - @tanstack/svelte-query@6.1.12

## 6.1.11

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-devtools@5.96.0
  - @tanstack/svelte-query@6.1.11

## 6.1.10

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-devtools@5.95.2
  - @tanstack/svelte-query@6.1.10

## 6.1.9

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-devtools@5.95.1
  - @tanstack/svelte-query@6.1.9

## 6.1.8

### Patch Changes

- Updated dependencies []:
  - @tanstack/query-devtools@5.95.0
  - @tanstack/svelte-query@6.1.8

## 6.1.7

### Patch Changes

- fix(\*): resolve issue about excluded build directory ([#10312](https://github.com/TanStack/query/pull/10312))

- Updated dependencies [[`4b6536d`](https://github.com/TanStack/query/commit/4b6536dfce99036f4e37f52943c6fed3ad0e0a18)]:
  - @tanstack/query-devtools@5.94.5
  - @tanstack/svelte-query@6.1.7

## 6.1.6

### Patch Changes

- chore: fixed version ([#10064](https://github.com/TanStack/query/pull/10064))

- Updated dependencies [[`4c75210`](https://github.com/TanStack/query/commit/4c75210ce8235fe3d39b67e1029eff11278927cc)]:
  - @tanstack/query-devtools@5.94.4
  - @tanstack/svelte-query@6.1.6

## 6.0.4

### Patch Changes

- Updated dependencies [[`83366c4`](https://github.com/TanStack/query/commit/83366c46a6825b5c591399c705d8128743c527dd)]:
  - @tanstack/query-devtools@5.93.0

## 6.0.3

### Patch Changes

- Updated dependencies [[`f9fc56a`](https://github.com/TanStack/query/commit/f9fc56a9b8724bcfae46f8f6cb229123478eb4db), [`0b29b6f`](https://github.com/TanStack/query/commit/0b29b6f877d4b3a6d05b1c85fb9cb1e6ea736291)]:
  - @tanstack/query-devtools@5.92.0
  - @tanstack/svelte-query@6.0.12

## 6.0.2

### Patch Changes

- Updated dependencies [[`b261b6f`](https://github.com/TanStack/query/commit/b261b6f29eee2a9bdbe1bc20035fe9b83b15376b)]:
  - @tanstack/query-devtools@5.91.1

## 6.0.1

### Patch Changes

- Updated dependencies [[`0e9d5b5`](https://github.com/TanStack/query/commit/0e9d5b565276f0de2a1a14ffbb079b5988581c27)]:
  - @tanstack/query-devtools@5.91.0

## 6.0.0

### Major Changes

- BREAKING: Migrate to svelte runes (signals). Requires [Svelte v5.25.0](https://github.com/sveltejs/svelte/releases/tag/svelte%405.25.0) or newer. Please see the [migration guide](https://tanstack.com/query/latest/docs/framework/svelte/migrate-from-v5-to-v6). ([#9694](https://github.com/TanStack/query/pull/9694))

### Patch Changes

- Updated dependencies [[`1056ba6`](https://github.com/TanStack/query/commit/1056ba63b30b9d9a66fa813c7d7fb1395e377c55)]:
  - @tanstack/svelte-query@6.0.0
