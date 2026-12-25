---
'@tanstack/query-devtools': patch
---

Raise the `solid-js` range to `^1.9.21`, which is published with npm provenance, so installs that use pnpm's `trustPolicy: no-downgrade` no longer resolve the rejected `1.9.20`.
