import { describe, expectTypeOf, it } from 'vitest'
import {
  addConsumeAwareSignal,
  addToArray,
  ensureQueryFn,
  functionalUpdate,
  hashKey,
  hashQueryKeyByOptions,
  isPlainArray,
  isPlainObject,
  isValidTimeout,
  noop,
  replaceData,
  resolveQueryValue,
  shallowEqualObjects,
  skipToken,
  sleep,
  timeUntilStale,
} from '../utils'
import type { Query } from '../query'
import type { QueryFunction, QueryKey, QueryOptions } from '../types'
import type { QueryFilters, QueryTypeFilter, SkipToken } from '../utils'

class CustomError extends Error {
  override name = 'CustomError' as const
}

describe('QueryFilters', () => {
  it('should type every filter as optional', () => {
    expectTypeOf<QueryFilters>().toEqualTypeOf<{
      type?: QueryTypeFilter
      exact?: boolean
      predicate?: (query: Query) => boolean
      queryKey?: QueryKey | ReadonlyArray<unknown>
      stale?: boolean
      fetchStatus?: 'fetching' | 'paused' | 'idle'
    }>()
  })
})

describe('QueryTypeFilter', () => {
  it('should be a union of the three query types', () => {
    expectTypeOf<QueryTypeFilter>().toEqualTypeOf<
      'all' | 'active' | 'inactive'
    >()
  })
})

describe('functionalUpdate', () => {
  it('should type the updater parameter as Updater<TInput, TOutput>', () => {
    expectTypeOf(functionalUpdate<number, string>)
      .parameter(0)
      .toEqualTypeOf<string | ((input: number) => string)>()
  })

  it('should type the input parameter as TInput', () => {
    expectTypeOf(functionalUpdate<number, string>)
      .parameter(1)
      .toEqualTypeOf<number>()
  })

  it('should return TOutput', () => {
    expectTypeOf(
      functionalUpdate<number, string>,
    ).returns.toEqualTypeOf<string>()

    const result = functionalUpdate<number, string>((input) => String(input), 1)
    expectTypeOf(result).toEqualTypeOf<string>()
  })

  it('should infer both generics from the value branch', () => {
    const result = functionalUpdate('next', 1)
    expectTypeOf(result).toEqualTypeOf<string>()
  })
})

describe('isValidTimeout', () => {
  it('should narrow unknown to number', () => {
    const value: unknown = 1

    if (isValidTimeout(value)) {
      expectTypeOf(value).toEqualTypeOf<number>()
    } else {
      expectTypeOf(value).toEqualTypeOf<unknown>()
    }
  })

  it('should accept unknown as its parameter', () => {
    expectTypeOf(isValidTimeout).parameter(0).toEqualTypeOf<unknown>()
    expectTypeOf(isValidTimeout).returns.toEqualTypeOf<boolean>()
  })
})

describe('isPlainArray', () => {
  it('should narrow unknown to Array<unknown>', () => {
    const value: unknown = []

    if (isPlainArray(value)) {
      expectTypeOf(value).toEqualTypeOf<Array<unknown>>()
    } else {
      expectTypeOf(value).toEqualTypeOf<unknown>()
    }
  })

  it('should accept unknown as its parameter', () => {
    expectTypeOf(isPlainArray).parameter(0).toEqualTypeOf<unknown>()
  })
})

describe('isPlainObject', () => {
  it('should narrow unknown to Record<PropertyKey, unknown>', () => {
    const value: unknown = {}

    if (isPlainObject(value)) {
      expectTypeOf(value).toEqualTypeOf<Record<PropertyKey, unknown>>()
    } else {
      expectTypeOf(value).toEqualTypeOf<unknown>()
    }
  })

  it('should accept any as its parameter, unlike the other guards', () => {
    expectTypeOf(isPlainObject).parameter(0).toBeAny()
  })
})

describe('hashQueryKeyByOptions', () => {
  it('should accept the options argument optionally', () => {
    expectTypeOf(hashQueryKeyByOptions(['a'])).toEqualTypeOf<string>()
    expectTypeOf(
      hashQueryKeyByOptions(['a'], { queryKeyHashFn: hashKey }),
    ).toEqualTypeOf<string>()
  })
})

describe('resolveQueryValue', () => {
  it('should default TData to TQueryFnData', () => {
    const query = {} as Query<number, Error, number, readonly ['key']>

    resolveQueryValue<string, number>((q) => {
      expectTypeOf(q).toEqualTypeOf<
        Query<number, Error, number, ReadonlyArray<unknown>>
      >()
      return 'value'
    }, query as never)
  })

  it('should widen the return type with undefined', () => {
    const query = {} as Query<number, Error, number, readonly ['key']>

    const value = resolveQueryValue<
      string,
      number,
      Error,
      number,
      readonly ['key']
    >('value', query)
    expectTypeOf(value).toEqualTypeOf<string | undefined>()
  })

  it('should type the query parameter with every generic', () => {
    expectTypeOf(
      resolveQueryValue<string, number, CustomError, boolean, readonly ['key']>,
    )
      .parameter(1)
      .toEqualTypeOf<Query<number, CustomError, boolean, readonly ['key']>>()
  })

  it('should accept both a plain value and a resolver function', () => {
    const query = {} as Query<number, Error, number, readonly ['key']>

    const fromFn = resolveQueryValue<
      string,
      number,
      Error,
      number,
      readonly ['key']
    >((q) => {
      expectTypeOf(q).toEqualTypeOf<
        Query<number, Error, number, readonly ['key']>
      >()
      return 'value'
    }, query)
    expectTypeOf(fromFn).toEqualTypeOf<string | undefined>()

    const fromUndefined = resolveQueryValue<
      string,
      number,
      Error,
      number,
      readonly ['key']
    >(undefined, query)
    expectTypeOf(fromUndefined).toEqualTypeOf<string | undefined>()
  })
})

describe('shallowEqualObjects', () => {
  it('should allow b to be undefined but not a', () => {
    expectTypeOf(shallowEqualObjects<{ a: number }>)
      .parameter(0)
      .toEqualTypeOf<{ a: number }>()
    expectTypeOf(shallowEqualObjects<{ a: number }>)
      .parameter(1)
      .toEqualTypeOf<{ a: number } | undefined>()

    expectTypeOf(
      shallowEqualObjects({ a: 1 }, undefined),
    ).toEqualTypeOf<boolean>()
    // @ts-expect-error a cannot be undefined
    shallowEqualObjects(undefined, { a: 1 })
  })

  it('should constrain T to a record', () => {
    expectTypeOf(
      shallowEqualObjects({ a: 1 }, { a: 1 }),
    ).toEqualTypeOf<boolean>()
    // @ts-expect-error a primitive does not satisfy Record<string, any>
    shallowEqualObjects(1, 1)
  })
})

describe('addToArray (append)', () => {
  it('should return a mutable Array<T>', () => {
    const result = addToArray([1, 2], 3)
    expectTypeOf(result).toEqualTypeOf<Array<number>>()

    // the result is mutable, so push is available
    result.push(4)
  })

  it('should accept the max argument optionally', () => {
    expectTypeOf(addToArray([1], 2)).toEqualTypeOf<Array<number>>()
    expectTypeOf(addToArray([1], 2, 5)).toEqualTypeOf<Array<number>>()
  })

  it('should reject a readonly array of items', () => {
    const items: ReadonlyArray<number> = [1, 2]
    expectTypeOf(addToArray([...items], 3)).toEqualTypeOf<Array<number>>()
    // @ts-expect-error a readonly array is not assignable to Array<T>
    addToArray(items, 3)
  })
})

describe('addToArray (prepend)', () => {
  it('should return a mutable Array<T>', () => {
    const result = addToArray([1, 2], 3, undefined, true)
    expectTypeOf(result).toEqualTypeOf<Array<number>>()

    result.push(4)
  })

  it('should reject a readonly array of items', () => {
    const items: ReadonlyArray<number> = [1, 2]
    expectTypeOf(addToArray([...items], 3, undefined, true)).toEqualTypeOf<
      Array<number>
    >()
    // @ts-expect-error a readonly array is not assignable to Array<T>
    addToArray(items, 3, undefined, true)
  })
})

describe('ensureQueryFn', () => {
  it('should accept a SkipToken in queryFn but never return one', () => {
    const queryFn = skipToken as
      | QueryFunction<number, readonly ['key']>
      | SkipToken

    expectTypeOf<
      Parameters<typeof ensureQueryFn<number, readonly ['key']>>[0]['queryFn']
    >().toEqualTypeOf<
      QueryFunction<number, readonly ['key']> | SkipToken | undefined
    >()

    const resolved = ensureQueryFn<number, readonly ['key']>({ queryFn })
    expectTypeOf(resolved).toEqualTypeOf<
      QueryFunction<number, readonly ['key']>
    >()
  })

  it('should accept the fetchOptions argument optionally', () => {
    expectTypeOf(ensureQueryFn<number, readonly ['key']>({})).toEqualTypeOf<
      QueryFunction<number, readonly ['key']>
    >()
  })

  it('should only read queryFn and queryHash from the options', () => {
    expectTypeOf<
      Parameters<typeof ensureQueryFn<number, readonly ['key']>>[0]
    >().toEqualTypeOf<{
      queryFn?: QueryFunction<number, readonly ['key']> | SkipToken
      queryHash?: string
    }>()
  })
})

describe('sleep', () => {
  it('should return a Promise<void>', () => {
    expectTypeOf(sleep(1)).toEqualTypeOf<Promise<void>>()
    expectTypeOf(sleep).parameter(0).toEqualTypeOf<number>()
  })
})

describe('addConsumeAwareSignal', () => {
  it('should intersect the object with a signal property', () => {
    const result = addConsumeAwareSignal(
      { queryKey: ['key'] },
      () => new AbortController().signal,
      noop,
    )

    expectTypeOf(result).toEqualTypeOf<
      { queryKey: Array<string> } & { signal: AbortSignal }
    >()
    expectTypeOf(result.signal).toEqualTypeOf<AbortSignal>()
    expectTypeOf(result.queryKey).toEqualTypeOf<Array<string>>()
  })

  it('should only accept an onCancelled callback taking no arguments', () => {
    expectTypeOf(addConsumeAwareSignal<{ a: number }>)
      .parameter(2)
      .toEqualTypeOf<() => void>()
  })
})

describe('timeUntilStale', () => {
  it('should return a number', () => {
    expectTypeOf(timeUntilStale).returns.toEqualTypeOf<number>()
  })

  it('should accept the staleTime argument optionally', () => {
    expectTypeOf(timeUntilStale).parameters.toEqualTypeOf<
      [updatedAt: number, staleTime?: number]
    >()

    expectTypeOf(timeUntilStale(1)).toEqualTypeOf<number>()
    expectTypeOf(timeUntilStale(1, 2)).toEqualTypeOf<number>()
  })
})

describe('replaceData', () => {
  it('should return TData rather than the options type', () => {
    expectTypeOf(
      replaceData<{ value: string }, QueryOptions<any, any, any, any>>,
    ).returns.toEqualTypeOf<{ value: string }>()
  })

  it('should widen only the previous data with undefined', () => {
    type Params = Parameters<
      typeof replaceData<{ value: string }, QueryOptions<any, any, any, any>>
    >

    expectTypeOf<Params[0]>().toEqualTypeOf<{ value: string } | undefined>()
    expectTypeOf<Params[1]>().toEqualTypeOf<{ value: string }>()
  })

  it('should constrain TOptions to QueryOptions', () => {
    expectTypeOf(
      replaceData<{ value: string }, QueryOptions<any, any, any, any>>,
    )
      .parameter(2)
      .toEqualTypeOf<QueryOptions<any, any, any, any>>()

    // @ts-expect-error a primitive does not satisfy the QueryOptions constraint
    replaceData<{ value: string }, number>({ value: 'a' }, { value: 'b' }, 1)
  })
})
