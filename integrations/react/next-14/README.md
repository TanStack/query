# TanStack React Query Next.js 14 Integration

Checks that `@tanstack/react-query` and `@tanstack/react-query-devtools` build with Next.js 14 and React 18 using the App Router.

## What it checks

- `app/providers.tsx` creates a `QueryClient` with `React.useState` and renders `QueryClientProvider` with `ReactQueryDevtools` in a client component.
- `app/page.tsx` is a server component that builds options with `queryOptions` and renders `app/client-component.tsx`, which reads a query with `useQuery`.
- `next.config.js` sets `eslint.ignoreDuringBuilds` and `typescript.ignoreBuildErrors`, so `next build` skips type checking. The `test:types` script type-checks instead with `tsc --noEmit`, against the React 19 types that the root `overrides` set.
- CI runs the `build` script (`next build`) and the `test:types` script.

To run it from the repository root:

- `pnpm nx run @tanstack/query-integration-react-next-14:build`
- `pnpm nx run @tanstack/query-integration-react-next-14:test:types`

## Known security advisories

`pnpm audit` reports advisories for `next@14.2.35`, the last Next.js 14 release. The fixes are only in Next.js 15 and 16, so there is no 14.x version to update to. The critical ones are remote code execution on a running server:

- [CVE-2026-75604](https://github.com/advisories/GHSA-p293-qw3h-jr36): servers hosted on Windows.
- [GHSA-2xp9-vwfh-vxw4](https://github.com/advisories/GHSA-2xp9-vwfh-vxw4): AVIF files in the Image Optimization API.
- [GHSA-2464-fhr4-w9xw](https://github.com/advisories/GHSA-2464-fhr4-w9xw): SVG files in the Image Optimization API.

They do not affect how this integration uses Next.js 14:

- The advisories need a running Next.js server that handles untrusted requests. This package only runs `next build`. It has no `dev` or `start` script.
- The package is private and is never published or deployed.
- The app does not use `next/image`, middleware, rewrites, or server actions.

Do not serve this app or copy it as a starting point. Use a patched Next.js version instead.

Do not update `next` to a newer major version here, because this integration checks Next.js 14 with React 18. It will be removed in TanStack Query v6, which requires React 19.
