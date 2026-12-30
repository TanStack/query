import * as core from '@tanstack/query-core'
import {
  QueryCache as CoreQueryCache,
  QueryClient as QueryClientOrigin,
  QueryObserver,
  skipToken,
} from '@tanstack/query-core'
import {
  MutationCache,
  QueryCache,
  QueryClient,
  cancelQueries,
  getQueriesData,
  getQueryData,
  getQueryState,
  infiniteQuery,
  infiniteQueryOptions,
  invalidateQueries,
  isFetching,
  isMutating,
  query,
  queryOptions,
  refetchQueries,
  removeQueries,
  resetQueries,
  setQueriesData,
  setQueryData,
} from '@tanstack/vue-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ref, unref } from 'vue'
import type { InvalidateQueryFilters } from '@tanstack/query-core'

const queryKeyRef = ['foo', ref('bar')]
const queryKeyUnref = ['foo', 'bar']

const fn = () => 'mock'

describe('QueryCache', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    for (const operation of [
      'cancelQueries',
      'getQueriesData',
      'getQueryData',
      'getQueryState',
      'infiniteQuery',
      'invalidateQueries',
      'isFetching',
      'isMutating',
      'query',
      'refetchQueries',
      'removeQueries',
      'resetQueries',
      'setQueriesData',
      'setQueryData',
    ] as const) {
      vi.spyOn(core, operation)
    }
    for (const method of [
      'setQueryDefaults',
      'getQueryDefaults',
      'setMutationDefaults',
      'getMutationDefaults',
      'setDefaultOptions',
    ] as const) {
      vi.spyOn(QueryClientOrigin.prototype, method)
    }
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  describe('constructor', () => {
    it('should use the queryCache and mutationCache passed in the config', () => {
      const queryCache = new QueryCache()
      const mutationCache = new MutationCache()
      const queryClient = new QueryClient({ queryCache, mutationCache })

      expect(queryClient.getQueryCache()).toBe(queryCache)
      expect(queryClient.getMutationCache()).toBe(mutationCache)
    })
  })

  describe('isFetching', () => {
    it('should properly unwrap 1 parameter', () => {
      const queryClient = new QueryClient()

      isFetching(queryClient, {
        queryKey: queryKeyRef,
      })

      expect(core.isFetching).toHaveBeenCalledWith(queryClient, {
        queryKey: queryKeyUnref,
      })
    })
  })

  describe('isMutating', () => {
    it('should properly unwrap 1 parameter', () => {
      const queryClient = new QueryClient()

      isMutating(queryClient, {
        mutationKey: queryKeyRef,
      })

      expect(core.isMutating).toHaveBeenCalledWith(queryClient, {
        mutationKey: queryKeyUnref,
      })
    })
  })

  describe('getQueryData', () => {
    it('should properly unwrap 1 parameter', () => {
      const queryClient = new QueryClient()

      getQueryData(queryClient, queryKeyRef)

      expect(core.getQueryData).toHaveBeenCalledWith(queryClient, queryKeyUnref)
    })
  })

  describe('getQueriesData', () => {
    it('should properly unwrap queryKey param', () => {
      const queryClient = new QueryClient()

      getQueriesData(queryClient, { queryKey: queryKeyRef })

      expect(core.getQueriesData).toHaveBeenCalledWith(queryClient, {
        queryKey: queryKeyUnref,
      })
    })

    it('should properly unwrap filters param', () => {
      const queryClient = new QueryClient()

      getQueriesData(queryClient, { queryKey: queryKeyRef })

      expect(core.getQueriesData).toHaveBeenCalledWith(queryClient, {
        queryKey: queryKeyUnref,
      })
    })
  })

  describe('setQueryData', () => {
    it('should properly unwrap 3 parameter', () => {
      const queryClient = new QueryClient()

      setQueryData(queryClient, queryKeyRef, fn, {
        updatedAt: ref(3),
      })

      expect(core.setQueryData).toHaveBeenCalledWith(
        queryClient,
        queryKeyUnref,
        fn,
        { updatedAt: 3 },
      )
    })
  })

  describe('setQueriesData', () => {
    it('should properly unwrap params with queryKey', () => {
      const queryClient = new QueryClient()

      setQueriesData(queryClient, { queryKey: queryKeyRef }, fn, {
        updatedAt: ref(3),
      })

      expect(core.setQueriesData).toHaveBeenCalledWith(
        queryClient,
        { queryKey: queryKeyUnref },
        fn,
        { updatedAt: 3 },
      )
    })

    it('should properly unwrap params with filters', () => {
      const queryClient = new QueryClient()

      setQueriesData(queryClient, { queryKey: queryKeyRef }, fn, {
        updatedAt: ref(3),
      })

      expect(core.setQueriesData).toHaveBeenCalledWith(
        queryClient,
        { queryKey: queryKeyUnref },
        fn,
        { updatedAt: 3 },
      )
    })
  })

  describe('getQueryState', () => {
    it('should properly unwrap 1 parameter', () => {
      const queryClient = new QueryClient()

      getQueryState(queryClient, queryKeyRef)

      expect(core.getQueryState).toHaveBeenCalledWith(
        queryClient,
        queryKeyUnref,
      )
    })
  })

  describe('removeQueries', () => {
    it('should properly unwrap 1 parameter', () => {
      const queryClient = new QueryClient()

      removeQueries(queryClient, {
        queryKey: queryKeyRef,
      })

      expect(core.removeQueries).toHaveBeenCalledWith(queryClient, {
        queryKey: queryKeyUnref,
      })
    })
  })

  describe('resetQueries', () => {
    it('should properly unwrap 2 parameter', () => {
      const queryClient = new QueryClient()

      resetQueries(
        queryClient,
        {
          queryKey: queryKeyRef,
        },
        { cancelRefetch: ref(false) },
      )

      expect(core.resetQueries).toHaveBeenCalledWith(
        queryClient,
        {
          queryKey: queryKeyUnref,
        },
        { cancelRefetch: false },
      )
    })
  })

  describe('cancelQueries', () => {
    it('should properly unwrap 2 parameter', () => {
      const queryClient = new QueryClient()

      cancelQueries(
        queryClient,
        {
          queryKey: queryKeyRef,
        },
        { revert: ref(false) },
      )

      expect(core.cancelQueries).toHaveBeenCalledWith(
        queryClient,
        {
          queryKey: queryKeyUnref,
        },
        { revert: false },
      )
    })
  })

  describe('invalidateQueries', () => {
    it('should use the same getter filter for invalidation and refetch', async ({
      onTestFinished,
    }) => {
      const queryClient = new QueryClient()
      const fetchTodos = vi.fn<() => string>(() => 'updated todos')
      const fetchProfile = vi.fn<() => string>(() => 'updated profile')
      const todos = new QueryObserver(queryClient, {
        queryKey: ['todos'],
        queryFn: fetchTodos,
        initialData: 'todos',
        staleTime: Infinity,
      })
      const profile = new QueryObserver(queryClient, {
        queryKey: ['profile'],
        queryFn: fetchProfile,
        initialData: 'profile',
        staleTime: Infinity,
      })
      onTestFinished(todos.subscribe(() => {}))
      onTestFinished(profile.subscribe(() => {}))

      const target = ref('todos')
      const getFilters = vi.fn<() => InvalidateQueryFilters>(() => ({
        queryKey: [target.value],
      }))
      const invalidation = invalidateQueries(queryClient, getFilters)
      target.value = 'profile'

      expect(todos.getCurrentResult().isStale).toBe(true)
      expect(profile.getCurrentResult().isStale).toBe(false)
      await invalidation
      expect(getFilters).toHaveBeenCalledTimes(1)
      expect(fetchTodos).toHaveBeenCalledTimes(1)
      expect(fetchProfile).not.toHaveBeenCalled()
    })

    it('should unwrap refs in a getter filter with a core query cache', async () => {
      const queryClient = new QueryClient({ queryCache: new CoreQueryCache() })
      setQueryData(queryClient, queryKeyUnref, 'data')
      setQueryData(queryClient, ['foo', 'other'], 'other')

      await invalidateQueries(queryClient, () => ({
        queryKey: queryKeyRef,
        refetchType: 'none',
      }))

      expect(getQueryState(queryClient, queryKeyUnref)?.isInvalidated).toBe(
        true,
      )
      expect(getQueryState(queryClient, ['foo', 'other'])?.isInvalidated).toBe(
        false,
      )
    })

    it('should properly unwrap 2 parameter', () => {
      const queryClient = new QueryClient()

      invalidateQueries(
        queryClient,
        {
          queryKey: queryKeyRef,
        },
        { cancelRefetch: ref(false) },
      )

      expect(core.invalidateQueries).toHaveBeenCalledWith(
        queryClient,
        {
          queryKey: queryKeyUnref,
          refetchType: 'none',
        },
        { cancelRefetch: false },
      )
    })

    // #7694
    it('should call invalidateQueries immediately and refetchQueries after sleep', async () => {
      const queryClient = new QueryClient()

      invalidateQueries(queryClient, {
        queryKey: queryKeyRef,
      })

      expect(core.invalidateQueries).toHaveBeenCalledTimes(1)
      expect(core.invalidateQueries).toHaveBeenCalledWith(
        queryClient,
        { queryKey: queryKeyUnref, refetchType: 'none' },
        {},
      )
      expect(core.refetchQueries).not.toHaveBeenCalled()
      await vi.advanceTimersByTimeAsync(0)
      expect(core.refetchQueries).toHaveBeenCalledTimes(1)
      expect(core.refetchQueries).toHaveBeenCalledWith(
        queryClient,
        { queryKey: queryKeyUnref, type: 'active' },
        {},
      )
    })

    it('should pass refetchType as type and the options to refetchQueries', async () => {
      const queryClient = new QueryClient()

      invalidateQueries(
        queryClient,
        { queryKey: queryKeyRef, refetchType: 'all', type: 'inactive' },
        { cancelRefetch: ref(false) },
      )

      await vi.advanceTimersByTimeAsync(0)
      expect(core.refetchQueries).toHaveBeenCalledWith(
        queryClient,
        { queryKey: queryKeyUnref, refetchType: 'all', type: 'all' },
        { cancelRefetch: false },
      )
    })

    it('should call invalidateQueries immediately and not call refetchQueries', async () => {
      const queryClient = new QueryClient()

      invalidateQueries(queryClient, {
        queryKey: queryKeyRef,
        refetchType: 'none',
      })

      expect(core.invalidateQueries).toHaveBeenCalledWith(
        queryClient,
        { queryKey: queryKeyUnref, refetchType: 'none' },
        {},
      )
      expect(core.refetchQueries).not.toHaveBeenCalled()
      await vi.advanceTimersByTimeAsync(0)
      expect(core.refetchQueries).not.toHaveBeenCalled()
    })
  })

  describe('refetchQueries', () => {
    it('should properly unwrap 2 parameter', () => {
      const queryClient = new QueryClient()

      refetchQueries(
        queryClient,
        {
          queryKey: queryKeyRef,
        },
        { cancelRefetch: ref(false) },
      )

      expect(core.refetchQueries).toHaveBeenCalledWith(
        queryClient,
        {
          queryKey: queryKeyUnref,
        },
        { cancelRefetch: false },
      )
    })
  })

  describe('query', () => {
    it('should read the cache when a ref holds skipToken', async () => {
      const client = new QueryClient()
      const queryKey = ['skipped', ref('key')]
      const options = { queryKey, queryFn: ref(skipToken) }

      await expect(query(client, options)).resolves.toBeUndefined()

      setQueryData(client, ['skipped', 'key'], 'cached')
      await expect(query(client, options)).resolves.toBe('cached')
    })

    it('should properly unwrap queryKey', () => {
      const queryClient = new QueryClient()

      query(queryClient, {
        queryKey: queryKeyRef,
      })

      expect(core.query).toHaveBeenCalledWith(queryClient, {
        queryKey: queryKeyUnref,
      })
    })

    it('should properly unwrap staleTime, and select', () => {
      const queryClient = new QueryClient()
      const staleTime = () => 1000
      const select = (data: string) => data.length

      query(queryClient, {
        queryKey: queryKeyRef,
        staleTime: ref(staleTime),
        select: ref(select),
      })

      expect(core.query).toHaveBeenCalledWith(queryClient, {
        queryKey: queryKeyUnref,
        staleTime,
        select,
      })
    })

    it('should accept explicitly resolved getter options and unwrap queryKey', () => {
      const queryClient = new QueryClient()
      const options = queryOptions(() => ({
        queryKey: queryKeyRef,
        queryFn: fn,
      }))

      query(queryClient, options())

      expect(core.query).toHaveBeenCalledWith(queryClient, {
        queryKey: queryKeyUnref,
        queryFn: fn,
      })
    })
  })

  describe('infiniteQuery', () => {
    it('should properly unwrap queryKey, initialPageParam, pages, and select', () => {
      const queryClient = new QueryClient()
      const getNextPageParam = () => 1
      const select = (data: { pages: Array<string> }) => data.pages.length

      infiniteQuery(queryClient, {
        queryKey: queryKeyRef,
        initialPageParam: ref(0),
        pages: ref(2),
        getNextPageParam: ref(getNextPageParam),
        select: ref(select),
      })

      expect(core.infiniteQuery).toHaveBeenCalledWith(
        queryClient,
        expect.objectContaining({
          queryKey: queryKeyUnref,
          initialPageParam: 0,
          pages: 2,
          getNextPageParam,
          select,
        }),
      )
    })

    it('should properly unwrap getNextPageParam when using infiniteQueryOptions', () => {
      const queryClient = new QueryClient()
      const getNextPageParam = () => 12

      const options = infiniteQueryOptions({
        queryKey: queryKeyRef,
        queryFn: fn,
        initialPageParam: ref(0),
        getNextPageParam: ref(getNextPageParam),
      })

      infiniteQuery(queryClient, {
        ...unref(options),
        staleTime: 0,
        pages: 1,
      })

      expect(core.infiniteQuery).toHaveBeenCalledWith(
        queryClient,
        expect.objectContaining({
          queryKey: queryKeyUnref,
          initialPageParam: 0,
          pages: 1,
          getNextPageParam,
        }),
      )
    })
  })

  describe('setDefaultOptions', () => {
    it('should properly unwrap parameters', () => {
      const queryClient = new QueryClient()

      queryClient.setDefaultOptions({
        queries: {
          enabled: ref(false),
        },
      })

      expect(
        QueryClientOrigin.prototype.setDefaultOptions,
      ).toHaveBeenCalledWith({
        queries: {
          enabled: false,
        },
      })
    })
  })

  describe('setQueryDefaults', () => {
    it('should properly unwrap parameters', () => {
      const queryClient = new QueryClient()

      queryClient.setQueryDefaults(queryKeyRef, {
        enabled: ref(false),
      })

      expect(QueryClientOrigin.prototype.setQueryDefaults).toHaveBeenCalledWith(
        queryKeyUnref,
        {
          enabled: false,
        },
      )
    })
  })

  describe('getQueryDefaults', () => {
    it('should properly unwrap parameters', () => {
      const queryClient = new QueryClient()

      queryClient.getQueryDefaults(queryKeyRef)

      expect(QueryClientOrigin.prototype.getQueryDefaults).toHaveBeenCalledWith(
        queryKeyUnref,
      )
    })
  })

  describe('setMutationDefaults', () => {
    it('should properly unwrap parameters', () => {
      const queryClient = new QueryClient()

      queryClient.setMutationDefaults(queryKeyRef, {
        mutationKey: queryKeyRef,
      })

      expect(
        QueryClientOrigin.prototype.setMutationDefaults,
      ).toHaveBeenCalledWith(queryKeyUnref, {
        mutationKey: queryKeyUnref,
      })
    })
  })

  describe('getMutationDefaults', () => {
    it('should properly unwrap parameters', () => {
      const queryClient = new QueryClient()

      queryClient.getMutationDefaults(queryKeyRef)

      expect(
        QueryClientOrigin.prototype.getMutationDefaults,
      ).toHaveBeenCalledWith(queryKeyUnref)
    })
  })
})
