import { createKey, sleep } from '@tanstack/query-test-utils'
import { assertType, describe, expectTypeOf, it } from 'vitest'
import { computed, reactive, ref } from 'vue-demi'
import { infiniteQueryOptions } from '../infiniteQueryOptions'
import { useInfiniteQuery } from '../useInfiniteQuery'
import type { InfiniteData } from '@tanstack/query-core'

describe('Discriminated union return type', () => {
  it('should have possibly undefined data by default', () => {
    const key = createKey()
    const query = reactive(
      useInfiniteQuery({
        queryKey: key,
        queryFn: () => sleep(0).then(() => 'Some data'),
        getNextPageParam: () => undefined,
        initialPageParam: 0,
      }),
    )

    // TODO: Order of generics prevents pageParams to be typed correctly. Using `unknown` for now
    expectTypeOf(query.data).toEqualTypeOf<
      InfiniteData<string, unknown> | undefined
    >()
  })

  it('should have defined data when initialData is provided as an object', () => {
    const key = createKey()
    const query = reactive(
      useInfiniteQuery({
        queryKey: key,
        queryFn: () => sleep(0).then(() => 'Some data'),
        getNextPageParam: () => undefined,
        initialPageParam: 0,
        initialData: { pages: ['Some data'], pageParams: [0] },
      }),
    )

    expectTypeOf(query.data).toEqualTypeOf<InfiniteData<string, unknown>>()
  })

  it('should have defined data when initialData is provided as a function which always returns the data', () => {
    const key = createKey()
    const query = reactive(
      useInfiniteQuery({
        queryKey: key,
        queryFn: () => sleep(0).then(() => 'Some data'),
        getNextPageParam: () => undefined,
        initialPageParam: 0,
        initialData: () => ({ pages: ['Some data'], pageParams: [0] }),
      }),
    )

    expectTypeOf(query.data).toEqualTypeOf<InfiniteData<string, unknown>>()
  })

  it('should have defined data when query is success', () => {
    const key = createKey()
    const query = reactive(
      useInfiniteQuery({
        queryKey: key,
        queryFn: () => sleep(0).then(() => 'Some data'),
        getNextPageParam: () => undefined,
        initialPageParam: 0,
      }),
    )

    if (query.isSuccess) {
      // TODO: Order of generics prevents pageParams to be typed correctly. Using `unknown` for now
      expectTypeOf(query.data).toEqualTypeOf<InfiniteData<string, unknown>>()
    }
  })

  it('should have null error when query is success', () => {
    const key = createKey()
    const query = reactive(
      useInfiniteQuery({
        queryKey: key,
        queryFn: () => sleep(0).then(() => 'Some data'),
        getNextPageParam: () => undefined,
        initialPageParam: 0,
      }),
    )

    if (query.isSuccess) {
      expectTypeOf(query.error).toEqualTypeOf<null>()
    }
  })

  it('should have undefined data when query is pending', () => {
    const key = createKey()
    const query = reactive(
      useInfiniteQuery({
        queryKey: key,
        queryFn: () => sleep(0).then(() => 'Some data'),
        getNextPageParam: () => undefined,
        initialPageParam: 0,
      }),
    )

    if (query.isPending) {
      expectTypeOf(query.data).toEqualTypeOf<undefined>()
    }
  })

  it('should have defined error when query is error', () => {
    const key = createKey()
    const query = reactive(
      useInfiniteQuery({
        queryKey: key,
        queryFn: () => sleep(0).then(() => 'Some data'),
        getNextPageParam: () => undefined,
        initialPageParam: 0,
      }),
    )

    if (query.isError) {
      expectTypeOf(query.error).toEqualTypeOf<Error>()
    }
  })

  it('should accept computed options', () => {
    const key = createKey()
    const options = computed(() => ({
      queryKey: key,
      queryFn: () => sleep(0).then(() => 'Some data'),
      getNextPageParam: () => undefined,
      initialPageParam: 0,
    }))
    const query = reactive(useInfiniteQuery(options))

    if (query.isSuccess) {
      expectTypeOf(query.data).toEqualTypeOf<InfiniteData<string, unknown>>()
    }
  })

  it('should accept computed options using infiniteQueryOptions', () => {
    const key = createKey()
    const options = computed(() =>
      infiniteQueryOptions({
        queryKey: key,
        queryFn: () => sleep(0).then(() => 'Some data'),
        getNextPageParam: () => undefined,
        initialPageParam: 0,
      }),
    )
    const query = reactive(useInfiniteQuery(options))

    if (query.isSuccess) {
      expectTypeOf(query.data).toEqualTypeOf<InfiniteData<string, unknown>>()
    }
  })

  it('should accept plain options using infiniteQueryOptions', () => {
    const key = createKey()
    const options = () =>
      infiniteQueryOptions({
        queryKey: key,
        queryFn: () => sleep(0).then(() => 'Some data'),
        getNextPageParam: () => undefined,
        initialPageParam: 0,
      })
    const query = reactive(useInfiniteQuery(options))

    if (query.isSuccess) {
      expectTypeOf(query.data).toEqualTypeOf<InfiniteData<string, unknown>>()
    }
  })
})

describe('queryKey reactivity rules', () => {
  it('should reject a bare reactive getter for the whole queryKey array', () => {
    const id = ref(1)
    assertType(
      useInfiniteQuery({
        // @ts-expect-error when passed directly to useInfiniteQuery, queryKey cannot be a bare
        // reactive getter for the whole array (queryOptions() allows this)
        queryKey: () => ['post', id.value],
        queryFn: () => sleep(0).then(() => 'Some data'),
        getNextPageParam: () => undefined,
        initialPageParam: 0,
      }),
    )
  })

  it('should pass reactive getters inside the queryKey to queryFn as the values they return', () => {
    const id = ref(1)
    useInfiniteQuery({
      queryKey: ['post', () => id.value] as const,
      queryFn: ({ queryKey }) => {
        expectTypeOf(queryKey).toEqualTypeOf<readonly ['post', number]>()
        return sleep(0).then(() => 'Some data')
      },
      getNextPageParam: () => undefined,
      initialPageParam: 0,
    })
  })
})
