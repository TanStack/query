import { describe, expect, it, vi } from 'vitest'
import {
  MutationCache,
  MutationObserver,
  QueryCache,
  QueryClient,
  QueryObserver,
  dehydrate,
  hashKey,
  hydrate,
  partialMatchKey,
} from '..'

describe('partial matching for query and mutation defaults', () => {
  const hashFn = (key: ReadonlyArray<unknown>) => typeof key[1] + hashKey(key)
  const equalityFn = (a: unknown, b: unknown) =>
    a instanceof Date && b instanceof Date
      ? a.getTime() === b.getTime()
      : a === b

  it.each([
    { comparison: 'JSON by default', config: {}, copy: true, iso: true },
    {
      comparison: 'strict equality with a custom hash alone',
      config: { hashFn },
      copy: false,
      iso: false,
    },
    {
      comparison: 'the supplied equality function with a custom hash',
      config: { hashFn, equalityFn },
      copy: true,
      iso: false,
    },
  ])('uses $comparison', ({ config, copy, iso }) => {
    // Leave the other cache at its default to catch cross-cache lookups.
    const queries = new QueryClient({
      queryCache: new QueryCache({ queryKey: config }),
    })
    const mutations = new QueryClient({
      mutationCache: new MutationCache({ mutationKey: config }),
    })
    const date = new Date(0)
    const defaults = { retry: false }
    queries.setQueryDefaults(['events', date], defaults)
    mutations.setMutationDefaults(['events', date], defaults)

    for (const [value, match] of [
      [date, true],
      [new Date(0), copy],
      [date.toISOString(), iso],
    ] as const) {
      const key = ['events', value, 'detail']
      const expected = match ? defaults : {}
      expect.soft(queries.getQueryDefaults(key)).toEqual(expected)
      expect.soft(mutations.getMutationDefaults(key)).toEqual(expected)
    }
  })
})

describe('JSON key values', () => {
  class Page {
    constructor(private page: number) {}
    toJSON() {
      return { params: [this.page, { limit: 10 }] }
    }
  }

  it('finds the same query by exact key and by nested subset or prefix', () => {
    const client = new QueryClient()
    const cache = client.getQueryCache()
    client.setQueryData(['todos', new Page(1)], 1)
    client.setQueryData(['todos', new Page(2)], 2)

    const queryKey = ['todos', new Page(1)]
    const exact = cache.findAll({ queryKey, exact: true })
    expect(exact).toHaveLength(1)
    expect(cache.findAll({ queryKey })).toStrictEqual(exact)
    expect(
      cache.findAll({ queryKey: ['todos', { params: [1] }] }),
    ).toStrictEqual(exact)
    client.clear()
  })

  it('matches a mutation against a filter that serializes to an object', async () => {
    const client = new QueryClient()
    const cache = client.getMutationCache()
    const observer = new MutationObserver(client, {
      mutationKey: ['save', { params: [1, { limit: 10, sort: 'asc' }] }],
      mutationFn: () => Promise.resolve(1),
    })
    await observer.mutate()
    expect(cache.findAll({ mutationKey: ['save', new Page(1)] })).toHaveLength(
      1,
    )
    expect(cache.findAll({ mutationKey: ['save', new Page(2)] })).toHaveLength(
      0,
    )
    client.clear()
  })

  it('passes each serializer its position once and skips unmatched suffixes', () => {
    const serialize = vi.fn<(name: string) => string>((name) => name)
    const suffix = vi.fn<() => void>()
    const key = [
      { page: { toJSON: serialize } },
      { toJSON: serialize },
      { toJSON: suffix },
    ]
    const filter = Object.assign([], {
      toJSON: vi.fn<(name: string) => Array<unknown>>((name) => [
        { page: 'page' },
        name + '1',
      ]),
    })

    expect(partialMatchKey(key, filter)).toBe(true)
    expect(filter.toJSON.mock.calls).toStrictEqual([['']])
    expect(serialize.mock.calls).toStrictEqual([['page'], ['1']])
    expect(suffix).not.toHaveBeenCalled()
  })

  it('does not call a second hook on the value returned at the same position', () => {
    const second = vi.fn<() => string>(() => 'wrong')
    const value = { toJSON: () => ({ page: 1, toJSON: second }) }
    expect(partialMatchKey([value], [{ page: 1 }])).toBe(true)
    expect(partialMatchKey([{ page: 1 }], [value])).toBe(true)
    expect(second).not.toHaveBeenCalled()
  })

  it('distinguishes omitted properties from null after serialization', () => {
    const missing = { toJSON: () => undefined }
    expect(partialMatchKey([{}], [{ page: missing }])).toBe(true)
    expect(partialMatchKey([{ page: null }], [{ page: missing }])).toBe(false)
    expect(partialMatchKey([missing], [null])).toBe(true)
    expect(partialMatchKey([{ toJSON: () => Infinity }], [null])).toBe(true)
  })

  it('passes the original instances to a custom equality function', () => {
    const page = new Page(1)
    const filter = new Page(2)
    const compare = vi.fn<(a: unknown, b: unknown) => boolean>(
      (a, b) => a === page && b === filter,
    )
    expect(partialMatchKey([page], [filter], compare)).toBe(true)
    expect(compare).toHaveBeenLastCalledWith(page, filter)
    expect(partialMatchKey([page], [new Page(1)], Object.is)).toBe(false)
  })

  it('compares a boxed number as a scalar even when it has no fields', () => {
    expect(partialMatchKey([Object(1)], [1])).toBe(true)
    expect(partialMatchKey([{}], [Object(1)])).toBe(false)
    expect(partialMatchKey([Object(1)], [{}])).toBe(false)
  })

  it('ignores stored properties that are not enumerable', () => {
    const key = Object.defineProperty({}, 'hidden', { value: 1 })
    expect(partialMatchKey([key], [{ hidden: 1 }])).toBe(false)
    expect(partialMatchKey([key], [{ hidden: undefined }])).toBe(true)
  })

  it('sorts the result of a serializer on an array of primitives', () => {
    const key = Object.assign([1], {
      toJSON: () => [{ z: 2, a: 1 }],
    })
    expect(hashKey(key)).toBe('[{"a":1,"z":2}]')
  })

  it('keeps the original array length when a getter removes an item', () => {
    const items = [1, 2]
    Object.defineProperty(items, 0, {
      get() {
        items.pop()
        return 1
      },
    })
    expect(hashKey(['list', items])).toBe('["list",[1,null]]')
  })

  it('updates the restored entry when class fields change order on the wire', () => {
    class Bounds {
      z = 2
      a = 1
    }
    const server = new QueryClient()
    server.setQueryData(['range', new Bounds()], 1)
    const client = new QueryClient()
    hydrate(client, JSON.parse(JSON.stringify(dehydrate(server))))
    const cache = client.getQueryCache()
    const restored = cache.getAll()[0]

    client.setQueriesData({ queryKey: ['range'] }, () => 2)
    const observer = new QueryObserver(client, {
      queryKey: ['range', new Bounds()],
      queryFn: () => 3,
    })
    expect(cache.getAll()).toHaveLength(1)
    expect(observer.getCurrentQuery()).toBe(restored)
    expect(observer.getCurrentResult().data).toBe(2)
    expect(observer.getCurrentQuery().queryKey[1]).toBeInstanceOf(Bounds)
    client.clear()
    server.clear()
  })
})
