/*
# Query-key oracle

This oracle owns the promise that a query key names one cache entry by its
JSON value, and that query filters select entries by that same value. It is
checked through `setQueryData`, `getQueryData` and `queryCache.findAll`, and
owns `hashKey`, `hashKeyByOptions` and `partialMatchKey` in `src/utils.ts`.

```ts
setQueryData(['todos', { status: 'done', page: 1 }], 1) // → the entry of ['todos', { page: 1, status: 'done' }]
setQueryData(['todos', JSON.parse('{"__proto__":1}')], 2) // → its own entry, not the entry of ['todos', {}]
findAll({ queryKey: ['events', { from: new Date(0) }], exact: true }) // → the entry cached with new Date(0)
findAll({ queryKey: ['events', { from: new Date(0) }] }) // → that entry too: exact implies partial
findAll({ queryKey: ['todos'] }) // → every entry whose key starts with 'todos'
```

Why would `findAll({ queryKey: [new Date(0)] })` miss a query that
`exact: true` finds? Hashing sees a Date as its ISO string, as
`JSON.stringify` does, while partial matching compared it with `===`, so two
equal Dates built on different renders were different filter values.

## Terms

- **JSON value**: the value `JSON.stringify` writes for a key. A Date or a
  Temporal value is its ISO string, `NaN` and `±Infinity` are `null`, `-0`
  is `0`, `undefined` is `null` in an array and absent in an object, and
  object properties are unordered. An own `__proto__` property is an
  ordinary property of that value.
- **Entry of a key**: the entry whose stored key, the first key written to
  it, has the same JSON value.
- **Containment**: a filter is contained in a key when, by JSON value, each
  element of a filter array matches the key's element at the same index,
  each own property of a filter object matches the key's property, and a
  filter property whose value is `undefined` matches only a key without
  that property.

## Laws

### Law 1: same key, same entry

For every two keys, `setQueryData` writes them to one entry if and only if
their JSON values are equal, including a key object changed in place
between two reads. Sources: "Query Keys are hashed deterministically" and
keys must be "serializable using JSON.stringify"
(docs/framework/react/guides/query-keys.md, line 6).

### Law 2: exact filter

For every key and filter, `findAll({ queryKey, exact: true })` returns the
entry whose JSON value equals the filter's. Source:
docs/framework/react/guides/filters.md, `exact`.

### Law 3: partial filter

For every key and filter, `findAll({ queryKey })` returns each entry whose
stored key contains the filter, and the exported `partialMatchKey(a, b)`
returns exactly true or false by the same rule. Sources:
docs/framework/react/guides/query-invalidation.md, "match multiple queries
by their prefix"; utils.test.tsx, undefined properties; issue #3741 for a
filter's `undefined` property.

### Law 4: exact implies partial

Whatever the exact filter returns, the partial filter returns too.

### Law 5: no throw

None of these calls throws for a key that `JSON.stringify` accepts.

### Law 6: a custom hashFn matches strictly

When a cache sets its own `hashFn` but no `equalityFn`, partial query and
mutation filters compare values with `===`: the JSON-value default agrees
only with the default hasher. Decision by Ciarán Curley, 2026-12-11.
Query and mutation defaults use the same comparison, with the registered
key acting as the filter for each lookup.

### Law 7: hash text

For every key, `hashKey(key)` is the text `JSON.stringify` writes for the
key with the properties of every JSON object sorted: array-index names
first in numeric order, then the other names by code unit. The text depends
only on the key's JSON value, so a server and a client compute the same
hash. Sorting class fields can change older hashes when fields were
declared out of order. See queryKey.test.tsx for the bulk update that would
otherwise create a second entry after a JSON round trip.

### Law 8: hashes agree after hydration

The hash a server computes is the hash a client computes. `hydrate`
restores each query under the server's stored hash and the key that
`JSON.parse` returns, so a Date in a hydrated key is a string until Law 9
applies. Reads, exact and partial filters, and a query built on the client
with a key built anew must find the hydrated entry and add none.

### Law 9: the client's key types

Once the app builds a hydrated query with its own key, both the query
and its `queryFn` receive the app's key types, even after a bulk update
with the stored key. A Date stays a Date and a Temporal value keeps
its Temporal type. Decision by Ciarán Curley, 2026-12-11. The class
instance case is covered by queryKey.test.tsx as well.
Each restored entry emits `queryKeyChanged` once when the app replaces
the transported key. Subscribers can then recheck predicates that depend
on the type of a key value, even if the query state stays the same.

## Model and histories

The model computes each key's JSON value from a description of the key,
groups the written keys by it, and predicts every read and both filter
results. The histories write up to three keys, then read each one back from
a freshly built copy and filter with a key derived from one of them: an
equal copy with its object properties reversed, a prefix, the same key with
object properties dropped, set to `undefined` or set to `null`, or an
unrelated key. Constructed histories reach Dates, Temporal values, `NaN`, an
own `__proto__`, null-prototype objects and objects whose prototype has no
`constructor`, integer-like property names, `undefined` and `null`
properties in filters, a key changed in place, classes with enumerable fields,
and serializers that return primitives, objects, arrays or their position. `hashKey` and
`partialMatchKey` each keep a shortcut for values that are not objects; a
work bound holds both.

## Limits

- Apart from Law 6, only the default `hashFn` and `equalityFn` are checked.
- Keys hold strings, finite and non-finite numbers, booleans, `null`,
  `undefined`, Dates, Temporal values (`Instant`, `PlainDate`,
  `ZonedDateTime`, from `@js-temporal/polyfill`), arrays and plain or
  null-prototype objects. Generated classes either have enumerable fields,
  serialize to a scalar, array or object (including nested serializers), or
  return the property name or index. Hooks are stable and side-effect free.
  Other classes, functions, symbols, BigInts, Maps, Sets, boxed primitives
  and circular keys are outside the generated domain.
- Only Law 6 drives mutation filters and query and mutation defaults.
- `matchQuery` is driven but not owned: its other filters (type, stale,
  fetchStatus, predicate) belong to a filters oracle.
*/
import { Temporal } from '@js-temporal/polyfill'
import { differs, oracleProperty, pass, violation } from '@tanstack/oracles'
import fc from 'fast-check'
import { dehydrate, hydrate } from '../hydration'
import { Mutation } from '../mutation'
import { MutationCache } from '../mutationCache'
import { QueryCache } from '../queryCache'
import { QueryClient } from '../queryClient'
import { hashKey, partialMatchKey } from '../utils'
import type { Observation, Verdict } from '@tanstack/oracles'

// A key is described as data, so that histories shrink and print, and every
// read can build a fresh copy of it, as an app does on each render.
type Node =
  | { readonly t: 'json'; readonly value: Payload }
  | { readonly t: 'position' }
  | { readonly t: 'date'; readonly ms: number }
  | { readonly t: 'temporal'; readonly kind: TemporalKind; readonly ms: number }
  | Payload
// A hook's immediate result has no further hook. Its children can have any.
type Payload =
  | { readonly t: 'str'; readonly v: string }
  | { readonly t: 'num'; readonly v: number }
  | { readonly t: 'bool'; readonly v: boolean }
  | { readonly t: 'null' }
  | { readonly t: 'undef' }
  | { readonly t: 'arr'; readonly items: ReadonlyArray<Node> }
  | {
      readonly t: 'obj'
      readonly proto: Proto
      readonly entries: ReadonlyArray<readonly [string, Node]>
    }
type KeyDesc = ReadonlyArray<Node>
type TemporalKind = 'Instant' | 'PlainDate' | 'ZonedDateTime'
// Temporal values have no own properties, and valueOf throws.
const temporalOf = (n: { kind: TemporalKind; ms: number }) => {
  const instant = Temporal.Instant.fromEpochMilliseconds(n.ms)
  return n.kind === 'Instant'
    ? instant
    : n.kind === 'PlainDate'
      ? instant.toZonedDateTimeISO('UTC').toPlainDate()
      : instant.toZonedDateTimeISO('UTC')
}
// 'chain' is an object whose prototype is a null-prototype object, as some
// query-string parsers return.
type Proto = 'object' | 'null' | 'chain' | 'class'
type FilterMode = 'copy' | 'prefix' | 'drop' | 'unset' | 'nullify' | 'other'
type History = {
  readonly keys: ReadonlyArray<KeyDesc>
  readonly filter: {
    readonly from: number
    readonly mode: FilterMode
    readonly cut: number
    readonly other: KeyDesc
  }
  readonly reread: boolean
}
type Plan = {
  readonly keys: ReadonlyArray<KeyDesc>
  readonly filter: KeyDesc
  readonly reread: boolean
}
type Expected = {
  sets: Array<number>
  entries: number
  read: Array<number>
  exact: Array<number>
  partial: Array<number>
  direct: Array<Array<[boolean, boolean]>>
  reread: Array<number> | null
  hash: Array<string>
}

// --- Histories -------------------------------------------------------------

// Small value pools make equal and nearly equal keys common. Property names
// include integer-like names, whose order JavaScript changes, and names that
// shadow Object.prototype.
const propName = fc.constantFrom(
  'page',
  'z',
  'a',
  'status',
  'filter',
  '9',
  '10',
  '__proto__',
  'constructor',
)
const scalar: fc.Arbitrary<Payload> = fc.oneof(
  fc.record({
    t: fc.constant('str' as const),
    v: fc.oneof(
      fc.constantFrom('todos', 'a', '', '9', '1', 'page'),
      fc.string({ maxLength: 3 }),
    ),
  }),
  fc.record({
    t: fc.constant('num' as const),
    v: fc.oneof(
      fc.integer({ min: -2, max: 10 }),
      fc.constantFrom(Number.NaN, Infinity, -Infinity, -0, 0.5),
    ),
  }),
  fc.record({ t: fc.constant('bool' as const), v: fc.boolean() }),
  fc.record({ t: fc.constant('null' as const) }),
  fc.record({ t: fc.constant('undef' as const) }),
)
const leaf: fc.Arbitrary<Node> = fc.oneof(
  scalar,
  fc.record({ t: fc.constant('position' as const) }),
  fc.record({
    t: fc.constant('date' as const),
    ms: fc.oneof(
      fc.constantFrom(0, 86_400_000),
      fc.integer({ min: -1e12, max: 4e12 }),
    ),
  }),
  fc.record({
    t: fc.constant('temporal' as const),
    kind: fc.constantFrom<TemporalKind>(
      'Instant',
      'PlainDate',
      'ZonedDateTime',
    ),
    ms: fc.oneof(
      fc.constantFrom(0, 86_400_000, 3_600_000),
      fc.integer({ min: -1e12, max: 4e12 }),
    ),
  }),
)
const node = fc.letrec<{ node: Node; payload: Payload }>((tie) => ({
  node: fc.oneof(
    { depthSize: 'small', withCrossShrink: true },
    leaf,
    tie('payload'),
    fc.record({ t: fc.constant('json' as const), value: tie('payload') }),
  ),
  payload: fc.oneof(
    { depthSize: 'small', withCrossShrink: true },
    scalar,
    fc.record({
      t: fc.constant('arr' as const),
      items: fc.array(tie('node'), { maxLength: 3 }),
    }),
    fc.record({
      t: fc.constant('obj' as const),
      proto: fc.constantFrom<Proto>('object', 'null', 'chain', 'class'),
      entries: fc.array(fc.tuple(propName, tie('node')), { maxLength: 3 }),
    }),
  ),
})).node
const keyArb: fc.Arbitrary<KeyDesc> = fc.array(node, { maxLength: 3 })
const historyArb: fc.Arbitrary<History> = fc.record({
  keys: fc.array(keyArb, { minLength: 1, maxLength: 3 }),
  filter: fc.record({
    from: fc.nat({ max: 2 }),
    mode: fc.constantFrom<FilterMode>(
      'copy',
      'prefix',
      'drop',
      'unset',
      'nullify',
      'other',
    ),
    cut: fc.nat({ max: 7 }),
    other: keyArb,
  }),
  reread: fc.boolean(),
})

// The filter is derived from one written key, so filters that match are as
// common as filters that do not.
const reverseProps = (n: Node): Node =>
  n.t === 'arr'
    ? { t: 'arr', items: n.items.map(reverseProps) }
    : n.t === 'obj'
      ? {
          t: 'obj',
          proto: n.proto,
          entries: [...n.entries]
            .reverse()
            .map(([k, v]): readonly [string, Node] => [k, reverseProps(v)]),
        }
      : n
function resolve(history: History): Plan {
  const { keys, filter } = history
  const source = keys[filter.from % keys.length]!
  // Replaces the selected properties of each top-level object.
  const replaceProps = (by: Node): KeyDesc =>
    source.map((n) =>
      n.t === 'obj'
        ? {
            ...n,
            entries: n.entries.map(([k, v], j): readonly [string, Node] => [
              k,
              ((filter.cut >> j) & 1) === 1 ? by : v,
            ]),
          }
        : n,
    )
  const derived: Record<FilterMode, () => KeyDesc> = {
    copy: () => source.map(reverseProps),
    prefix: () => source.slice(0, filter.cut % (source.length + 1)),
    drop: () =>
      source.map((n) =>
        n.t === 'obj'
          ? {
              ...n,
              entries: n.entries.filter(
                (_, j) => ((filter.cut >> j) & 1) === 0,
              ),
            }
          : n,
      ),
    unset: () => replaceProps({ t: 'undef' }),
    nullify: () => replaceProps({ t: 'null' }),
    other: () => filter.other,
  }
  return { keys, filter: derived[filter.mode](), reread: history.reread }
}

// --- Model -----------------------------------------------------------------

// The JSON value of a node as a canonical string: equal strings mean equal
// JSON values. `undefined` is `null` in an array and absent (undefined here)
// in an object.
// JSON.stringify writes array-index names ("0" to "4294967294") first, in
// numeric order, then the other names; hashKey sorts those by code unit.
const arrayIndex = (name: string): number =>
  /^(?:0|[1-9]\d*)$/.test(name) && Number(name) < 4294967295
    ? Number(name)
    : Infinity
const jsonOrder = (a: string, b: string): number =>
  arrayIndex(a) - arrayIndex(b) || (a < b ? -1 : a > b ? 1 : 0)
const props = (n: Node & { t: 'obj' }): Map<string, Node> =>
  new Map(n.entries.map(([k, v]) => [k, v]))
// The model reads descriptions only. A direct partialMatchKey call on an
// element has its own root, so its serializer sees '' instead of the index.
const atPosition = (n: Node, name: string) =>
  n.t === 'position' ? str(name) : n.t === 'json' ? n.value : n
function canon(n: Node, inArray: boolean, name = ''): string | undefined {
  switch (n.t) {
    case 'json':
    case 'position':
      return canon(atPosition(n, name), inArray)
    case 'str':
      return JSON.stringify(n.v)
    case 'num':
      return Number.isFinite(n.v) ? String(n.v === 0 ? 0 : n.v) : 'null'
    case 'bool':
      return String(n.v)
    case 'null':
      return 'null'
    case 'undef':
      return inArray ? 'null' : undefined
    case 'date':
      return JSON.stringify(new Date(n.ms).toISOString())
    case 'temporal':
      return JSON.stringify(temporalOf(n).toJSON())
    case 'arr':
      return `[${n.items.map((item, i) => canon(item, true, String(i))).join(',')}]`
    case 'obj': {
      const fields = [...props(n)]
        .map(([k, v]) => [k, canon(v, false, k)] as const)
        .filter(([, c]) => c !== undefined)
        .sort(([a], [b]) => jsonOrder(a, b))
      return `{${fields.map(([k, c]) => `${JSON.stringify(k)}:${c}`).join(',')}}`
    }
  }
}
const keyCanon = (key: KeyDesc) => canon({ t: 'arr', items: key }, true)!

// Containment of a filter in a key, by JSON value.
const inArray = (n: Node | undefined): Node | undefined =>
  n?.t === 'undef' ? { t: 'null' } : n
function contains(k: Node | undefined, f: Node, name = ''): boolean {
  k = k && atPosition(k, name)
  f = atPosition(f, name)
  if (f.t === 'arr')
    return (
      k?.t === 'arr' &&
      f.items.length <= k.items.length &&
      f.items.every((fi, i) => contains(k.items[i], fi, String(i)))
    )
  if (f.t === 'obj') {
    if (k?.t !== 'obj') return false
    const kp = props(k)
    return [...props(f)].every(([p, fv]) => {
      const field = kp.get(p)
      const kv = field && atPosition(field, p)
      const filter = atPosition(fv, p)
      const present = kv !== undefined && kv.t !== 'undef'
      return filter.t === 'undef' ? !present : present && contains(kv, filter)
    })
  }
  return (
    k !== undefined &&
    k.t !== 'arr' &&
    k.t !== 'obj' &&
    canon(k, true) === canon(f, true)
  )
}

// The whole key and filter, then their elements at each shared index.
function pairs(key: KeyDesc, filter: KeyDesc): Array<[Node, Node]> {
  const shared = Math.min(key.length, filter.length)
  return [
    [
      { t: 'arr', items: key },
      { t: 'arr', items: filter },
    ],
    ...key
      .slice(0, shared)
      .map((k, i): [Node, Node] => [inArray(k)!, inArray(filter[i])!]),
  ]
}

const ascending = (xs: Array<number>) => [...xs].sort((a, b) => a - b)
function model(plan: Plan): Expected {
  // Each entry keeps the first key written to it, and the last data.
  const entries: Array<{ canon: string; stored: KeyDesc; data: number }> = []
  const entryOf = (key: KeyDesc) =>
    entries.find((e) => e.canon === keyCanon(key))
  plan.keys.forEach((key, i) => {
    const entry = entryOf(key)
    if (entry) entry.data = i
    else entries.push({ canon: keyCanon(key), stored: key, data: i })
  })
  const read = (key: KeyDesc) => entryOf(key)!.data
  const filter: Node = { t: 'arr', items: plan.filter }
  return {
    sets: plan.keys.map((_, i) => i),
    entries: entries.length,
    read: plan.keys.map(read),
    exact: ascending(
      entries
        .filter((e) => e.canon === keyCanon(plan.filter))
        .map((e) => e.data),
    ),
    partial: ascending(
      entries
        .filter((e) => contains({ t: 'arr', items: e.stored }, filter))
        .map((e) => e.data),
    ),
    // Whole keys first, then each pair of elements at the same index.
    direct: plan.keys.map((key) =>
      pairs(key, plan.filter).map(([k, f]): [boolean, boolean] => [
        contains(k, f),
        contains(f, k),
      ]),
    ),
    hash: plan.keys.map(keyCanon),
    reread:
      plan.reread && plan.keys.length >= 2
        ? [read(plan.keys[0]!), read(plan.keys.at(-1)!)]
        : null,
  }
}

// --- Driver ----------------------------------------------------------------

class Fields {}
class Serialized {
  constructor(readonly value: unknown) {}
  toJSON() {
    return this.value
  }
}
class Position {
  toJSON(name: string) {
    return name
  }
}

function build(n: Node): unknown {
  switch (n.t) {
    case 'json':
      return new Serialized(build(n.value))
    case 'position':
      return new Position()
    case 'undef':
      return undefined
    case 'date':
      return new Date(n.ms)
    case 'temporal':
      return temporalOf(n)
    case 'arr':
      return n.items.map(build)
    case 'obj': {
      const o: Record<string, unknown> =
        n.proto === 'class'
          ? new Fields()
          : n.proto === 'object'
            ? {}
            : Object.create(n.proto === 'null' ? null : Object.create(null))
      // defineProperty makes "__proto__" an own property, as JSON.parse does.
      for (const [k, v] of n.entries)
        Object.defineProperty(o, k, {
          value: build(v),
          enumerable: true,
          writable: true,
          configurable: true,
        })
      return o
    }
    case 'null':
      return null
    default:
      return n.v
  }
}
const buildKey = (key: KeyDesc) => key.map(build)
// Turns an existing key object into another key in place, reusing every
// array and object it can, as code that edits a filters object does.
function morph(target: unknown, n: Node): unknown {
  if (n.t === 'arr' && Array.isArray(target)) {
    const items = n.items.map((item, i) => morph(target[i], item))
    target.length = 0
    target.push(...items)
    return target
  }
  if (
    n.t === 'obj' &&
    !(target instanceof Serialized || target instanceof Position) &&
    Object.prototype.toString.call(target) === '[object Object]'
  ) {
    const o = target as Record<string, unknown>
    const old = { ...o }
    for (const k of Object.keys(o)) delete o[k]
    for (const [k, v] of n.entries)
      Object.defineProperty(o, k, {
        value: morph(Object.hasOwn(old, k) ? old[k] : undefined, v),
        enumerable: true,
        writable: true,
        configurable: true,
      })
    return o
  }
  return build(n)
}

// Production errors are observations, so Law 5 can reject them.
function attempt<T>(fn: () => T): T | { error: string } {
  try {
    return fn()
  } catch (error) {
    return {
      error:
        error instanceof Error
          ? `${error.name}: ${error.message}`
          : String(error),
    }
  }
}
function driver(
  plan: Plan,
  observe: (checkpoint: string, value: unknown) => void,
) {
  // gcTime: Infinity schedules no garbage-collection timer, so the work
  // bounds can count this test's work (a test with a timer is not judged).
  const client = new QueryClient({
    defaultOptions: { queries: { gcTime: Infinity } },
  })
  const cache = client.getQueryCache()
  const find = (exact: boolean) =>
    attempt(() =>
      ascending(
        cache
          .findAll({ queryKey: buildKey(plan.filter), exact })
          .map((q) => q.state.data as number),
      ),
    )
  observe(
    'sets',
    plan.keys.map((key, i) =>
      attempt(() => (client.setQueryData(buildKey(key), i), i)),
    ),
  )
  observe('entries', cache.getAll().length)
  observe(
    'hash',
    plan.keys.map((key) => attempt(() => hashKey(buildKey(key)))),
  )
  observe(
    'read',
    plan.keys.map((key) =>
      attempt(() => client.getQueryData(buildKey(key)) ?? null),
    ),
  )
  observe('exact', find(true))
  observe('partial', find(false))
  // The exported function, called directly in both directions: its result
  // is exactly true or false, not only truthy or falsy.
  observe(
    'direct',
    plan.keys.map((key) =>
      attempt(() =>
        pairs(key, plan.filter).map(([k, f]) => [
          partialMatchKey(build(k), build(f)),
          partialMatchKey(build(f), build(k)),
        ]),
      ),
    ),
  )
  if (plan.reread && plan.keys.length >= 2) {
    const reused = buildKey(plan.keys[0]!)
    const first = attempt(() => client.getQueryData(reused) ?? null)
    morph(reused, { t: 'arr', items: plan.keys.at(-1)! })
    observe('reread', [
      first,
      attempt(() => client.getQueryData(reused) ?? null),
    ])
  } else observe('reread', null)
  client.clear()
}

// --- Check -----------------------------------------------------------------

const seen = (observations: ReadonlyArray<Observation>, checkpoint: string) =>
  observations.find((o) => o.checkpoint === checkpoint)?.value
const compare =
  <TExpected extends Expected>(
    law: string,
    checkpoints: ReadonlyArray<keyof TExpected & string>,
  ) =>
  (
    _: Plan,
    observations: ReadonlyArray<Observation>,
    expected: TExpected,
  ): Verdict => {
    for (const c of checkpoints) {
      const verdict = differs(c, law, seen(observations, c), expected[c])
      if (verdict) return verdict
    }
    return pass
  }
const isError = (v: unknown): boolean =>
  Array.isArray(v)
    ? v.some(isError)
    : typeof v === 'object' && v !== null && 'error' in v

// --- Reach -----------------------------------------------------------------

const anyNode = (key: KeyDesc, test: (n: Node) => boolean): boolean => {
  const walk = (n: Node): boolean =>
    test(n) ||
    (n.t === 'json' && walk(n.value)) ||
    (n.t === 'arr' && n.items.some(walk)) ||
    (n.t === 'obj' && n.entries.some(([, v]) => walk(v)))
  return key.some(walk)
}
const states = [
  'shared entry',
  'exact hit',
  'prefix only',
  'class fields',
  'serialized scalar',
  'serialized object',
  'serialized array',
  'position in filter',
  'date in filter',
  'temporal in filter',
  'NaN in filter',
  'own __proto__',
  'null-prototype object',
  'prototype without constructor',
  'integer-like properties',
  'undefined property in filter',
  'null filter property',
  'key changed in place',
] as const
function reached(plan: Plan, _: unknown, expected: Expected): Array<string> {
  const all = [...plan.keys, plan.filter]
  const reach: Array<string> = []
  if (expected.entries < new Set(plan.keys.map((k) => JSON.stringify(k))).size)
    reach.push('shared entry')
  if (expected.exact.length > 0) reach.push('exact hit')
  if (expected.partial.length > expected.exact.length) reach.push('prefix only')
  for (const key of all) {
    anyNode(key, (n) => {
      if (n.t === 'obj' && n.proto === 'class') reach.push('class fields')
      if (n.t === 'json') {
        reach.push(
          n.value.t === 'arr'
            ? 'serialized array'
            : n.value.t === 'obj'
              ? 'serialized object'
              : 'serialized scalar',
        )
      }
      return false
    })
  }
  if (anyNode(plan.filter, (n) => n.t === 'position'))
    reach.push('position in filter')
  if (anyNode(plan.filter, (n) => n.t === 'date')) reach.push('date in filter')
  if (anyNode(plan.filter, (n) => n.t === 'temporal'))
    reach.push('temporal in filter')
  if (anyNode(plan.filter, (n) => n.t === 'num' && Number.isNaN(n.v)))
    reach.push('NaN in filter')
  if (
    all.some((k) =>
      anyNode(
        k,
        (n) => n.t === 'obj' && n.entries.some(([p]) => p === '__proto__'),
      ),
    )
  )
    reach.push('own __proto__')
  if (all.some((k) => anyNode(k, (n) => n.t === 'obj' && n.proto === 'null')))
    reach.push('null-prototype object')
  if (all.some((k) => anyNode(k, (n) => n.t === 'obj' && n.proto === 'chain')))
    reach.push('prototype without constructor')
  if (
    all.some((k) =>
      anyNode(
        k,
        (n) =>
          n.t === 'obj' &&
          n.entries.some(([p]) => p === '9') &&
          n.entries.some(([p]) => p === '10'),
      ),
    )
  )
    reach.push('integer-like properties')
  if (
    anyNode(
      plan.filter,
      (n) => n.t === 'obj' && n.entries.some(([, v]) => v.t === 'undef'),
    )
  )
    reach.push('undefined property in filter')
  if (
    anyNode(
      plan.filter,
      (n) => n.t === 'obj' && n.entries.some(([, v]) => v.t === 'null'),
    )
  )
    reach.push('null filter property')
  if (expected.reread) reach.push('key changed in place')
  return [...new Set(reach)]
}

// Each constructed history pins one edge. They are literals the arbitrary
// can generate, so they ignore the generated base.
const str = (v: string): Payload => ({ t: 'str', v })
const num = (v: number): Payload => ({ t: 'num', v })
const obj = (
  entries: ReadonlyArray<readonly [string, Node]>,
  proto: Proto = 'object',
): Payload => ({
  t: 'obj',
  proto,
  entries,
})
const copyOf = (from: number): History['filter'] => ({
  from,
  mode: 'copy',
  cut: 0,
  other: [],
})
const serialized = (value: Payload): Node => ({ t: 'json', value })
const constructed = [
  {
    name: 'class fields share a hash with their transported object',
    enters: ['class fields', 'exact hit', 'shared entry'],
    build: (): History => ({
      keys: [
        [
          obj(
            [
              ['z', num(2)],
              ['a', num(1)],
            ],
            'class',
          ),
        ],
        [
          obj([
            ['a', num(1)],
            ['z', num(2)],
          ]),
        ],
      ],
      filter: copyOf(0),
      reread: false,
    }),
  },
  {
    name: 'a serializer returns an object containing a serialized array',
    enters: [
      'serialized object',
      'serialized array',
      'serialized scalar',
      'prefix only',
    ],
    build: (): History => ({
      keys: [
        [
          serialized(
            obj([
              [
                'page',
                serialized({ t: 'arr', items: [serialized(num(1)), num(2)] }),
              ],
              ['status', str('a')],
            ]),
          ),
        ],
      ],
      filter: {
        from: 0,
        mode: 'other',
        cut: 0,
        other: [obj([['page', { t: 'arr', items: [num(1)] }]])],
      },
      reread: false,
    }),
  },
  {
    name: 'a serializer reads its property name and array index',
    enters: ['position in filter', 'exact hit', 'shared entry'],
    build: (): History => ({
      keys: [
        [obj([['page', { t: 'position' }]]), { t: 'position' }],
        [obj([['page', str('page')]]), str('1')],
      ],
      filter: copyOf(0),
      reread: false,
    }),
  },
  {
    name: 'a serializer returns undefined in an object and an array',
    enters: ['serialized scalar', 'exact hit', 'shared entry'],
    build: (): History => ({
      keys: [
        [
          obj([['page', serialized({ t: 'undef' })]]),
          serialized({ t: 'undef' }),
        ],
        [obj([]), { t: 'null' }],
      ],
      filter: copyOf(0),
      reread: false,
    }),
  },
  {
    name: 'reordered properties share an entry',
    enters: ['shared entry', 'exact hit'],
    build: (): History => ({
      keys: [
        [
          str('todos'),
          obj([
            ['page', num(1)],
            ['status', str('a')],
          ]),
        ],
        [
          str('todos'),
          obj([
            ['status', str('a')],
            ['page', num(1)],
          ]),
        ],
      ],
      filter: copyOf(0),
      reread: false,
    }),
  },
  {
    name: 'a Date in the filter',
    enters: ['date in filter', 'exact hit'],
    build: (): History => ({
      keys: [[str('todos'), obj([['filter', { t: 'date', ms: 0 }]])]],
      filter: copyOf(0),
      reread: false,
    }),
  },
  {
    name: 'a different Date in the filter',
    enters: ['date in filter'],
    build: (): History => ({
      keys: [[str('todos'), { t: 'date', ms: 0 }]],
      filter: {
        from: 0,
        mode: 'other',
        cut: 0,
        other: [str('todos'), { t: 'date', ms: 86_400_000 }],
      },
      reread: false,
    }),
  },
  {
    name: 'a Temporal value in the filter',
    enters: ['temporal in filter', 'exact hit'],
    build: (): History => ({
      keys: [
        [
          str('todos'),
          obj([['filter', { t: 'temporal', kind: 'PlainDate', ms: 0 }]]),
          { t: 'temporal', kind: 'ZonedDateTime', ms: 3_600_000 },
        ],
      ],
      filter: copyOf(0),
      reread: false,
    }),
  },
  {
    name: 'a different Temporal value in the filter',
    enters: ['temporal in filter'],
    build: (): History => ({
      keys: [[str('todos'), { t: 'temporal', kind: 'Instant', ms: 0 }]],
      filter: {
        from: 0,
        mode: 'other',
        cut: 0,
        other: [str('todos'), { t: 'temporal', kind: 'Instant', ms: 1 }],
      },
      reread: false,
    }),
  },
  {
    name: 'NaN in the filter',
    enters: ['NaN in filter', 'exact hit'],
    build: (): History => ({
      keys: [[str('a'), num(Number.NaN)]],
      filter: copyOf(0),
      reread: false,
    }),
  },
  {
    name: 'an own __proto__ property',
    enters: ['own __proto__', 'exact hit'],
    build: (): History => ({
      keys: [
        [
          str('todos'),
          obj([
            ['__proto__', str('a')],
            ['page', num(1)],
          ]),
        ],
        [str('todos'), obj([['page', num(1)]])],
      ],
      filter: copyOf(1),
      reread: false,
    }),
  },
  {
    name: 'a null-prototype object',
    enters: ['null-prototype object', 'shared entry', 'exact hit'],
    build: (): History => ({
      keys: [
        [str('todos'), obj([['page', num(1)]], 'null')],
        [str('todos'), obj([['page', num(1)]])],
      ],
      filter: copyOf(0),
      reread: false,
    }),
  },
  {
    name: 'a prototype without a constructor',
    enters: ['prototype without constructor', 'shared entry', 'exact hit'],
    build: (): History => ({
      keys: [
        [
          str('todos'),
          obj(
            [
              ['page', num(1)],
              ['status', str('a')],
            ],
            'chain',
          ),
        ],
        [
          str('todos'),
          obj(
            [
              ['status', str('a')],
              ['page', num(1)],
            ],
            'chain',
          ),
        ],
      ],
      filter: copyOf(0),
      reread: false,
    }),
  },
  {
    name: 'an undefined filter property against null',
    enters: ['undefined property in filter'],
    build: (): History => ({
      keys: [[str('todos'), obj([['filter', { t: 'null' }]])]],
      filter: { from: 0, mode: 'unset', cut: 1, other: [] },
      reread: false,
    }),
  },
  {
    name: 'a null filter property against a missing one',
    enters: ['null filter property'],
    build: (): History => ({
      keys: [[str('todos'), obj([['filter', { t: 'undef' }]])]],
      filter: { from: 0, mode: 'nullify', cut: 1, other: [] },
      reread: false,
    }),
  },
  {
    name: 'integer-like property names',
    enters: ['integer-like properties', 'shared entry', 'exact hit'],
    build: (): History => ({
      keys: [
        [
          str('a'),
          obj([
            ['10', num(1)],
            ['9', num(2)],
          ]),
        ],
        [
          str('a'),
          obj([
            ['9', num(2)],
            ['10', num(1)],
          ]),
        ],
      ],
      filter: copyOf(1),
      reread: false,
    }),
  },
  {
    name: 'a prefix filter',
    enters: ['prefix only'],
    build: (): History => ({
      keys: [[str('todos'), num(1), str('a')]],
      filter: { from: 0, mode: 'prefix', cut: 1, other: [] },
      reread: false,
    }),
  },
  {
    name: 'an undefined property in the filter',
    enters: ['undefined property in filter', 'exact hit'],
    build: (): History => ({
      keys: [
        [str('todos'), obj([['filter', obj([['status', str('a')]])]])],
        [str('todos'), obj([])],
      ],
      filter: {
        from: 0,
        mode: 'other',
        cut: 0,
        other: [str('todos'), obj([['filter', { t: 'undef' }]])],
      },
      reread: false,
    }),
  },
  {
    // The key lacks __proto__, so its inherited Object.prototype is no match.
    name: 'an own __proto__ filter property against a key without one',
    enters: ['own __proto__'],
    build: (): History => ({
      keys: [[str('todos'), obj([])]],
      filter: {
        from: 0,
        mode: 'other',
        cut: 0,
        other: [str('todos'), obj([['__proto__', obj([])]])],
      },
      reread: false,
    }),
  },
  {
    // The key lacks constructor, so an undefined filter value matches it.
    name: 'an undefined constructor filter property',
    enters: ['undefined property in filter'],
    build: (): History => ({
      keys: [[str('todos'), obj([['page', num(1)]])]],
      filter: {
        from: 0,
        mode: 'other',
        cut: 0,
        other: [str('todos'), obj([['constructor', { t: 'undef' }]])],
      },
      reread: false,
    }),
  },
  {
    name: 'a key changed in place',
    enters: ['key changed in place'],
    build: (): History => ({
      keys: [
        [str('todos'), obj([['page', num(1)]])],
        [str('todos'), obj([['page', num(2)]])],
      ],
      filter: copyOf(0),
      reread: true,
    }),
  },
]

// --- Laws ------------------------------------------------------------------

const histories = {
  arbitrary: historyArb,
  states,
  runs: 100,
  fixedSeeds: [20261210],
  constructed,
}
const limits =
  'Default hashFn and equalityFn only. Keys hold strings, numbers, booleans, null, undefined, Dates, Temporal Instant, PlainDate and ZonedDateTime values (polyfill), arrays, objects and classes with enumerable fields or stable toJSON methods returning scalars, arrays, objects or the property name. Functions, symbols, BigInts, Maps, Sets, boxed primitives, other classes and circular keys are outside the generated domain. Mutation keys are not driven.'

oracleProperty({
  id: 'query-key/L1-same-key-same-entry',
  owns: [
    'src/utils.ts#hashKey',
    'src/utils.ts#hashKeyByOptions',
    'src/utils.ts#partialMatchKey',
  ],
  law: {
    statement:
      'For every two keys, setQueryData writes them to one entry if and only if their JSON values are equal, also when a key object is changed in place between two reads.',
    authority:
      'docs/framework/react/guides/query-keys.md, "Query Keys are hashed deterministically" and line 6 ("serializable using JSON.stringify"). Approved by Ciarán Curley (GitHub DogPawHat), 2026-12-10.',
    limits,
  },
  histories,
  resolve,
  model,
  reached,
  driver,
  check: compare('Law 1: same key, same entry', [
    'sets',
    'entries',
    'read',
    'reread',
  ]),
  // hashKey skips the sorting replacer for keys without objects.
  work: { ratio: 1 },
  calibrations: [
    {
      name: 'reordered keys counted as two entries',
      law: 'Law 1: same key, same entry',
      history: { constructed: 'reordered properties share an entry' },
      corrupt: (trace) =>
        trace.map((o) => (o.checkpoint === 'entries' ? { ...o, value: 2 } : o)),
    },
  ],
})

oracleProperty({
  id: 'query-key/L2-exact-filter',
  owns: [
    'src/utils.ts#hashKey',
    'src/utils.ts#hashKeyByOptions',
    'src/utils.ts#partialMatchKey',
  ],
  law: {
    statement:
      "For every key and filter, findAll({ queryKey, exact: true }) returns the entry whose JSON value equals the filter key's, and no other.",
    authority:
      'docs/framework/react/guides/filters.md, `exact`. Approved by Ciarán Curley (GitHub DogPawHat), 2026-12-10.',
    limits,
  },
  histories,
  resolve,
  model,
  reached,
  driver,
  check: compare('Law 2: exact filter', ['exact']),
  calibrations: [
    {
      name: 'exact filter misses an equal Date',
      law: 'Law 2: exact filter',
      history: { constructed: 'a Date in the filter' },
      corrupt: (trace) =>
        trace.map((o) => (o.checkpoint === 'exact' ? { ...o, value: [] } : o)),
    },
  ],
})

oracleProperty({
  id: 'query-key/L3-partial-filter',
  owns: [
    'src/utils.ts#hashKey',
    'src/utils.ts#hashKeyByOptions',
    'src/utils.ts#partialMatchKey',
  ],
  law: {
    statement:
      'For every key and filter, findAll({ queryKey }) returns each entry whose stored key contains the filter by JSON value: array elements by index, object properties by name, and a filter property set to undefined only where the key lacks it. For every two keys a and b, and every two elements at the same index of a key and a filter, the exported partialMatchKey(a, b) returns exactly true if a contains b by the same rule, and exactly false otherwise.',
    authority:
      'docs/framework/react/guides/query-invalidation.md, "match multiple queries by their prefix"; utils.test.tsx, "should treat undefined object properties as matching missing properties"; issue #3741 (TkDodo) for undefined filter properties; partialMatchKey JSDoc, "@returns `true` if ...". Decision by Ciarán Curley (GitHub DogPawHat), 2026-12-10: partial matching compares values by their JSON value, so it always agrees with exact: true. Direct-call checkpoint approved by Ciarán Curley, 2026-12-11.',
    limits,
  },
  histories,
  resolve,
  model,
  reached,
  driver,
  check: compare('Law 3: partial filter', ['partial', 'direct']),
  // partialMatchKey returns early when a value is not an object.
  work: { ratio: 1 },
  calibrations: [
    {
      name: 'prefix filter misses its query',
      law: 'Law 3: partial filter',
      history: { constructed: 'a prefix filter' },
      corrupt: (trace) =>
        trace.map((o) =>
          o.checkpoint === 'partial' ? { ...o, value: [] } : o,
        ),
    },
  ],
})

oracleProperty({
  id: 'query-key/L4-exact-implies-partial',
  owns: [
    'src/utils.ts#hashKey',
    'src/utils.ts#hashKeyByOptions',
    'src/utils.ts#partialMatchKey',
  ],
  law: {
    statement:
      'For every key and filter, every entry that findAll({ queryKey, exact: true }) returns is also returned by findAll({ queryKey }).',
    authority:
      'Decision by Ciarán Curley (GitHub DogPawHat), 2026-12-10: partial matching always agrees with exact: true.',
    limits,
  },
  histories,
  resolve,
  model,
  reached,
  driver,
  // A relation between two observations: it needs no model.
  check: (_, observations) => {
    const exact = seen(observations, 'exact')
    const partial = seen(observations, 'partial')
    if (!Array.isArray(exact) || !Array.isArray(partial)) return pass
    const missing = exact.filter((d) => !partial.includes(d))
    return missing.length === 0
      ? pass
      : violation(
          'partial',
          `exact: true returns entries ${JSON.stringify(missing)} that the partial filter does not`,
          'Law 4: exact implies partial',
          { actual: partial, expected: exact },
        )
  },
  calibrations: [
    {
      name: 'partial filter drops the exact hit',
      law: 'Law 4: exact implies partial',
      history: { constructed: 'reordered properties share an entry' },
      corrupt: (trace) =>
        trace.map((o) =>
          o.checkpoint === 'partial' ? { ...o, value: [] } : o,
        ),
    },
  ],
})

oracleProperty({
  id: 'query-key/L5-no-throw',
  owns: [
    'src/utils.ts#hashKey',
    'src/utils.ts#hashKeyByOptions',
    'src/utils.ts#partialMatchKey',
  ],
  law: {
    statement:
      'For every key that JSON.stringify accepts, setQueryData, getQueryData and findAll return without throwing.',
    authority:
      'docs/framework/react/guides/query-keys.md line 6 ("As long as the query key is serializable using JSON.stringify ... you can use it"). Approved by Ciarán Curley (GitHub DogPawHat), 2026-12-10.',
    limits,
  },
  histories,
  resolve,
  model,
  reached,
  driver,
  check: (_, observations) => {
    const thrown = observations.find((o) => isError(o.value))
    return thrown
      ? violation(
          thrown.checkpoint,
          `a call threw: ${JSON.stringify(thrown.value)}`,
          'Law 5: no throw',
        )
      : pass
  },
  calibrations: [
    {
      name: 'getQueryData throws',
      law: 'Law 5: no throw',
      history: { constructed: 'a Date in the filter' },
      corrupt: (trace) =>
        trace.map((o) =>
          o.checkpoint === 'read'
            ? { ...o, value: [{ error: 'TypeError: boom' }] }
            : o,
        ),
    },
  ],
})

// --- Law 6: a custom hashFn without an equalityFn ---------------------------

// Containment with `===` for every value that is not an array or object.
function strictContains(k: Node | undefined, f: Node): boolean {
  if (f.t === 'arr')
    return (
      k?.t === 'arr' &&
      f.items.length <= k.items.length &&
      f.items.every((fi, i) => strictContains(k.items[i], fi))
    )
  if (f.t === 'obj') {
    if (k?.t !== 'obj' || k.proto === 'class' || f.proto === 'class')
      return false
    const kp = props(k)
    return [...props(f)].every(([p, fv]) => {
      const kv = kp.get(p)
      const present = kv !== undefined && kv.t !== 'undef'
      return fv.t === 'undef' ? !present : present && strictContains(kv, fv)
    })
  }
  if (k === undefined || k.t !== f.t) return false
  switch (f.t) {
    case 'str':
    case 'num':
    case 'bool':
      return (k as typeof f).v === f.v
    case 'null':
    case 'undef':
      return true
    case 'date':
    case 'temporal':
    case 'json':
    case 'position':
      // Each key is built anew, so instances are never the same object.
      return false
  }
}

type CustomExpected = Expected & {
  custom: Array<number>
  mutations: Array<number>
  queryDefaults: Array<boolean>
  mutationDefaults: Array<boolean>
}
function customModel(plan: Plan): CustomExpected {
  const expected = model(plan)
  const entries: Array<{ canon: string; stored: KeyDesc; data: number }> = []
  plan.keys.forEach((key, i) => {
    const entry = entries.find((e) => e.canon === keyCanon(key))
    if (entry) entry.data = i
    else entries.push({ canon: keyCanon(key), stored: key, data: i })
  })
  const filter: Node = { t: 'arr', items: plan.filter }
  // Defaults are checked for each original key, even when two keys share
  // a query cache entry.
  const matches = plan.keys.map((key) =>
    strictContains({ t: 'arr', items: key }, filter),
  )
  return {
    ...expected,
    custom: ascending(
      entries
        .filter((e) => strictContains({ t: 'arr', items: e.stored }, filter))
        .map((e) => e.data),
    ),
    mutations: matches.flatMap((match, i) => (match ? [i] : [])),
    queryDefaults: matches,
    mutationDefaults: matches,
  }
}

function customDriver(
  plan: Plan,
  observe: (checkpoint: string, value: unknown) => void,
) {
  // The same hash as the default, through a function the cache cannot tell
  // apart from any other custom hasher.
  const hashFn = (key: ReadonlyArray<unknown>) => hashKey(key)
  const client = new QueryClient({
    queryCache: new QueryCache({ queryKey: { hashFn } }),
    mutationCache: new MutationCache({ mutationKey: { hashFn } }),
    defaultOptions: {
      queries: { gcTime: Infinity },
      mutations: { gcTime: Infinity },
    },
  })
  plan.keys.forEach((key, i) => {
    attempt(() => client.setQueryData(buildKey(key), i))
    attempt(() =>
      Mutation.build(client, { mutationKey: buildKey(key), meta: { i } }),
    )
  })
  observe(
    'custom',
    attempt(() =>
      ascending(
        client
          .getQueryCache()
          .findAll({ queryKey: buildKey(plan.filter) })
          .map((q) => q.state.data as number),
      ),
    ),
  )
  observe(
    'mutations',
    attempt(() =>
      ascending(
        client
          .getMutationCache()
          .findAll({ mutationKey: buildKey(plan.filter) })
          .map((m) => m.options.meta!.i as number),
      ),
    ),
  )
  observe(
    'queryDefaults',
    attempt(() => {
      client.setQueryDefaults(buildKey(plan.filter), { retry: false })
      return plan.keys.map(
        (key) => client.getQueryDefaults(buildKey(key)).retry === false,
      )
    }),
  )
  observe(
    'mutationDefaults',
    attempt(() => {
      client.setMutationDefaults(buildKey(plan.filter), { retry: false })
      return plan.keys.map(
        (key) => client.getMutationDefaults(buildKey(key)).retry === false,
      )
    }),
  )
  client.clear()
}

oracleProperty({
  id: 'query-key/L6-custom-hash-strict-match',
  owns: [
    'src/utils.ts#partialMatchKey',
    'src/utils.ts#keyEqualityFn',
    'src/queryClient.ts#QueryClient.getQueryDefaults',
    'src/queryClient.ts#QueryClient.getMutationDefaults',
  ],
  law: {
    statement:
      'When a cache sets a hashFn but no equalityFn, query and mutation findAll, getQueryDefaults and getMutationDefaults match keys against the filter or registered key, comparing every value that is not an array or plain object with ===.',
    authority:
      'Roadmap to Query v6 (TanStack/query discussion #12669), "Replace queryKeyHashFn with global hashFn ... and add equalityFn": hashFn and equalityFn are configured together. Decision by Ciarán Curley (GitHub DogPawHat), 2026-12-11: the JSON-value default applies only with the default hashFn; a custom hashFn alone keeps strict equality.',
    limits:
      'The custom hashFn hashes as hashKey does, so only the matching rule differs. One registration per cache checks default selection. Merging registrations is outside this law. Same key domain as Laws 1 to 5.',
  },
  histories,
  resolve,
  model: customModel,
  reached,
  driver: customDriver,
  check: compare<CustomExpected>('Law 6: custom hash strict match', [
    'custom',
    'mutations',
    'queryDefaults',
    'mutationDefaults',
  ]),
  calibrations: [
    {
      name: 'query defaults match distinct Date instances',
      law: 'Law 6: custom hash strict match',
      history: { constructed: 'a Date in the filter' },
      corrupt: (trace) =>
        trace.map((o) =>
          o.checkpoint === 'queryDefaults' ? { ...o, value: [true] } : o,
        ),
    },
    {
      name: 'mutation defaults miss a prefix',
      law: 'Law 6: custom hash strict match',
      history: { constructed: 'a prefix filter' },
      corrupt: (trace) =>
        trace.map((o) =>
          o.checkpoint === 'mutationDefaults' ? { ...o, value: [false] } : o,
        ),
    },
    {
      name: 'mutation filter misses a prefix',
      law: 'Law 6: custom hash strict match',
      history: { constructed: 'a prefix filter' },
      corrupt: (trace) =>
        trace.map((o) =>
          o.checkpoint === 'mutations' ? { ...o, value: [] } : o,
        ),
    },
  ],
})

oracleProperty({
  id: 'query-key/L7-hash-text',
  owns: ['src/utils.ts#hashKey', 'src/utils.ts#hashKeyByOptions'],
  law: {
    statement:
      'For every key, hashKey(key) is the text JSON.stringify writes for the key with the properties of every JSON object sorted: array-index names first in numeric order, then the other names by code unit.',
    authority:
      'hashKey JSDoc, "@returns The stable hash of the key, as a JSON string"; utils.test.tsx, "should hash primitives correctly" (hashKey(key) === JSON.stringify(key)). docs/framework/react/guides/query-keys.md, "Query Keys are hashed deterministically". queryKey.test.tsx demonstrates why class fields and the plain objects restored from JSON need the same order.',
    limits,
  },
  histories,
  resolve,
  model,
  reached,
  driver,
  check: compare('Law 7: hash text', ['hash']),
  calibrations: [
    {
      name: 'integer-like names sorted as text',
      law: 'Law 7: hash text',
      history: { constructed: 'integer-like property names' },
      corrupt: (trace) =>
        trace.map((o) =>
          o.checkpoint === 'hash'
            ? {
                ...o,
                value: (o.value as Array<string>).map((h) =>
                  h.replace('"10"', '"1O"'),
                ),
              }
            : o,
        ),
    },
  ],
})

// --- Law 8: hashes agree across dehydrate and hydrate -----------------------

// The node JSON.parse returns for a node's JSON text: a Date is its ISO
// string, a non-finite number is null, -0 is 0, undefined is null in an
// array and absent in an object, and every object is a plain object.
function wire(n: Node, inArr: boolean, name = ''): Node | undefined {
  switch (n.t) {
    case 'json':
    case 'position':
      return wire(atPosition(n, name), inArr)
    case 'num':
      return !Number.isFinite(n.v)
        ? { t: 'null' }
        : n.v === 0
          ? { t: 'num', v: 0 }
          : n
    case 'undef':
      return inArr ? { t: 'null' } : undefined
    case 'date':
      return { t: 'str', v: new Date(n.ms).toISOString() }
    case 'temporal':
      return { t: 'str', v: temporalOf(n).toJSON() }
    case 'arr':
      return {
        t: 'arr',
        items: n.items.map((item, i) => wire(item, true, String(i))!),
      }
    case 'obj':
      return {
        t: 'obj',
        proto: 'object',
        entries: [...props(n)].flatMap(
          ([k, v]): Array<readonly [string, Node]> => {
            const w = wire(v, false, k)
            return w ? [[k, w]] : []
          },
        ),
      }
    default:
      return n
  }
}
// The type and value of every part of a key, so that a Date and its ISO
// string differ. Object properties are sorted: their order is Law 1's concern.
type Shape = unknown
function nodeShape(n: Node): Shape {
  switch (n.t) {
    case 'json':
      return ['Serialized', nodeShape(n.value)]
    case 'position':
      return ['Position']
    case 'str':
      return ['string', n.v]
    case 'num':
      return ['number', Object.is(n.v, -0) ? '-0' : String(n.v)]
    case 'bool':
      return ['boolean', n.v]
    case 'null':
      return ['null']
    case 'undef':
      return ['undefined']
    case 'date':
      return ['Date', new Date(n.ms).toISOString()]
    case 'temporal':
      return [n.kind, temporalOf(n).toJSON()]
    case 'arr':
      return ['array', n.items.map(nodeShape)]
    case 'obj':
      return [
        'object',
        n.proto,
        [...props(n)]
          .map(([k, v]) => [k, nodeShape(v)])
          .sort(([a], [b]) => ((a as string) < (b as string) ? -1 : 1)),
      ]
  }
}
const temporalKinds = ['Instant', 'PlainDate', 'ZonedDateTime'] as const
function valueShape(v: unknown): Shape {
  if (v === null) return ['null']
  if (v === undefined) return ['undefined']
  if (typeof v === 'number')
    return ['number', Object.is(v, -0) ? '-0' : String(v)]
  if (typeof v !== 'object') return [typeof v, v]
  if (v instanceof Serialized) return ['Serialized', valueShape(v.value)]
  if (v instanceof Position) return ['Position']
  if (v instanceof Date) return ['Date', v.toISOString()]
  const kind = temporalKinds.find((k) => v instanceof Temporal[k])
  if (kind) return [kind, (v as { toJSON: () => string }).toJSON()]
  if (Array.isArray(v)) return ['array', v.map(valueShape)]
  const proto = Object.getPrototypeOf(v)
  return [
    'object',
    v instanceof Fields
      ? 'class'
      : proto === Object.prototype
        ? 'object'
        : proto === null
          ? 'null'
          : 'chain',
    Object.keys(v)
      .map((k) => [k, valueShape((v as Record<string, unknown>)[k])])
      .sort(([a], [b]) => ((a as string) < (b as string) ? -1 : 1)),
  ]
}
type HydratedExpected = Expected & {
  hydratedEntries: number
  hydratedRead: Array<number>
  hydratedExact: Array<number>
  hydratedPartial: Array<number>
  mounted: number
  mountedData: Array<[number, number]>
  clientKey: Array<[Shape, Shape]>
  keyChanges: Array<[number, number, Shape]>
}
function hydratedModel(plan: Plan): HydratedExpected {
  const expected = model(plan)
  // The server's entries, each with the key JSON.parse gives back for it.
  const entries: Array<{ canon: string; stored: KeyDesc; data: number }> = []
  plan.keys.forEach((key, i) => {
    const entry = entries.find((e) => e.canon === keyCanon(key))
    if (entry) entry.data = i
    else entries.push({ canon: keyCanon(key), stored: key, data: i })
  })
  const filter: Node = { t: 'arr', items: plan.filter }
  return {
    ...expected,
    hydratedEntries: expected.entries,
    hydratedRead: expected.read,
    hydratedExact: expected.exact,
    hydratedPartial: ascending(
      entries
        .filter((e) =>
          contains(wire({ t: 'arr', items: e.stored }, true), filter),
        )
        .map((e) => e.data),
    ),
    mounted: expected.entries,
    mountedData: expected.read.map((i) => [
      i,
      expected.partial.includes(i) ? -1 : i,
    ]),
    // Each distinct entry is built first with the key that created it on
    // the server. Its last write identifies which query emitted the event.
    keyChanges: entries.map(({ data, stored }) => [
      plan.keys.indexOf(stored),
      data,
      nodeShape({ t: 'arr', items: stored }),
    ]),
    // The first key the client builds for an entry becomes its key: the
    // query's own and the one its queryFn receives.
    clientKey: plan.keys.map((key) => {
      const first = plan.keys.find((k) => keyCanon(k) === keyCanon(key))!
      const shape = nodeShape({ t: 'arr', items: first })
      return [shape, shape]
    }),
  }
}
function hydratedDriver(
  plan: Plan,
  observe: (checkpoint: string, value: unknown) => void,
) {
  const options = {
    defaultOptions: {
      queries: { gcTime: Infinity },
      hydrate: { queries: { gcTime: Infinity } },
    },
  }
  const server = new QueryClient(options)
  plan.keys.forEach((key, i) =>
    attempt(() => server.setQueryData(buildKey(key), i)),
  )
  // The state crosses the wire as JSON, as the default SSR setup sends it.
  const state = JSON.parse(JSON.stringify(dehydrate(server)))
  server.clear()
  const client = new QueryClient(options)
  const cache = client.getQueryCache()
  attempt(() => hydrate(client, state))
  observe('hydratedEntries', cache.getAll().length)
  observe(
    'hydratedRead',
    plan.keys.map((key) =>
      attempt(() => client.getQueryData(buildKey(key)) ?? null),
    ),
  )
  const find = (exact: boolean) =>
    attempt(() =>
      ascending(
        cache
          .findAll({ queryKey: buildKey(plan.filter), exact })
          .map((q) => q.state.data as number),
      ),
    )
  observe('hydratedExact', find(true))
  observe('hydratedPartial', find(false))
  // A bulk update reuses the transported keys of matching entries. The app
  // must still supply the key types on mount, just as for untouched entries.
  // Each server entry has a unique last-write index. Keep it by Query
  // identity, even after an update has overwritten the data.
  const restored = new Map<object, unknown>(
    cache.getAll().map((q) => [q, q.state.data]),
  )
  // Events outside the first mount (bulk update or refetch) must fail
  // even when a key's type is unchanged by JSON transport.
  let mount = -1
  const keyChanges: Array<[number, unknown, Shape]> = []
  const unsubscribe = cache.subscribe(({ type, query }) => {
    if (type === 'queryKeyChanged') {
      keyChanges.push([mount, restored.get(query), valueShape(query.queryKey)])
    }
  })
  client.setQueriesData({ queryKey: buildKey(plan.filter) }, () => -1)
  // Components mount with keys built in the browser, as an observer builds
  // its query: each must find the hydrated entry rather than add one.
  observe(
    'mountedData',
    plan.keys.map((key, index) =>
      attempt(() => {
        mount = index
        const query = cache.build(
          client,
          client.defaultQueryOptions({ queryKey: buildKey(key) }),
        )
        return [restored.get(query), query.state.data]
      }),
    ),
  )
  mount = -1
  observe('mounted', cache.getAll().length)
  // A refetch on the client, as a stale query does on mount or focus.
  observe(
    'clientKey',
    plan.keys.map((key) =>
      attempt(() => {
        const built = client.defaultQueryOptions({ queryKey: buildKey(key) })
        const query = cache.build(client, built)
        let received: Shape = 'queryFn not called'
        query
          .fetch(
            {
              ...built,
              queryFn: (context) => {
                received = valueShape(context.queryKey)
                return 0
              },
            },
            { cancelRefetch: true },
          )
          .catch(() => undefined)
        return [valueShape(query.queryKey), received]
      }),
    ),
  )
  unsubscribe()
  observe('keyChanges', keyChanges)
  client.clear()
}
oracleProperty({
  id: 'query-key/L8-hydrated-hash',
  owns: [
    'src/utils.ts#hashKey',
    'src/utils.ts#hashKeyByOptions',
    'src/utils.ts#partialMatchKey',
  ],
  law: {
    statement:
      'For every key, after dehydrate on a server, a JSON round trip and hydrate into a new client, getQueryData, findAll({ queryKey, exact: true }) and findAll({ queryKey }) with a key built anew on the client find the hydrated entries as the server cache would, and a query built for that key on the client retains the hydrated entry and its data, including any bulk update.',
    authority:
      'docs/framework/react/guides/ssr.md and advanced-ssr.md (dehydrate on the server, hydrate on the client, no refetch on mount); hydrate restores each query under the hash computed on the server (src/hydration.ts). Decision by Ciarán Curley (GitHub DogPawHat), 2026-12-11: server and client hashes must agree, as a law of its own.',
    limits:
      'Default hashFn and equalityFn on both sides, and JSON as the wire format; a serializer that keeps Dates is not driven. Until the client builds it (Law 9), the hydrated query keeps the key JSON.parse returns, so a Date in it is a string; partial filters match it by JSON value. Hydration state merging (dataUpdatedAt, promises, pending queries) belongs to a hydration oracle and is not owned here. Same key domain as Laws 1 to 5.',
  },
  histories,
  resolve,
  model: hydratedModel,
  reached,
  driver: hydratedDriver,
  check: compare<HydratedExpected>('Law 8: hydrated hash', [
    'hydratedEntries',
    'hydratedRead',
    'hydratedExact',
    'hydratedPartial',
    'mounted',
    'mountedData',
  ]),
  calibrations: [
    {
      name: 'a bulk update missed the restored class key',
      law: 'Law 8: hydrated hash',
      history: {
        constructed: 'class fields share a hash with their transported object',
      },
      corrupt: (trace) =>
        trace.map((o) =>
          o.checkpoint === 'mountedData'
            ? {
                ...o,
                value: [
                  [1, 1],
                  [1, 1],
                ],
              }
            : o,
        ),
    },
    {
      name: 'a Date key mounts a second entry',
      law: 'Law 8: hydrated hash',
      history: { constructed: 'a Date in the filter' },
      corrupt: (trace) =>
        trace.map((o) => (o.checkpoint === 'mounted' ? { ...o, value: 2 } : o)),
    },
    {
      name: 'hydrated Date key missed by its partial filter',
      law: 'Law 8: hydrated hash',
      history: { constructed: 'a Date in the filter' },
      corrupt: (trace) =>
        trace.map((o) =>
          o.checkpoint === 'hydratedPartial' ? { ...o, value: [] } : o,
        ),
    },
  ],
})

oracleProperty({
  id: 'query-key/L9-client-key-types',
  owns: ['src/query.ts#Query.adoptKey'],
  law: {
    statement:
      'After a JSON round trip and hydration, query.queryKey and the key its queryFn receives preserve the values and types of the first key the app supplies, even if setQueriesData updated the entry before mount. Subscribers receive one queryKeyChanged event per restored query with its new key.',
    authority:
      'Decision by Ciarán Curley (GitHub DogPawHat), 2026-12-11: serialization is an implementation detail; code that puts a Date in a key works with a Date. TanStack/query#9308 (KATT) proposed serializing keys with serializeData and was closed unmerged; trpc/trpc#6802 reports Date and ObjectId inputs breaking after hydration.',
    limits:
      'Default hashFn and JSON as the wire format. Bulk updates with the stored key leave the first app build free to supply its key. Later builds with equal keys keep that key. Same key domain as Laws 1 to 5.',
  },
  histories,
  resolve,
  model: hydratedModel,
  reached,
  driver: hydratedDriver,
  check: compare<HydratedExpected>('Law 9: client key types', [
    'clientKey',
    'keyChanges',
  ]),
  calibrations: [
    {
      name: 'the Date key changed without notifying subscribers',
      law: 'Law 9: client key types',
      history: { constructed: 'a Date in the filter' },
      corrupt: (trace) =>
        trace.map((o) =>
          o.checkpoint === 'keyChanges' ? { ...o, value: [] } : o,
        ),
    },
    {
      name: 'queryFn receives the ISO string of a Date',
      law: 'Law 9: client key types',
      history: { constructed: 'a Date in the filter' },
      corrupt: (trace) =>
        trace.map((o) =>
          o.checkpoint === 'clientKey'
            ? {
                ...o,
                value: (o.value as Array<[Shape, Shape]>).map(([own]) => [
                  own,
                  ['array', []],
                ]),
              }
            : o,
        ),
    },
  ],
})
