import {
  Mutation,
  MutationCache,
  MutationObserver,
  QueryClient,
  hydrate,
} from '@tanstack/query-core'
import { createKey, sleep } from '@tanstack/query-test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { executeMutation } from './utils'
import type {
  DefaultError,
  MutationCacheNotifyEvent,
  MutationFunctionContext,
} from '@tanstack/query-core'

describe('mutationCache', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  describe('MutationCacheConfig error callbacks', () => {
    it('should call onError and onSettled when a mutation errors', async () => {
      const key = createKey()
      const onError =
        vi.fn<
          (
            error: DefaultError,
            variables: unknown,
            onMutateResult: unknown,
            mutation: Mutation<unknown, unknown, unknown>,
            context: MutationFunctionContext,
          ) => void
        >()
      const onSuccess =
        vi.fn<
          (
            data: unknown,
            variables: unknown,
            onMutateResult: unknown,
            mutation: Mutation<unknown, unknown, unknown>,
            context: MutationFunctionContext,
          ) => void
        >()
      const onSettled =
        vi.fn<
          (
            data: unknown | undefined,
            error: DefaultError | null,
            variables: unknown,
            onMutateResult: unknown,
            mutation: Mutation<unknown, unknown, unknown>,
            context: MutationFunctionContext,
          ) => void
        >()
      const testCache = new MutationCache({ onError, onSuccess, onSettled })
      const testClient = new QueryClient({ mutationCache: testCache })

      executeMutation(
        testClient,
        {
          mutationKey: key,
          mutationFn: () =>
            sleep(10).then(() => Promise.reject(new Error('error'))),
          onMutate: () => 'result',
        },
        'vars',
      ).catch(() => undefined)
      await vi.advanceTimersByTimeAsync(10)

      const mutation = testCache.getAll()[0]

      expect(onError).toHaveBeenCalledTimes(1)
      expect(onError).toHaveBeenCalledWith(
        new Error('error'),
        'vars',
        'result',
        mutation,
        {
          client: expect.toSatisfy((client) => client === testClient),
          meta: undefined,
          mutationKey: key,
        },
      )
      expect(onSuccess).not.toHaveBeenCalled()
      expect(onSettled).toHaveBeenCalledTimes(1)
      expect(onSettled).toHaveBeenCalledWith(
        undefined,
        new Error('error'),
        'vars',
        'result',
        mutation,
        {
          client: expect.toSatisfy((client) => client === testClient),
          meta: undefined,
          mutationKey: key,
        },
      )
    })

    it('should be awaited', async () => {
      const key = createKey()
      const states: Array<number> = []
      const onError = () =>
        sleep(10).then(() => {
          states.push(1)
          states.push(2)
        })
      const onSettled = () =>
        sleep(10).then(() => {
          states.push(5)
          states.push(6)
        })

      const testCache = new MutationCache({ onError, onSettled })
      const testClient = new QueryClient({ mutationCache: testCache })

      executeMutation(
        testClient,
        {
          mutationKey: key,
          mutationFn: () =>
            sleep(10).then(() => Promise.reject(new Error('error'))),
          onError: () =>
            sleep(10).then(() => {
              states.push(3)
              states.push(4)
            }),
          onSettled: () =>
            sleep(10).then(() => {
              states.push(7)
              states.push(8)
            }),
        },
        'vars',
      ).catch(() => undefined)
      await vi.advanceTimersByTimeAsync(50)
      expect(states).toStrictEqual([1, 2, 3, 4, 5, 6, 7, 8])
    })
  })

  describe('MutationCacheConfig success callbacks', () => {
    it('should call onSuccess and onSettled when a mutation is successful', async () => {
      const key = createKey()
      const onError =
        vi.fn<
          (
            error: DefaultError,
            variables: unknown,
            onMutateResult: unknown,
            mutation: Mutation<unknown, unknown, unknown>,
            context: MutationFunctionContext,
          ) => void
        >()
      const onSuccess =
        vi.fn<
          (
            data: unknown,
            variables: unknown,
            onMutateResult: unknown,
            mutation: Mutation<unknown, unknown, unknown>,
            context: MutationFunctionContext,
          ) => void
        >()
      const onSettled =
        vi.fn<
          (
            data: unknown | undefined,
            error: DefaultError | null,
            variables: unknown,
            onMutateResult: unknown,
            mutation: Mutation<unknown, unknown, unknown>,
            context: MutationFunctionContext,
          ) => void
        >()
      const testCache = new MutationCache({ onError, onSuccess, onSettled })
      const testClient = new QueryClient({ mutationCache: testCache })

      executeMutation(
        testClient,
        {
          mutationKey: key,
          mutationFn: () => sleep(10).then(() => ({ data: 5 })),
          onMutate: () => 'result',
        },
        'vars',
      )
      await vi.advanceTimersByTimeAsync(10)

      const mutation = testCache.getAll()[0]

      expect(onSuccess).toHaveBeenCalledTimes(1)
      expect(onSuccess).toHaveBeenCalledWith(
        { data: 5 },
        'vars',
        'result',
        mutation,
        {
          client: expect.toSatisfy((client) => client === testClient),
          meta: undefined,
          mutationKey: key,
        },
      )
      expect(onError).not.toHaveBeenCalled()
      expect(onSettled).toHaveBeenCalledTimes(1)
      expect(onSettled).toHaveBeenCalledWith(
        { data: 5 },
        null,
        'vars',
        'result',
        mutation,
        {
          client: expect.toSatisfy((client) => client === testClient),
          meta: undefined,
          mutationKey: key,
        },
      )
    })

    it('should be awaited', async () => {
      const key = createKey()
      const states: Array<number> = []
      const onSuccess = () =>
        sleep(10).then(() => {
          states.push(1)
          states.push(2)
        })
      const onSettled = () =>
        sleep(10).then(() => {
          states.push(5)
          states.push(6)
        })
      const testCache = new MutationCache({ onSuccess, onSettled })
      const testClient = new QueryClient({ mutationCache: testCache })

      executeMutation(
        testClient,
        {
          mutationKey: key,
          mutationFn: () => sleep(10).then(() => ({ data: 5 })),
          onSuccess: () =>
            sleep(10).then(() => {
              states.push(3)
              states.push(4)
            }),
          onSettled: () =>
            sleep(10).then(() => {
              states.push(7)
              states.push(8)
            }),
        },
        'vars',
      )
      await vi.advanceTimersByTimeAsync(50)
      expect(states).toStrictEqual([1, 2, 3, 4, 5, 6, 7, 8])
    })
  })

  describe('MutationCacheConfig.onMutate', () => {
    it('should be called before a mutation executes', () => {
      const key = createKey()
      const onMutate =
        vi.fn<
          (
            variables: unknown,
            mutation: Mutation<unknown, unknown, unknown>,
            context: MutationFunctionContext,
          ) => void
        >()
      const testCache = new MutationCache({ onMutate })
      const testClient = new QueryClient({ mutationCache: testCache })

      executeMutation(
        testClient,
        {
          mutationKey: key,
          mutationFn: () => sleep(10).then(() => ({ data: 5 })),
          onMutate: () => 'result',
        },
        'vars',
      )

      const mutation = testCache.getAll()[0]

      expect(onMutate).toHaveBeenCalledWith('vars', mutation, {
        client: expect.toSatisfy((client) => client === testClient),
        meta: undefined,
        mutationKey: key,
      })
    })

    it('should be awaited', async () => {
      const key = createKey()
      const states: Array<number> = []
      const onMutate = () =>
        sleep(10).then(() => {
          states.push(1)
          states.push(2)
        })
      const testCache = new MutationCache({ onMutate })
      const testClient = new QueryClient({ mutationCache: testCache })

      executeMutation(
        testClient,
        {
          mutationKey: key,
          mutationFn: () => sleep(10).then(() => ({ data: 5 })),
          onMutate: () =>
            sleep(10).then(() => {
              states.push(3)
              states.push(4)
            }),
        },
        'vars',
      )
      await vi.advanceTimersByTimeAsync(20)
      expect(states).toStrictEqual([1, 2, 3, 4])
    })

    it('should run options.onMutate synchronously when mutationCache.config.onMutate is not defined', () => {
      const key = createKey()
      const states: Array<string> = []

      // No onMutate in cache config
      const testCache = new MutationCache({})
      const testClient = new QueryClient({ mutationCache: testCache })

      executeMutation(
        testClient,
        {
          mutationKey: key,
          mutationFn: () => sleep(10).then(() => ({ data: 5 })),
          onMutate: () => {
            states.push('onMutate')
            return 'context'
          },
        },
        'vars',
      )
      expect(states).toStrictEqual(['onMutate'])
    })
  })

  describe('find', () => {
    it('should stop calling the predicate after the first match', () => {
      const client = new QueryClient()
      const first = Mutation.build(client, {})
      Mutation.build(client, {})
      const predicate = vi.fn<() => boolean>(() => true)

      expect(client.getMutationCache().find({ predicate })).toBe(first)
      expect(predicate).toHaveBeenCalledTimes(1)
    })

    it('should filter correctly', () => {
      const testCache = new MutationCache()
      const testClient = new QueryClient({ mutationCache: testCache })
      const key = ['mutation', 'vars']

      executeMutation(
        testClient,
        {
          mutationKey: key,
          mutationFn: () => sleep(10).then(() => undefined),
        },
        'vars',
      )

      const [mutation] = testCache.getAll()

      expect(testCache.find({ mutationKey: key })).toStrictEqual(mutation)
      expect(
        testCache.find({ mutationKey: ['mutation'], exact: false }),
      ).toStrictEqual(mutation)
      expect(testCache.find({ mutationKey: ['unknown'] })).toBeUndefined()
      expect(
        testCache.find({
          predicate: (m) => m.options.mutationKey?.[0] === key[0],
        }),
      ).toStrictEqual(mutation)
    })

    it('should use the MutationCache equality function for partial mutation key matching', () => {
      const equalityFn = (a: unknown, b: unknown) =>
        typeof a === 'string' && typeof b === 'string'
          ? a.toLowerCase() === b.toLowerCase()
          : a === b
      const testCache = new MutationCache({ mutationKey: { equalityFn } })
      const testClient = new QueryClient({ mutationCache: testCache })
      const mutation = Mutation.build(testClient, {
        mutationKey: ['todos', { status: 'done' }],
        mutationFn: () => Promise.resolve(),
      })

      expect(
        testCache.find({
          mutationKey: ['TODOS', { status: 'DONE' }],
          exact: false,
        }),
      ).toBe(mutation)
      expect(
        testCache.findAll({
          mutationKey: ['TODOS', { status: 'DONE' }],
        }),
      ).toStrictEqual([mutation])

      testClient.clear()
    })

    it('should use the MutationCache mutation key hash function for exact matching', () => {
      const key = ['todos', { status: 'done' }]
      const hashFn = vi.fn<() => string>(() => 'custom-hash')
      const testCache = new MutationCache({ mutationKey: { hashFn } })
      const testClient = new QueryClient({ mutationCache: testCache })
      const mutation = Mutation.build(testClient, {
        mutationKey: key,
        mutationFn: () => Promise.resolve(),
      })

      expect(testCache.find({ mutationKey: [...key] })).toBe(mutation)
      expect(hashFn).toHaveBeenCalledWith(key)

      testClient.clear()
    })

    it('should not find a mutation without a key by an exact key', () => {
      const testCache = new MutationCache()
      Mutation.build(new QueryClient({ mutationCache: testCache }), {})

      expect(testCache.find({ mutationKey: createKey() })).toBeUndefined()
    })
  })

  describe('findAll', () => {
    it('should filter correctly', () => {
      const testCache = new MutationCache()
      const testClient = new QueryClient({ mutationCache: testCache })

      executeMutation(
        testClient,
        {
          mutationKey: ['a', 1],
          mutationFn: () => sleep(10).then(() => undefined),
        },
        1,
      )
      executeMutation(
        testClient,
        {
          mutationKey: ['a', 2],
          mutationFn: () => sleep(10).then(() => undefined),
        },
        2,
      )
      executeMutation(
        testClient,
        {
          mutationKey: ['b'],
          mutationFn: () => sleep(10).then(() => undefined),
        },
        3,
      )

      const [mutation1, mutation2] = testCache.getAll()

      expect(
        testCache.findAll({ mutationKey: ['a'], exact: false }),
      ).toHaveLength(2)
      expect(testCache.find({ mutationKey: ['a', 1] })).toStrictEqual(mutation1)
      expect(
        testCache.findAll({
          predicate: (m) => m.options.mutationKey?.[1] === 2,
        }),
      ).toStrictEqual([mutation2])
      expect(testCache.findAll({ mutationKey: ['unknown'] })).toStrictEqual([])
    })
  })

  describe('subscribe', () => {
    it('should pass the observer that is added or removed', async () => {
      const testClient = new QueryClient()
      const callback = vi.fn<(event: MutationCacheNotifyEvent) => void>()
      testClient.getMutationCache().subscribe(callback)
      const observer = new MutationObserver(testClient, {
        mutationFn: () => Promise.resolve(),
      })
      const unsubscribe = observer.subscribe(() => undefined)

      await observer.mutate()
      const mutation = testClient.getMutationCache().getAll()[0]
      expect(callback).toHaveBeenCalledWith({
        type: 'observerAdded',
        mutation,
        observer,
      })

      unsubscribe()
      expect(callback).toHaveBeenLastCalledWith({
        type: 'observerRemoved',
        mutation,
        observer,
      })

      testClient.clear()
    })
  })

  describe('updates', () => {
    it('should pass the action of every update', async () => {
      const testClient = new QueryClient()
      const error = new Error('failed')
      const actions: Array<unknown> = []
      testClient.getMutationCache().subscribe((event) => {
        if (event.type === 'updated') {
          actions.push(event.action)
        }
      })
      const mutationFn = vi
        .fn<(variables: string) => Promise<string>>()
        .mockRejectedValueOnce(error)
        .mockResolvedValueOnce('data')
        .mockRejectedValueOnce(error)

      executeMutation(
        testClient,
        { mutationFn, onMutate: () => 'context', retry: 1, retryDelay: 10 },
        'first',
      )
      await vi.advanceTimersByTimeAsync(10)
      executeMutation(testClient, { mutationFn }, 'second').catch(() => {})
      await vi.advanceTimersByTimeAsync(0)

      expect(actions).toStrictEqual([
        { type: 'pending', variables: 'first', isPaused: false },
        {
          type: 'pending',
          context: 'context',
          variables: 'first',
          isPaused: false,
        },
        { type: 'failed', failureCount: 1, error },
        { type: 'success', data: 'data' },
        { type: 'pending', variables: 'second', isPaused: false },
        { type: 'error', error },
      ])
      testClient.clear()
    })
  })

  describe('resumePausedMutations', () => {
    it('should not run a restored mutation that was not paused', async () => {
      const mutationFn = vi.fn<(variables: unknown) => Promise<void>>(() =>
        Promise.resolve(),
      )
      const testClient = new QueryClient({
        defaultOptions: { mutations: { mutationFn } },
      })
      const state = {
        context: undefined,
        data: undefined,
        error: null,
        failureCount: 0,
        failureReason: null,
        status: 'pending' as const,
        submittedAt: 1,
      }
      hydrate(testClient, {
        queries: [],
        mutations: [
          // The app was closed during the request, so the server may have got it
          { state: { ...state, isPaused: false, variables: 'sent' } },
          { state: { ...state, isPaused: true, variables: 'waiting' } },
        ],
      })

      await testClient.resumePausedMutations()

      expect(
        mutationFn.mock.calls.map(([variables]) => variables),
      ).toStrictEqual(['waiting'])
      testClient.clear()
    })
  })

  describe('garbage collection', () => {
    it('should remove unused mutations after gcTime has elapsed', async () => {
      const testCache = new MutationCache()
      const testClient = new QueryClient({ mutationCache: testCache })
      const onSuccess =
        vi.fn<
          (
            data: undefined,
            variables: number,
            onMutateResult: unknown,
            context: MutationFunctionContext,
          ) => void
        >()

      executeMutation(
        testClient,
        {
          mutationKey: ['a', 1],
          gcTime: 10,
          mutationFn: () => sleep(10).then(() => undefined),
          onSuccess,
        },
        1,
      )
      await vi.advanceTimersByTimeAsync(10)
      expect(testCache.getAll()).toHaveLength(1)
      await vi.advanceTimersByTimeAsync(10)
      expect(testCache.getAll()).toHaveLength(0)
      expect(onSuccess).toHaveBeenCalledTimes(1)
    })

    it('should not remove mutations if there are active observers', async () => {
      const queryClient = new QueryClient()
      const observer = new MutationObserver(queryClient, {
        gcTime: 10,
        mutationFn: (input: number) => sleep(10).then(() => input),
      })
      const unsubscribe = observer.subscribe(() => undefined)
      expect(queryClient.getMutationCache().getAll()).toHaveLength(0)

      observer.mutate(1)
      expect(queryClient.getMutationCache().getAll()).toHaveLength(1)
      await vi.advanceTimersByTimeAsync(10)
      expect(queryClient.getMutationCache().getAll()).toHaveLength(1)

      unsubscribe()
      expect(queryClient.getMutationCache().getAll()).toHaveLength(1)
      await vi.advanceTimersByTimeAsync(10)
      expect(queryClient.getMutationCache().getAll()).toHaveLength(0)
    })

    // Zone.js counts pending timers, so an Angular app would not become stable
    it('should have no timer while the mutation is observed', async () => {
      const queryClient = new QueryClient()
      const observer = new MutationObserver(queryClient, {
        mutationFn: (input: number) => Promise.resolve(input),
      })
      const unsubscribe = observer.subscribe(() => undefined)

      const promise = observer.mutate(1)
      expect(vi.getTimerCount()).toBe(0)
      await promise
      expect(vi.getTimerCount()).toBe(0)

      unsubscribe()
      expect(vi.getTimerCount()).toBe(1)
    })

    it('should be garbage collected later when unsubscribed and mutation is pending', async () => {
      const queryClient = new QueryClient()
      const onSuccess =
        vi.fn<
          (
            data: string,
            variables: number,
            onMutateResult: unknown,
            context: MutationFunctionContext,
          ) => void
        >()
      const observer = new MutationObserver(queryClient, {
        gcTime: 10,
        mutationFn: () => sleep(10).then(() => 'data'),
        onSuccess,
      })
      const unsubscribe = observer.subscribe(() => undefined)

      observer.mutate(1)

      unsubscribe()
      expect(queryClient.getMutationCache().getAll()).toHaveLength(1)
      await vi.advanceTimersByTimeAsync(10)
      // unsubscribe should not remove even though gcTime has elapsed b/c mutation is still pending
      expect(queryClient.getMutationCache().getAll()).toHaveLength(1)
      await vi.advanceTimersByTimeAsync(10)
      // should be removed after an additional gcTime wait
      expect(queryClient.getMutationCache().getAll()).toHaveLength(0)
      expect(onSuccess).toHaveBeenCalledTimes(1)
    })

    it('should call callbacks even with gcTime 0 and mutation still pending', async () => {
      const queryClient = new QueryClient()
      const onSuccess =
        vi.fn<
          (
            data: string,
            variables: number,
            onMutateResult: unknown,
            context: MutationFunctionContext,
          ) => void
        >()
      const observer = new MutationObserver(queryClient, {
        gcTime: 0,
        mutationFn: () => sleep(10).then(() => 'data'),
        onSuccess,
      })
      const unsubscribe = observer.subscribe(() => undefined)

      observer.mutate(1)

      unsubscribe()
      await vi.advanceTimersByTimeAsync(11)
      expect(queryClient.getMutationCache().getAll()).toHaveLength(0)
      expect(onSuccess).toHaveBeenCalledTimes(1)
    })

    it('should start the gcTime of an unused mutation when it settles', async () => {
      const queryClient = new QueryClient()
      const observer = new MutationObserver(queryClient, {
        gcTime: 10,
        mutationFn: () => sleep(15),
      })
      const unsubscribe = observer.subscribe(() => undefined)

      void observer.mutate()
      unsubscribe()
      await vi.advanceTimersByTimeAsync(10)
      // Only the timer of `sleep`: a pending mutation doesn't check again and again
      expect(vi.getTimerCount()).toBe(1)

      await vi.advanceTimersByTimeAsync(14)
      expect(queryClient.getMutationCache().getAll()).toHaveLength(1)
      await vi.advanceTimersByTimeAsync(1)
      expect(queryClient.getMutationCache().getAll()).toHaveLength(0)
    })
  })

  describe('clear', () => {
    it('should notify subscribers after all mutations have been removed', () => {
      const testCache = new MutationCache()
      const testClient = new QueryClient({ mutationCache: testCache })
      const mutation1 = Mutation.build(testClient, {})
      const mutation2 = Mutation.build(testClient, {})
      const callback = vi.fn<
        () => Array<Mutation<unknown, Error, unknown, unknown>>
      >(() => testCache.getAll())
      testCache.subscribe(callback)

      testCache.clear()

      expect(callback).toHaveBeenCalledTimes(2)
      expect(callback).toHaveBeenNthCalledWith(1, {
        type: 'removed',
        mutation: mutation1,
      })
      expect(callback).toHaveBeenNthCalledWith(2, {
        type: 'removed',
        mutation: mutation2,
      })
      expect(callback).toHaveNthReturnedWith(1, [])
      expect(callback).toHaveNthReturnedWith(2, [])
      expect(testCache.getAll()).toStrictEqual([])
    })

    it('should preserve mutations added by removal subscribers', () => {
      const testCache = new MutationCache()
      const testClient = new QueryClient({ mutationCache: testCache })
      const original = Mutation.build(testClient, {})
      const key = createKey()
      testCache.subscribe((event) => {
        if (event.type === 'removed' && event.mutation === original) {
          Mutation.build(testClient, { mutationKey: key })
        }
      })

      testCache.clear()

      expect(testCache.getAll()).toHaveLength(1)
      expect(testCache.getAll()[0]?.options.mutationKey).toStrictEqual(key)
    })
  })

  describe('remove', () => {
    it('should remove only the target mutation from scope when multiple scoped mutations exist', () => {
      const testCache = new MutationCache()
      const testClient = new QueryClient({ mutationCache: testCache })

      const mutation1 = Mutation.build(testClient, {
        scope: { id: 'scope1' },
        mutationFn: () => Promise.resolve('data1'),
      })
      const mutation2 = Mutation.build(testClient, {
        scope: { id: 'scope1' },
        mutationFn: () => Promise.resolve('data2'),
      })

      expect(testCache.getAll()).toHaveLength(2)

      testCache.remove(mutation1)

      expect(testCache.getAll()).toHaveLength(1)
      expect(testCache.getAll()).toStrictEqual([mutation2])
    })

    it('should delete scope when removing the only mutation in that scope', () => {
      const testCache = new MutationCache()
      const testClient = new QueryClient({ mutationCache: testCache })

      const mutation = Mutation.build(testClient, {
        scope: { id: 'scope1' },
        mutationFn: () => Promise.resolve('data'),
      })

      expect(testCache.getAll()).toHaveLength(1)

      testCache.remove(mutation)

      expect(testCache.getAll()).toHaveLength(0)
    })

    it('should still notify removal when removing a mutation that does not exist in the cache', () => {
      const testCache = new MutationCache()
      const testClient = new QueryClient({ mutationCache: testCache })

      const mutation = Mutation.build(testClient, {
        mutationFn: () => Promise.resolve('data'),
      })

      expect(testCache.getAll()).toHaveLength(1)
      testCache.remove(mutation)
      expect(testCache.getAll()).toHaveLength(0)

      // Remove again — mutation is already gone from the cache
      const callback = vi.fn<(event: MutationCacheNotifyEvent) => void>()
      const unsubscribe = testCache.subscribe(callback)
      testCache.remove(mutation)

      expect(testCache.getAll()).toHaveLength(0)
      expect(callback).toHaveBeenCalledTimes(1)
      expect(callback).toHaveBeenCalledWith({ type: 'removed', mutation })

      unsubscribe()
    })
  })
})
