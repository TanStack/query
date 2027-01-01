import {
  QueryClient,
  hashKey,
  isServer,
  keepPreviousData,
  matchMutation,
  matchQuery,
  noop,
  partialMatchKey,
  replaceEqualDeep,
  shouldThrowError,
  skipToken,
} from '@tanstack/query-core'
import { assertType, describe, expectTypeOf, it } from 'vitest'
import type {
  DataTag,
  Mutation,
  MutationFilters,
  MutationStatus,
  Query,
  QueryFilters,
  QueryKey,
  SkipToken,
  Updater,
} from '@tanstack/query-core'

class CustomError extends Error {
  override name = 'CustomError' as const
}

describe('QueryFilters', () => {
  it('should be typed unknown even if tagged generics are passed', () => {
    type TData = { a: number; b: string }
    type TError = Error & { message: string }

    const filters: QueryFilters<DataTag<QueryKey, TData, TError>> = {
      predicate(query) {
        expectTypeOf(query.setData({ a: 1, b: '1' })).toEqualTypeOf<unknown>()
        return true
      },
      queryKey: ['key'] as DataTag<undefined, TData, TError>,
    }

    const queryClient = new QueryClient()

    const data = queryClient.getQueryData(filters.queryKey!)
    expectTypeOf(data).toEqualTypeOf<TData | undefined>()

    const error = queryClient.getQueryState(filters.queryKey!)?.error
    expectTypeOf(error).toEqualTypeOf<TError | null | undefined>()
  })

  it('should be loose typed if generics are defaults', () => {
    const a: QueryFilters = {
      predicate(query) {
        expectTypeOf(query.setData({ a: 1, b: '1' })).toEqualTypeOf<unknown>()
        return true
      },
      queryKey: ['key'],
    }

    const queryClient = new QueryClient()
    const data = queryClient.getQueryData(a.queryKey!)
    expectTypeOf(data).toEqualTypeOf<unknown>()

    const error = queryClient.getQueryState(a.queryKey!)?.error
    expectTypeOf(error).toEqualTypeOf<Error | null | undefined>()
  })

  it('should allow a partial query key to be passed', () => {
    const filters: QueryFilters<readonly ['key', { a: number; b: string }]> = {
      queryKey: ['key'],
    }

    expectTypeOf(filters.queryKey).toEqualTypeOf<
      | undefined
      | readonly []
      | readonly ['key']
      | readonly [
          'key',
          {
            a: number
            b: string
          },
        ]
    >()
  })

  it('should work with readonly union types', () => {
    const filters: QueryFilters<
      readonly ['key'] | readonly ['key', 'something']
    > = {
      queryKey: ['key'],
    }

    expectTypeOf(filters.queryKey).toEqualTypeOf<
      undefined | readonly [] | readonly ['key'] | readonly ['key', 'something']
    >()
  })

  it('should work with unions of different lengths', () => {
    type Key =
      | readonly ['foo']
      | readonly ['foo', 'bar']
      | readonly ['foo', 'bar', 'baz']

    const queryKey: Key = ['foo', 'bar'] as any as Key

    expectTypeOf(new QueryClient().invalidateQueries).toBeCallableWith({
      queryKey,
    })
  })

  it('should error on invalid query keys', () => {
    assertType<QueryFilters<readonly ['key', { a: number; b: string }]>>({
      // @ts-expect-error cannot pass invalid query key
      queryKey: ['invalid', { a: 1, b: '1' }],
    })
  })

  it('should keep every filter writable', () => {
    // stripping `readonly` from every key must be a no-op
    expectTypeOf<{
      -readonly [Key in keyof QueryFilters]: QueryFilters[Key]
    }>().toEqualTypeOf<QueryFilters>()

    const filters: QueryFilters = {}

    filters.type = 'active'
    filters.exact = true
    filters.predicate = () => true
    filters.queryKey = ['key']
    filters.stale = true
    filters.fetchStatus = 'idle'
  })

  it('should default TQueryKey to QueryKey', () => {
    expectTypeOf<QueryFilters>().toEqualTypeOf<QueryFilters<QueryKey>>()
    expectTypeOf<QueryFilters['queryKey']>().toEqualTypeOf<
      ReadonlyArray<unknown> | undefined
    >()
  })

  it('should constrain TQueryKey to QueryKey', () => {
    expectTypeOf<QueryFilters<readonly ['key']>['queryKey']>().toEqualTypeOf<
      undefined | readonly [] | readonly ['key']
    >()

    assertType<
      // @ts-expect-error a non-array type does not satisfy the QueryKey constraint
      QueryFilters<{ key: string }>
    >({})
  })

  it('should type predicate with an untyped Query regardless of TQueryKey', () => {
    expectTypeOf<NonNullable<QueryFilters<readonly ['key']>['predicate']>>()
      .parameter(0)
      .toEqualTypeOf<Query>()

    expectTypeOf<NonNullable<QueryFilters['predicate']>>()
      .parameter(0)
      .toEqualTypeOf<Query<unknown, Error, unknown, ReadonlyArray<unknown>>>()
  })

  it('should type fetchStatus as FetchStatus', () => {
    expectTypeOf<QueryFilters['fetchStatus']>().toEqualTypeOf<
      'fetching' | 'paused' | 'idle' | undefined
    >()

    assertType<QueryFilters>({
      // @ts-expect-error 'success' is not a FetchStatus
      fetchStatus: 'success',
    })
  })

  describe('type', () => {
    it('should be typed as QueryTypeFilter', () => {
      expectTypeOf<Pick<QueryFilters, 'type'>>().toEqualTypeOf<{
        type?: 'all' | 'active' | 'inactive'
      }>()

      assertType<QueryFilters>({
        // @ts-expect-error 'stale' is not a QueryTypeFilter
        type: 'stale',
      })
    })
  })

  describe('exact', () => {
    it('should be typed as an optional boolean', () => {
      expectTypeOf<Pick<QueryFilters, 'exact'>>().toEqualTypeOf<{
        exact?: boolean
      }>()

      assertType<QueryFilters>({
        // @ts-expect-error exact must be a boolean
        exact: 'yes',
      })
    })
  })

  describe('stale', () => {
    it('should be typed as an optional boolean', () => {
      expectTypeOf<Pick<QueryFilters, 'stale'>>().toEqualTypeOf<{
        stale?: boolean
      }>()

      assertType<QueryFilters>({
        // @ts-expect-error stale must be a boolean
        stale: 'yes',
      })
    })
  })
})

describe('MutationFilters', () => {
  it('should type every filter as optional', () => {
    expectTypeOf<MutationFilters>().toEqualTypeOf<{
      exact?: boolean
      predicate?: (mutation: Mutation) => boolean
      mutationKey?: ReadonlyArray<unknown>
      status?: MutationStatus
    }>()
  })

  it('should keep every filter writable', () => {
    // stripping `readonly` from every key must be a no-op
    expectTypeOf<{
      -readonly [Key in keyof MutationFilters]: MutationFilters[Key]
    }>().toEqualTypeOf<MutationFilters>()

    const filters: MutationFilters = {}

    filters.exact = true
    filters.predicate = () => true
    filters.mutationKey = ['key']
    filters.status = 'success'
  })

  it('should default TData to unknown and TError to DefaultError', () => {
    expectTypeOf<NonNullable<MutationFilters['predicate']>>()
      .parameter(0)
      .toEqualTypeOf<Mutation<unknown, Error, unknown, unknown>>()
  })

  it('should default TVariables and TOnMutateResult to unknown', () => {
    expectTypeOf<
      NonNullable<MutationFilters<number, CustomError>['predicate']>
    >()
      .parameter(0)
      .toEqualTypeOf<Mutation<number, CustomError, unknown, unknown>>()
  })

  it('should forward TVariables into the predicate mutation', () => {
    const filters: MutationFilters<number, CustomError, string> = {
      predicate(mutation) {
        expectTypeOf(mutation).toEqualTypeOf<
          Mutation<number, CustomError, string, unknown>
        >()
        expectTypeOf(mutation.state.variables).toEqualTypeOf<
          string | undefined
        >()
        return true
      },
    }

    expectTypeOf(filters.predicate).toEqualTypeOf<
      | ((mutation: Mutation<number, CustomError, string, unknown>) => boolean)
      | undefined
    >()
  })

  it('should forward TOnMutateResult into the predicate mutation', () => {
    const filters: MutationFilters<
      number,
      CustomError,
      string,
      { rollback: () => void }
    > = {
      predicate(mutation) {
        expectTypeOf(mutation).toEqualTypeOf<
          Mutation<number, CustomError, string, { rollback: () => void }>
        >()
        expectTypeOf(mutation.state.context).toEqualTypeOf<
          { rollback: () => void } | undefined
        >()
        return true
      },
    }

    expectTypeOf(filters.predicate).toEqualTypeOf<
      | ((
          mutation: Mutation<
            number,
            CustomError,
            string,
            { rollback: () => void }
          >,
        ) => boolean)
      | undefined
    >()
  })

  it('should forward TData and TError into the predicate mutation state', () => {
    const filters: MutationFilters<number, CustomError> = {
      predicate(mutation) {
        expectTypeOf(mutation.state.data).toEqualTypeOf<number | undefined>()
        expectTypeOf(mutation.state.error).toEqualTypeOf<CustomError | null>()
        return true
      },
    }

    expectTypeOf(filters.predicate).toEqualTypeOf<
      | ((mutation: Mutation<number, CustomError, unknown, unknown>) => boolean)
      | undefined
    >()
  })

  it('should not parameterize mutationKey by any generic, unlike QueryFilters', () => {
    // `QueryFilters.queryKey` narrows with TQueryKey, but `MutationFilters` has
    // no key generic at all: `mutationKey` is always the prefixes of `MutationKey`
    expectTypeOf<
      MutationFilters<number, CustomError, string, void>['mutationKey']
    >().toEqualTypeOf<ReadonlyArray<unknown> | undefined>()

    expectTypeOf<MutationFilters['mutationKey']>().toEqualTypeOf<
      MutationFilters<number>['mutationKey']
    >()

    // any MutationKey is therefore accepted, whatever the generics are
    assertType<MutationFilters<number, CustomError, string, void>>({
      mutationKey: ['anything', { at: 'all' }, 1],
    })
  })

  it('should type status as MutationStatus', () => {
    expectTypeOf<MutationFilters['status']>().toEqualTypeOf<
      'idle' | 'pending' | 'success' | 'error' | undefined
    >()

    assertType<MutationFilters>({
      // @ts-expect-error 'fetching' is not a MutationStatus
      status: 'fetching',
    })
  })
})

describe('Updater', () => {
  it('should be a union of the value and the updater function', () => {
    expectTypeOf<Updater<number, string>>().toEqualTypeOf<
      string | ((input: number) => string)
    >()
  })

  it('should accept both branches for the same instantiation', () => {
    const value: Updater<number, string> = 'next'
    const fn: Updater<number, string> = (input) => {
      // the annotation alone contextually types the parameter as TInput
      expectTypeOf(input).toEqualTypeOf<number>()
      return String(input)
    }

    // the annotation narrows each variable down to the branch it was given
    expectTypeOf(value).toEqualTypeOf<string>()
    expectTypeOf(fn).toEqualTypeOf<(input: number) => string>()
  })

  it('should keep the value branch assignable but not callable', () => {
    expectTypeOf<
      Exclude<Updater<number, string>, (...args: Array<any>) => any>
    >().toEqualTypeOf<string>()

    // @ts-expect-error the value branch is not a function
    const _fn: Extract<Updater<number, string>, string> = (input: number) =>
      String(input)
  })

  it('should type the function branch input as TInput and output as TOutput', () => {
    type UpdaterFn = Extract<
      Updater<number, string>,
      (...args: Array<any>) => any
    >

    expectTypeOf<UpdaterFn>().parameter(0).toEqualTypeOf<number>()
    expectTypeOf<UpdaterFn>().returns.toEqualTypeOf<string>()
  })
})

describe('noop', () => {
  it('should resolve to the void overload when called', () => {
    expectTypeOf(noop()).toEqualTypeOf<void>()
  })
})

describe('partialMatchKey', () => {
  it('should only expose the QueryKey overload, not the any implementation', () => {
    expectTypeOf(partialMatchKey)
      .parameter(0)
      .toEqualTypeOf<ReadonlyArray<unknown>>()
    expectTypeOf(partialMatchKey)
      .parameter(1)
      .toEqualTypeOf<ReadonlyArray<unknown>>()
    expectTypeOf(partialMatchKey).returns.toEqualTypeOf<boolean>()

    expectTypeOf(partialMatchKey(['a'], ['a'])).toEqualTypeOf<boolean>()
    // @ts-expect-error a non-QueryKey argument is rejected
    partialMatchKey(1, 2)
  })
})

describe('hashKey', () => {
  it('should only accept an array key', () => {
    // `QueryKey | MutationKey` collapses to a single type here: with an empty
    // `Register`, both resolve to `ReadonlyArray<unknown>`, so the declared
    // union is structurally indistinguishable from either member alone.
    expectTypeOf(hashKey).parameter(0).toEqualTypeOf<ReadonlyArray<unknown>>()

    // @ts-expect-error a non-array key is rejected
    hashKey('a')
  })

  it('should return a string', () => {
    expectTypeOf(hashKey).returns.toEqualTypeOf<string>()
  })
})

describe('matchQuery', () => {
  it('should accept a QueryFilters and any Query', () => {
    expectTypeOf(matchQuery).parameter(0).toEqualTypeOf<QueryFilters>()
    expectTypeOf(matchQuery).returns.toEqualTypeOf<boolean>()

    expectTypeOf(
      matchQuery({ queryKey: ['a'] }, {} as Query<number, Error>),
    ).toEqualTypeOf<boolean>()
  })
})

describe('matchMutation', () => {
  it('should accept a MutationFilters and any Mutation', () => {
    expectTypeOf(matchMutation).parameter(0).toEqualTypeOf<MutationFilters>()
    expectTypeOf(matchMutation).returns.toEqualTypeOf<boolean>()

    expectTypeOf(
      matchMutation({ mutationKey: ['a'] }, {} as Mutation<number, Error>),
    ).toEqualTypeOf<boolean>()
  })
})

describe('replaceEqualDeep', () => {
  it('should return the type of b and not relate it to a', () => {
    const result = replaceEqualDeep({ a: 1 }, { b: '1' })
    expectTypeOf(result).toEqualTypeOf<{ b: string }>()

    expectTypeOf(replaceEqualDeep<number>)
      .parameter(0)
      .toEqualTypeOf<unknown>()
    expectTypeOf(replaceEqualDeep<number>)
      .parameter(1)
      .toEqualTypeOf<number>()
  })

  it('should accept the depth argument optionally', () => {
    expectTypeOf(replaceEqualDeep(1, 2)).toEqualTypeOf<number>()
    expectTypeOf(replaceEqualDeep(1, 2, 0)).toEqualTypeOf<number>()
  })
})

describe('keepPreviousData', () => {
  it('should return the previous data widened with undefined', () => {
    expectTypeOf(keepPreviousData<string>('x')).toEqualTypeOf<
      string | undefined
    >()
    expectTypeOf(keepPreviousData<string>)
      .parameter(0)
      .toEqualTypeOf<string | undefined>()
  })
})

describe('skipToken', () => {
  it('should be a unique symbol, not the widened symbol type', () => {
    expectTypeOf(skipToken).toEqualTypeOf<SkipToken>()
    expectTypeOf(skipToken).not.toEqualTypeOf<symbol>()

    // the sentinel narrows to itself, so a plain symbol is not assignable to it
    const plainSymbol: symbol = skipToken
    expectTypeOf(plainSymbol).toEqualTypeOf<symbol>()

    // @ts-expect-error a plain symbol is not the skipToken sentinel
    assertType<SkipToken>(plainSymbol)
  })
})

describe('shouldThrowError', () => {
  it('should tie params to the parameters of the throwOnError function', () => {
    type ThrowOnError = (error: CustomError, query: Query) => boolean

    expectTypeOf(shouldThrowError<ThrowOnError>)
      .parameter(1)
      .toEqualTypeOf<[error: CustomError, query: Query]>()

    expectTypeOf(
      shouldThrowError<ThrowOnError>,
    ).returns.toEqualTypeOf<boolean>()
  })

  it('should constrain the throwOnError function to one returning a boolean', () => {
    expectTypeOf(
      shouldThrowError<(error: CustomError) => boolean>(
        (_error) => true,
        [new CustomError()],
      ),
    ).toEqualTypeOf<boolean>()

    shouldThrowError<
      // @ts-expect-error a throwOnError function has to return a boolean
      (error: CustomError) => unknown
    >((_error) => undefined, [new CustomError()])
  })

  it('should accept a boolean or undefined as throwOnError', () => {
    type ThrowOnError = (error: CustomError) => boolean

    expectTypeOf(shouldThrowError<ThrowOnError>)
      .parameter(0)
      .toEqualTypeOf<boolean | ThrowOnError | undefined>()

    expectTypeOf(
      shouldThrowError<ThrowOnError>(true, [new CustomError()]),
    ).toEqualTypeOf<boolean>()
  })
})

describe('isServer', () => {
  it('should be typed as a boolean', () => {
    expectTypeOf(isServer).toEqualTypeOf<boolean>()
  })
})
