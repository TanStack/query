---
'@tanstack/query-core': major
---

Partial key matching now agrees with `exact: true` by default. Without an `equalityFn`, it compares values as `hashKey` hashes them: a Date matches an equal Date, and `NaN` and `±Infinity` match `null`. A filter property set to `undefined` still matches only a key without that property. A cache with a custom `hashFn` and no `equalityFn` keeps strict equality; set both so that partial matching agrees with the hash.

Partial matching reads only a key's own properties. A filter with an own `__proto__` property no longer matches a key without one, and a filter property `constructor: undefined` matches a key without a `constructor` property.

`hashKey` preserves own `__proto__` properties, so distinct JSON query keys no longer share a cache entry. It is also faster for keys with objects: it writes the hash in one walk instead of copying each object with sorted keys first, and the hash text is unchanged.

A hydrated query takes the key the app builds it with, so its `queryFn` receives a `Date` or Temporal value in the key rather than the ISO string the transport turned it into.
