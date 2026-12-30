import { AsyncLocalStorage } from 'node:async_hooks'
import {
  Mutation,
  MutationCache,
  MutationObserver,
  QueryClient,
  focusManager,
  noop,
  onlineManager,
} from '@tanstack/query-core'
import { createKey, sleep } from '@tanstack/query-test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { executeMutation, mockOnlineManagerIsOnline } from './utils'
import type {
  MutationCacheNotifyEvent,
  MutationFunctionContext,
  MutationState,
} from '@tanstack/query-core'

describe('mutation', () => {
  let queryClient: QueryClient

  beforeEach(() => {
    vi.useFakeTimers()
    queryClient = new QueryClient()
    queryClient.mount()
  })

  afterEach(() => {
    queryClient.clear()
    vi.useRealTimers()
  })

  it('should accept null values in mutate', async () => {
    let variables

    const mutation = new MutationObserver(queryClient, {
      mutationFn: (vars: unknown) => {
        variables = vars
        return Promise.resolve(vars)
      },
    })

    mutation.mutate(null)
    await vi.advanceTimersByTimeAsync(0)
    expect(variables).toBeNull()
  })

  it('should be able to set defaults with setMutationDefaults', async () => {
    const key = createKey()
    const fn =
      vi.fn<
        (
          variables: string,
          context: MutationFunctionContext,
        ) => Promise<unknown>
      >()

    queryClient.setMutationDefaults(key, {
      mutationFn: fn,
    })

    executeMutation(
      queryClient,
      {
        mutationKey: key,
      },
      'vars',
    )
    await vi.advanceTimersByTimeAsync(0)
    expect(fn).toHaveBeenCalledTimes(1)
    expect(fn).toHaveBeenCalledWith('vars', {
      client: expect.toSatisfy((client) => client === queryClient),
      meta: undefined,
      mutationKey: key,
    })
  })

  it('should set correct success states on mutation', async () => {
    const mutation = new MutationObserver(queryClient, {
      mutationFn: (text: string) => sleep(10).then(() => text),
      onMutate: (text) => text,
    })

    expect(mutation.getCurrentResult()).toStrictEqual({
      context: undefined,
      data: undefined,
      error: null,
      failureCount: 0,
      failureReason: null,
      isError: false,
      isIdle: true,
      isPending: false,
      isPaused: false,
      isSuccess: false,
      mutate: mutation.mutate,
      reset: mutation.reset,
      status: 'idle',
      variables: undefined,
      submittedAt: 0,
    })

    const states: Array<MutationState<string, unknown, string, string>> = []

    mutation.subscribe((state) => {
      states.push(state)
    })

    mutation.mutate('todo')
    await vi.advanceTimersByTimeAsync(0)
    expect(states[0]).toStrictEqual({
      context: undefined,
      data: undefined,
      error: null,
      failureCount: 0,
      failureReason: null,
      isError: false,
      isIdle: false,
      isPending: true,
      isPaused: false,
      isSuccess: false,
      mutate: mutation.mutate,
      reset: mutation.reset,
      status: 'pending',
      variables: 'todo',
      submittedAt: expect.any(Number),
    })
    await vi.advanceTimersByTimeAsync(0)
    expect(states[1]).toStrictEqual({
      context: 'todo',
      data: undefined,
      error: null,
      failureCount: 0,
      failureReason: null,
      isError: false,
      isIdle: false,
      isPending: true,
      isPaused: false,
      isSuccess: false,
      mutate: mutation.mutate,
      reset: mutation.reset,
      status: 'pending',
      variables: 'todo',
      submittedAt: expect.any(Number),
    })
    await vi.advanceTimersByTimeAsync(10)
    expect(states[2]).toStrictEqual({
      context: 'todo',
      data: 'todo',
      error: null,
      failureCount: 0,
      failureReason: null,
      isError: false,
      isIdle: false,
      isPending: false,
      isPaused: false,
      isSuccess: true,
      mutate: mutation.mutate,
      reset: mutation.reset,
      status: 'success',
      variables: 'todo',
      submittedAt: expect.any(Number),
    })
  })

  it('should set correct error states on mutation', async () => {
    const mutation = new MutationObserver(queryClient, {
      mutationFn: (_: string) =>
        sleep(20).then(() => Promise.reject(new Error('err'))),
      onMutate: (text) => text,
      retry: 1,
      retryDelay: 10,
    })

    const states: Array<MutationState<string, unknown, string, string>> = []

    mutation.subscribe((state) => {
      states.push(state)
    })

    mutation.mutate('todo').catch(() => undefined)
    await vi.advanceTimersByTimeAsync(0)
    expect(states[0]).toStrictEqual({
      context: undefined,
      data: undefined,
      error: null,
      failureCount: 0,
      failureReason: null,
      isError: false,
      isIdle: false,
      isPending: true,
      isPaused: false,
      isSuccess: false,
      mutate: mutation.mutate,
      reset: mutation.reset,
      status: 'pending',
      variables: 'todo',
      submittedAt: expect.any(Number),
    })
    await vi.advanceTimersByTimeAsync(0)
    expect(states[1]).toStrictEqual({
      context: 'todo',
      data: undefined,
      error: null,
      failureCount: 0,
      failureReason: null,
      isError: false,
      isIdle: false,
      isPending: true,
      isPaused: false,
      isSuccess: false,
      mutate: mutation.mutate,
      reset: mutation.reset,
      status: 'pending',
      variables: 'todo',
      submittedAt: expect.any(Number),
    })
    await vi.advanceTimersByTimeAsync(20)
    expect(states[2]).toStrictEqual({
      context: 'todo',
      data: undefined,
      error: null,
      failureCount: 1,
      failureReason: new Error('err'),
      isError: false,
      isIdle: false,
      isPending: true,
      isPaused: false,
      isSuccess: false,
      mutate: mutation.mutate,
      reset: mutation.reset,
      status: 'pending',
      variables: 'todo',
      submittedAt: expect.any(Number),
    })
    await vi.advanceTimersByTimeAsync(30)
    expect(states[3]).toStrictEqual({
      context: 'todo',
      data: undefined,
      error: new Error('err'),
      failureCount: 2,
      failureReason: new Error('err'),
      isError: true,
      isIdle: false,
      isPending: false,
      isPaused: false,
      isSuccess: false,
      mutate: mutation.mutate,
      reset: mutation.reset,
      status: 'error',
      variables: 'todo',
      submittedAt: expect.any(Number),
    })
  })

  it('should be able to restore a mutation', async () => {
    const key = createKey()

    const onMutate =
      vi.fn<(variables: string, context: MutationFunctionContext) => void>()
    const onSuccess =
      vi.fn<
        (
          data: string,
          variables: string,
          onMutateResult: unknown,
          context: MutationFunctionContext,
        ) => void
      >()
    const onSettled =
      vi.fn<
        (
          data: string | undefined,
          error: Error | null,
          variables: string,
          onMutateResult: unknown,
          context: MutationFunctionContext,
        ) => void
      >()

    queryClient.setMutationDefaults(key, {
      mutationFn: (text: string) => sleep(10).then(() => text),
      onMutate,
      onSuccess,
      onSettled,
    })

    const mutation = Mutation.build<string, unknown, string, string>(
      queryClient,
      {
        mutationKey: key,
      },
      {
        context: 'todo',
        data: undefined,
        error: null,
        failureCount: 1,
        failureReason: 'err',
        isPaused: true,
        status: 'pending',
        variables: 'todo',
        submittedAt: 1,
      },
    )

    expect(mutation.state).toStrictEqual({
      context: 'todo',
      data: undefined,
      error: null,
      failureCount: 1,
      failureReason: 'err',
      isPaused: true,
      status: 'pending',
      variables: 'todo',
      submittedAt: 1,
    })

    void queryClient.resumePausedMutations()

    // check that the mutation is correctly resumed
    expect(mutation.state).toStrictEqual({
      context: 'todo',
      data: undefined,
      error: null,
      failureCount: 1,
      failureReason: 'err',
      isPaused: false,
      status: 'pending',
      variables: 'todo',
      submittedAt: 1,
    })
    await vi.advanceTimersByTimeAsync(10)
    expect(mutation.state).toStrictEqual({
      context: 'todo',
      data: 'todo',
      error: null,
      failureCount: 0,
      failureReason: null,
      isPaused: false,
      status: 'success',
      variables: 'todo',
      submittedAt: 1,
    })

    expect(onMutate).not.toHaveBeenCalled()
    expect(onSuccess).toHaveBeenCalledWith('todo', 'todo', 'todo', {
      client: expect.toSatisfy((client) => client === queryClient),
      meta: undefined,
      mutationKey: key,
    })
    expect(onSettled).toHaveBeenCalledWith('todo', null, 'todo', 'todo', {
      client: expect.toSatisfy((client) => client === queryClient),
      meta: undefined,
      mutationKey: key,
    })
  })

  it('should not add an existing observer with addObserver', () => {
    const mutationCache = queryClient.getMutationCache()
    const observer = new MutationObserver(queryClient, {})
    const currentMutation = Mutation.build(queryClient, {})

    const fn = vi.fn<(type: MutationCacheNotifyEvent['type']) => void>()

    const unsubscribe = mutationCache.subscribe((event) => {
      fn(event.type)
    })

    currentMutation.addObserver(observer)
    currentMutation.addObserver(observer)

    expect(fn).toHaveBeenCalledTimes(1)
    expect(fn).toHaveBeenCalledWith('observerAdded')

    unsubscribe()
  })

  it('should throw an error from mutate if no mutationFn found', async () => {
    const mutation = new MutationObserver(queryClient, {
      mutationFn: undefined,
      retry: false,
    })

    let error: any
    try {
      await mutation.mutate()
    } catch (err) {
      error = err
    }
    expect(error).toStrictEqual(new Error('No mutationFn found'))
  })

  it('should update the mutation state with mutate even without an active subscription 1', async () => {
    const onSuccess =
      vi.fn<
        (
          data: string,
          variables: void,
          onMutateResult: unknown,
          context: MutationFunctionContext,
        ) => void
      >()
    const onSettled =
      vi.fn<
        (
          data: string | undefined,
          error: Error | null,
          variables: void,
          onMutateResult: unknown,
          context: MutationFunctionContext,
        ) => void
      >()

    const mutation = new MutationObserver(queryClient, {
      mutationFn: () => {
        return Promise.resolve('update')
      },
    })

    mutation.mutate(undefined, { onSuccess, onSettled })
    await vi.advanceTimersByTimeAsync(0)
    expect(mutation.getCurrentResult().data).toBe('update')
    expect(onSuccess).not.toHaveBeenCalled()
    expect(onSettled).not.toHaveBeenCalled()
  })

  it('should update the mutation state with mutate even without an active subscription 2', async () => {
    const onSuccess =
      vi.fn<
        (
          data: string,
          variables: void,
          onMutateResult: unknown,
          context: MutationFunctionContext,
        ) => void
      >()
    const onSettled =
      vi.fn<
        (
          data: string | undefined,
          error: Error | null,
          variables: void,
          onMutateResult: unknown,
          context: MutationFunctionContext,
        ) => void
      >()

    const mutation = new MutationObserver(queryClient, {
      mutationFn: () => {
        return Promise.resolve('update')
      },
    })

    mutation.mutate(undefined, { onSuccess, onSettled })
    await vi.advanceTimersByTimeAsync(0)
    expect(mutation.getCurrentResult().data).toBe('update')
    expect(onSuccess).not.toHaveBeenCalled()
    expect(onSettled).not.toHaveBeenCalled()
  })

  it('should see updated options in mutation callbacks', async () => {
    const onSuccess = vi.fn<(value: number) => void>()

    const mutation = new MutationObserver(queryClient, {
      mutationFn: () => sleep(100).then(() => Promise.resolve('update')),
      onSuccess: () => {
        onSuccess(1)
      },
    })

    void mutation.mutate()

    mutation.setOptions({
      mutationFn: () => sleep(100).then(() => Promise.resolve('update')),
      onSuccess: () => {
        onSuccess(2)
      },
    })
    await vi.advanceTimersByTimeAsync(100)
    expect(onSuccess).toHaveBeenCalledTimes(1)

    expect(onSuccess).toHaveBeenCalledWith(2)
  })

  it('should not continue a retry while the window is not focused', async () => {
    const key = createKey()
    let count = 0

    focusManager.setFocused(false)

    try {
      executeMutation(
        queryClient,
        {
          mutationKey: key,
          networkMode: 'always',
          retry: 1,
          retryDelay: 10,
          mutationFn: () => {
            count++
            return Promise.reject(new Error('error'))
          },
        },
        'vars',
      ).catch(() => undefined)

      await vi.advanceTimersByTimeAsync(10)
      expect(count).toBe(1)
      expect(
        queryClient.getMutationCache().find({ mutationKey: key })?.state
          .isPaused,
      ).toBe(true)

      void queryClient.resumePausedMutations()
      await vi.advanceTimersByTimeAsync(0)
      expect(count).toBe(1)

      focusManager.setFocused(true)
      await vi.advanceTimersByTimeAsync(0)
      expect(count).toBe(2)
    } finally {
      focusManager.setFocused(undefined)
    }
  })

  describe('scoped mutations', () => {
    it('should run mutations in the same scope in serial', async () => {
      const key1 = createKey()
      const key2 = createKey()

      const results: Array<string> = []

      executeMutation(
        queryClient,
        {
          mutationKey: key1,
          scope: {
            id: 'scope',
          },
          mutationFn: async () => {
            results.push('start-A')
            await sleep(10)
            results.push('finish-A')
            return 'a'
          },
        },
        'vars1',
      )
      expect(
        queryClient.getMutationCache().find({ mutationKey: key1 })?.state,
      ).toMatchObject({
        status: 'pending',
        isPaused: false,
      })

      executeMutation(
        queryClient,
        {
          mutationKey: key2,
          scope: {
            id: 'scope',
          },
          mutationFn: async () => {
            results.push('start-B')
            await sleep(10)
            results.push('finish-B')
            return 'b'
          },
        },
        'vars2',
      )
      expect(
        queryClient.getMutationCache().find({ mutationKey: key2 })?.state,
      ).toMatchObject({
        status: 'pending',
        isPaused: true,
      })
      await vi.advanceTimersByTimeAsync(20)
      expect(results).toStrictEqual([
        'start-A',
        'finish-A',
        'start-B',
        'finish-B',
      ])
    })

    it.each([
      { change: 'changes', scope: { id: 'other' } },
      { change: 'is removed', scope: undefined },
    ])(
      'should run the next mutation in the original scope when the scope option $change while pending',
      async ({ scope }) => {
        const observer1 = new MutationObserver(queryClient, {
          scope: { id: 'scope' },
          mutationFn: () => sleep(10).then(() => 'first'),
        })
        const observer2 = new MutationObserver(queryClient, {
          scope: { id: 'scope' },
          mutationFn: () => sleep(10).then(() => 'second'),
        })

        observer1.mutate()
        observer2.mutate()
        await vi.advanceTimersByTimeAsync(0)
        expect(observer2.getCurrentResult().isPaused).toBe(true)

        observer1.setOptions({
          scope,
          mutationFn: () => sleep(10).then(() => 'first'),
        })
        await vi.advanceTimersByTimeAsync(20)

        expect(observer2.getCurrentResult()).toMatchObject({
          data: 'second',
          isPaused: false,
          status: 'success',
        })
      },
    )

    it('should use a changed scope option for the next mutate call', async () => {
      const mutationCache = queryClient.getMutationCache()
      const observer = new MutationObserver(queryClient, {
        scope: { id: 'first' },
        mutationFn: () => sleep(10).then(() => 'data'),
      })

      observer.mutate()
      observer.setOptions({
        scope: { id: 'second' },
        mutationFn: () => sleep(10).then(() => 'data'),
      })
      observer.mutate()

      expect(
        mutationCache.getAll().map((mutation) => mutation.options.scope?.id),
      ).toStrictEqual(['first', 'second'])
      await vi.advanceTimersByTimeAsync(10)
    })

    it('should keep the queue running when the scope of a waiting mutation changes', async () => {
      const results: Array<string> = []
      const mutate = (name: string) => {
        const observer = new MutationObserver(queryClient, {
          scope: { id: 'scope' },
          mutationFn: () => sleep(10).then(() => results.push(name)),
        })
        void observer.mutate()
        return observer
      }

      mutate('first')
      const second = mutate('second')
      mutate('third')
      await vi.advanceTimersByTimeAsync(0)
      expect(second.getCurrentResult().isPaused).toBe(true)
      second.setOptions({ ...second.options, scope: { id: 'other' } })
      await vi.advanceTimersByTimeAsync(30)

      expect(results).toStrictEqual(['first', 'second', 'third'])
    })

    it('should not run a restored mutation in the same scope that is not paused', async () => {
      const mutationFn = vi.fn<(name: string) => Promise<string>>((name) =>
        sleep(10).then(() => name),
      )
      const options = { scope: { id: 'scope' }, mutationFn }

      executeMutation(queryClient, options, 'first')
      const { state } = queryClient.getMutationCache().getAll()[0]!
      Mutation.build(queryClient, options, {
        ...(state as MutationState<string, Error, string>),
        variables: 'restored',
      })
      await vi.advanceTimersByTimeAsync(20)

      expect(mutationFn.mock.calls.map(([name]) => name)).toStrictEqual([
        'first',
      ])
    })

    it('should start the next mutation in the same scope while the window is not focused', async () => {
      const key1 = createKey()
      const key2 = createKey()

      const results: Array<string> = []

      focusManager.setFocused(false)

      try {
        executeMutation(
          queryClient,
          {
            mutationKey: key1,
            scope: {
              id: 'scope',
            },
            networkMode: 'always',
            mutationFn: async () => {
              results.push('start-A')
              await sleep(10)
              results.push('finish-A')
              return 'a'
            },
          },
          'vars1',
        )

        executeMutation(
          queryClient,
          {
            mutationKey: key2,
            scope: {
              id: 'scope',
            },
            networkMode: 'always',
            mutationFn: async () => {
              results.push('start-B')
              await sleep(10)
              results.push('finish-B')
              return 'b'
            },
          },
          'vars2',
        )

        await vi.advanceTimersByTimeAsync(20)
        expect(results).toStrictEqual([
          'start-A',
          'finish-A',
          'start-B',
          'finish-B',
        ])
        expect(
          queryClient.getMutationCache().find({ mutationKey: key2 })?.state,
        ).toMatchObject({
          status: 'success',
          isPaused: false,
        })
      } finally {
        focusManager.setFocused(undefined)
      }
    })

    it('should not start the next mutation in the same scope while offline', async () => {
      const key1 = createKey()
      const key2 = createKey()

      const results: Array<string> = []

      try {
        executeMutation(
          queryClient,
          {
            mutationKey: key1,
            scope: {
              id: 'scope',
            },
            mutationFn: async () => {
              results.push('start-A')
              await sleep(10)
              results.push('finish-A')
              return 'a'
            },
          },
          'vars1',
        )

        executeMutation(
          queryClient,
          {
            mutationKey: key2,
            scope: {
              id: 'scope',
            },
            mutationFn: async () => {
              results.push('start-B')
              await sleep(10)
              results.push('finish-B')
              return 'b'
            },
          },
          'vars2',
        )

        await vi.advanceTimersByTimeAsync(0)
        expect(results).toStrictEqual(['start-A'])

        onlineManager.setOnline(false)

        await vi.advanceTimersByTimeAsync(10)
        expect(results).toStrictEqual(['start-A', 'finish-A'])
        expect(
          queryClient.getMutationCache().find({ mutationKey: key2 })?.state,
        ).toMatchObject({
          status: 'pending',
          isPaused: true,
        })

        onlineManager.setOnline(true)

        await vi.advanceTimersByTimeAsync(10)
        expect(results).toStrictEqual([
          'start-A',
          'finish-A',
          'start-B',
          'finish-B',
        ])
      } finally {
        onlineManager.setOnline(true)
      }
    })

    it('should not start the next mutation in the same scope when paused mutations are resumed while the previous one is running', async () => {
      const key1 = createKey()
      const key2 = createKey()

      const results: Array<string> = []

      executeMutation(
        queryClient,
        {
          mutationKey: key1,
          scope: {
            id: 'scope',
          },
          mutationFn: async () => {
            results.push('start-A')
            await sleep(10)
            results.push('finish-A')
            return 'a'
          },
        },
        'vars1',
      )

      executeMutation(
        queryClient,
        {
          mutationKey: key2,
          scope: {
            id: 'scope',
          },
          mutationFn: async () => {
            results.push('start-B')
            await sleep(10)
            results.push('finish-B')
            return 'b'
          },
        },
        'vars2',
      )

      await vi.advanceTimersByTimeAsync(0)
      expect(results).toStrictEqual(['start-A'])
      expect(
        queryClient.getMutationCache().find({ mutationKey: key2 })?.state
          .isPaused,
      ).toBe(true)

      void queryClient.resumePausedMutations()

      await vi.advanceTimersByTimeAsync(0)
      expect(results).toStrictEqual(['start-A'])

      await vi.advanceTimersByTimeAsync(20)
      expect(results).toStrictEqual([
        'start-A',
        'finish-A',
        'start-B',
        'finish-B',
      ])
    })

    it('should keep a queued mutation paused when its onMutate resolves before its turn', async () => {
      const isPaused: Array<boolean> = []
      const unsubscribe = queryClient.getMutationCache().subscribe((event) => {
        if (
          event.type === 'updated' &&
          event.mutation.state.variables === 'vars2'
        ) {
          isPaused.push(event.mutation.state.isPaused)
        }
      })

      executeMutation(
        queryClient,
        {
          scope: {
            id: 'scope',
          },
          mutationFn: () => sleep(20).then(() => 'a'),
        },
        'vars1',
      )
      executeMutation(
        queryClient,
        {
          scope: {
            id: 'scope',
          },
          onMutate: () => sleep(10),
          mutationFn: () => sleep(10).then(() => 'b'),
        },
        'vars2',
      )
      expect(isPaused).toStrictEqual([true])

      // onMutate resolves while the first mutation is still running
      await vi.advanceTimersByTimeAsync(15)
      expect(isPaused).not.toContain(false)

      unsubscribe()
    })

    it.each(['succeeds', 'fails'])(
      'should run the code that awaits a mutation before the next one in the same scope when it %s',
      async (outcome) => {
        const scope = { id: 'scope' }
        let id = 'none'
        const updatedIds: Array<string> = []
        const create = new MutationObserver(queryClient, {
          scope,
          mutationFn: async () => {
            await sleep(10)
            if (outcome === 'fails') {
              throw new Error('failed')
            }
            return 'created'
          },
        })
        const update = new MutationObserver(queryClient, {
          scope,
          mutationFn: () => {
            updatedIds.push(id)
            return Promise.resolve()
          },
        })

        const save = async () => {
          try {
            id = await create.mutate()
          } catch {
            id = 'fallback'
          }
        }
        void save()
        void update.mutate()
        await vi.advanceTimersByTimeAsync(10)

        expect(updatedIds).toStrictEqual([
          outcome === 'fails' ? 'fallback' : 'created',
        ])
      },
    )

    it('should run a mutation that waited in the async context of its caller', async () => {
      const user = new AsyncLocalStorage<string>()
      const save = () =>
        new MutationObserver(queryClient, {
          scope: { id: 'scope' },
          mutationFn: () => sleep(10).then(() => user.getStore()),
        }).mutate()

      const users = Promise.all([user.run('Ann', save), user.run('Bob', save)])
      await vi.advanceTimersByTimeAsync(20)

      await expect(users).resolves.toStrictEqual(['Ann', 'Bob'])
    })

    it('should not run a waiting mutation when the cache is cleared after paused mutations are resumed', async () => {
      const started: Array<string> = []
      const save = (variables: string) =>
        executeMutation(
          queryClient,
          {
            scope: { id: 'scope' },
            mutationFn: (value: string) => {
              started.push(value)
              return sleep(10)
            },
          },
          variables,
        )
      void save('first')
      void save('second')
      await vi.advanceTimersByTimeAsync(0)

      void queryClient.resumePausedMutations()
      queryClient.clear()
      await vi.advanceTimersByTimeAsync(20)

      expect(started).toStrictEqual(['first'])
    })
  })

  it('should unpause a mutation that goes back online while its onMutate runs', async () => {
    const key = createKey()
    const onlineMock = mockOnlineManagerIsOnline(false)
    const mutationFn = vi.fn<() => Promise<string>>(() =>
      sleep(20).then(() => 'data'),
    )

    executeMutation(
      queryClient,
      {
        mutationKey: key,
        onMutate: () => sleep(10),
        mutationFn,
      },
      'vars',
    )
    const mutation = queryClient.getMutationCache().find({ mutationKey: key })!
    expect(mutation.state).toMatchObject({
      status: 'pending',
      isPaused: true,
    })

    onlineMock.mockReturnValue(true)
    await vi.advanceTimersByTimeAsync(20)
    expect(mutationFn).toHaveBeenCalledTimes(1)
    expect(mutation.state).toMatchObject({
      status: 'pending',
      isPaused: false,
    })

    await vi.advanceTimersByTimeAsync(10)
    expect(mutation.state.status).toBe('success')
    onlineMock.mockRestore()
  })

  it('should run mutations without scope in parallel', async () => {
    const key1 = createKey()
    const key2 = createKey()

    const results: Array<string> = []

    executeMutation(
      queryClient,
      {
        mutationKey: key1,
        mutationFn: async () => {
          results.push('start-A')
          await sleep(10)
          results.push('finish-A')
          return 'a'
        },
      },
      'vars1',
    )

    executeMutation(
      queryClient,
      {
        mutationKey: key2,
        mutationFn: async () => {
          results.push('start-B')
          await sleep(10)
          results.push('finish-B')
          return 'b'
        },
      },
      'vars2',
    )
    await vi.advanceTimersByTimeAsync(10)
    expect(results).toStrictEqual([
      'start-A',
      'start-B',
      'finish-A',
      'finish-B',
    ])
  })

  it('should run each scope in parallel, serial within scope', async () => {
    const results: Array<string> = []

    executeMutation(
      queryClient,
      {
        scope: {
          id: '1',
        },
        mutationFn: async () => {
          results.push('start-A1')
          await sleep(10)
          results.push('finish-A1')
          return 'a'
        },
      },
      'vars1',
    )

    executeMutation(
      queryClient,
      {
        scope: {
          id: '1',
        },
        mutationFn: async () => {
          results.push('start-B1')
          await sleep(10)
          results.push('finish-B1')
          return 'b'
        },
      },
      'vars2',
    )

    executeMutation(
      queryClient,
      {
        scope: {
          id: '2',
        },
        mutationFn: async () => {
          results.push('start-A2')
          await sleep(10)
          results.push('finish-A2')
          return 'a'
        },
      },
      'vars1',
    )

    executeMutation(
      queryClient,
      {
        scope: {
          id: '2',
        },
        mutationFn: async () => {
          results.push('start-B2')
          await sleep(10)
          results.push('finish-B2')
          return 'b'
        },
      },
      'vars2',
    )
    await vi.advanceTimersByTimeAsync(20)
    expect(results).toStrictEqual([
      'start-A1',
      'start-A2',
      'finish-A1',
      'start-B1',
      'finish-A2',
      'start-B2',
      'finish-B1',
      'finish-B2',
    ])
  })

  describe('callback return types', () => {
    it('should handle all sync callback patterns', async () => {
      const key = createKey()
      const results: Array<string> = []

      executeMutation(
        queryClient,
        {
          mutationKey: key,
          mutationFn: () => Promise.resolve('success'),
          onMutate: () => {
            results.push('onMutate-sync')
            return { backup: 'data' } // onMutate can return a result
          },
          onSuccess: () => {
            results.push('onSuccess-implicit-void')
            // Implicit void return
          },
          onError: () => {
            results.push('onError-explicit-void')
            return // Explicit void return
          },
          onSettled: () => {
            results.push('onSettled-return-value')
            return 'ignored-value' // Non-void return (should be ignored)
          },
        },
        'vars',
      )
      await vi.advanceTimersByTimeAsync(0)
      expect(results).toStrictEqual([
        'onMutate-sync',
        'onSuccess-implicit-void',
        'onSettled-return-value',
      ])
    })

    it('should handle all async callback patterns', async () => {
      const key = createKey()
      const results: Array<string> = []

      executeMutation(
        queryClient,
        {
          mutationKey: key,
          mutationFn: () => Promise.resolve('success'),
          onMutate: async () => {
            results.push('onMutate-async')
            await sleep(10)
            return { backup: 'async-data' }
          },
          onSuccess: async () => {
            results.push('onSuccess-async-start')
            await sleep(20)
            results.push('onSuccess-async-end')
            // Implicit void return from async
          },
          onSettled: () => {
            results.push('onSettled-promise')
            return Promise.resolve('also-ignored') // Promise<string> (should be ignored)
          },
        },
        'vars',
      )
      await vi.advanceTimersByTimeAsync(30)
      expect(results).toStrictEqual([
        'onMutate-async',
        'onSuccess-async-start',
        'onSuccess-async-end',
        'onSettled-promise',
      ])
    })

    it('should handle Promise.all() and Promise.allSettled() patterns', async () => {
      const key = createKey()
      const results: Array<string> = []

      executeMutation(
        queryClient,
        {
          mutationKey: key,
          mutationFn: () => Promise.resolve('success'),
          onSuccess: () => {
            results.push('onSuccess-start')
            return Promise.all([
              sleep(20).then(() => results.push('invalidate-queries')),
              sleep(10).then(() => results.push('track-analytics')),
            ])
          },
          onSettled: () => {
            results.push('onSettled-start')
            return Promise.allSettled([
              sleep(10).then(() => results.push('cleanup-1')),
              Promise.reject('error').catch(() =>
                results.push('cleanup-2-failed'),
              ),
            ])
          },
        },
        'vars',
      )
      await vi.advanceTimersByTimeAsync(30)
      expect(results).toStrictEqual([
        'onSuccess-start',
        'track-analytics',
        'invalidate-queries',
        'onSettled-start',
        'cleanup-2-failed',
        'cleanup-1',
      ])
    })

    it('should handle mixed sync/async patterns and return value isolation', async () => {
      const key = createKey()
      const results: Array<string> = []

      const mutationPromise = executeMutation(
        queryClient,
        {
          mutationKey: key,
          mutationFn: () => Promise.resolve('actual-result'),
          onMutate: () => {
            results.push('sync-onMutate')
            return { rollback: 'data' }
          },
          onSuccess: async () => {
            results.push('async-onSuccess')
            await sleep(10)
            return 'success-return-ignored'
          },
          onError: () => {
            results.push('sync-onError')
            return Promise.resolve('error-return-ignored')
          },
          onSettled: (_data, _error, _variables, onMutateResult) => {
            results.push(`settled-onMutateResult-${onMutateResult?.rollback}`)
            return Promise.all([
              Promise.resolve('cleanup-1'),
              Promise.resolve('cleanup-2'),
            ])
          },
        },
        'vars',
      )
      await vi.advanceTimersByTimeAsync(10)

      const mutationResult = await mutationPromise

      // Verify mutation returns its own result, not callback returns
      expect(mutationResult).toBe('actual-result')
      console.log(results)
      expect(results).toStrictEqual([
        'sync-onMutate',
        'async-onSuccess',
        'settled-onMutateResult-data',
      ])
    })

    it('should handle error cases with all callback patterns', async () => {
      const key = createKey()
      const results: Array<string> = []

      const newMutationError = new Error('mutation-error')
      let mutationError: Error | undefined
      executeMutation(
        queryClient,
        {
          mutationKey: key,
          mutationFn: () => Promise.reject(newMutationError),
          onMutate: () => {
            results.push('onMutate')
            return { backup: 'error-data' }
          },
          onSuccess: () => {
            results.push('onSuccess-should-not-run')
          },
          onError: async () => {
            results.push('onError-async')
            await sleep(10)
            // Test Promise.all() in error callback
            return Promise.all([
              sleep(10).then(() => results.push('error-cleanup-1')),
              sleep(20).then(() => results.push('error-cleanup-2')),
            ])
          },
          onSettled: (_data, _error, _variables, onMutateResult) => {
            results.push(`settled-error-${onMutateResult?.backup}`)
            return Promise.allSettled([
              Promise.resolve('settled-cleanup'),
              Promise.reject('settled-error'),
            ])
          },
        },
        'vars',
      ).catch((error) => {
        mutationError = error
      })
      await vi.advanceTimersByTimeAsync(30)
      expect(results).toStrictEqual([
        'onMutate',
        'onError-async',
        'error-cleanup-1',
        'error-cleanup-2',
        'settled-error-error-data',
      ])

      expect(mutationError).toStrictEqual(newMutationError)
    })
  })

  describe('erroneous mutation callback', () => {
    it('should trigger onError callback on error by global onSuccess', async () => {
      const newMutationError = new Error('mutation-error')

      queryClient = new QueryClient({
        mutationCache: new MutationCache({
          onSuccess: () => {
            throw newMutationError
          },
        }),
      })
      queryClient.mount()

      const key = createKey()
      const results: Array<string> = []

      let mutationError: Error | undefined
      executeMutation(
        queryClient,
        {
          mutationKey: key,
          mutationFn: () => Promise.resolve('success'),
          onMutate: async () => {
            results.push('onMutate-async')
            await sleep(10)
            return { backup: 'async-data' }
          },
          onSuccess: async () => {
            results.push('onSuccess-async-start')
            await sleep(10)
            throw newMutationError
          },
          onError: async () => {
            results.push('onError-async-start')
            await sleep(10)
            results.push('onError-async-end')
          },
          onSettled: () => {
            results.push('onSettled-promise')
            return Promise.resolve('also-ignored') // Promise<string> (should be ignored)
          },
        },
        'vars',
      ).catch((error) => {
        mutationError = error
      })
      await vi.advanceTimersByTimeAsync(30)
      expect(results).toStrictEqual([
        'onMutate-async',
        'onError-async-start',
        'onError-async-end',
        'onSettled-promise',
      ])

      expect(mutationError).toStrictEqual(newMutationError)
    })

    it('should trigger onError callback on error by mutations onSuccess', async () => {
      const key = createKey()
      const results: Array<string> = []

      const newMutationError = new Error('mutation-error')

      let mutationError: Error | undefined
      executeMutation(
        queryClient,
        {
          mutationKey: key,
          mutationFn: () => Promise.resolve('success'),
          onMutate: async () => {
            results.push('onMutate-async')
            await sleep(10)
            return { backup: 'async-data' }
          },
          onSuccess: async () => {
            results.push('onSuccess-async-start')
            await sleep(10)
            throw newMutationError
          },
          onError: async () => {
            results.push('onError-async-start')
            await sleep(10)
            results.push('onError-async-end')
          },
          onSettled: () => {
            results.push('onSettled-promise')
            return Promise.resolve('also-ignored') // Promise<string> (should be ignored)
          },
        },
        'vars',
      ).catch((error) => {
        mutationError = error
      })
      await vi.advanceTimersByTimeAsync(30)
      expect(results).toStrictEqual([
        'onMutate-async',
        'onSuccess-async-start',
        'onError-async-start',
        'onError-async-end',
        'onSettled-promise',
      ])

      expect(mutationError).toStrictEqual(newMutationError)
    })

    it('should trigger onError callback on error by global onSettled, calling global onSettled callback twice', async ({
      onTestFinished,
    }) => {
      const newMutationError = new Error('mutation-error')

      queryClient = new QueryClient({
        mutationCache: new MutationCache({
          onSettled: async () => {
            results.push('global-onSettled')
            await sleep(10)
            throw newMutationError
          },
        }),
      })
      queryClient.mount()

      const unhandledRejectionFn = vi.fn<NodeJS.UnhandledRejectionListener>()
      process.on('unhandledRejection', unhandledRejectionFn)
      onTestFinished(() => {
        process.off('unhandledRejection', unhandledRejectionFn)
      })

      const key = createKey()
      const results: Array<string> = []

      let mutationError: Error | undefined
      executeMutation(
        queryClient,
        {
          mutationKey: key,
          mutationFn: () => Promise.resolve('success'),
          onMutate: async () => {
            results.push('onMutate-async')
            await sleep(10)
            return { backup: 'async-data' }
          },
          onSuccess: async () => {
            results.push('onSuccess-async-start')
            await sleep(10)
            results.push('onSuccess-async-end')
          },
          onError: async () => {
            results.push('onError-async-start')
            await sleep(10)
            results.push('onError-async-end')
          },
          onSettled: () => {
            results.push('local-onSettled')
          },
        },
        'vars',
      ).catch((error) => {
        mutationError = error
      })
      await vi.advanceTimersByTimeAsync(50)
      expect(results).toStrictEqual([
        'onMutate-async',
        'onSuccess-async-start',
        'onSuccess-async-end',
        'global-onSettled',
        'onError-async-start',
        'onError-async-end',
        'global-onSettled',
        'local-onSettled',
      ])

      expect(unhandledRejectionFn).toHaveBeenCalledTimes(1)
      expect(unhandledRejectionFn).toHaveBeenNthCalledWith(
        1,
        newMutationError,
        expect.any(Promise),
      )

      expect(mutationError).toStrictEqual(newMutationError)
    })

    it('should trigger onError callback on error by mutations onSettled, calling both onSettled callbacks twice', async ({
      onTestFinished,
    }) => {
      const unhandledRejectionFn = vi.fn<NodeJS.UnhandledRejectionListener>()
      process.on('unhandledRejection', unhandledRejectionFn)
      onTestFinished(() => {
        process.off('unhandledRejection', unhandledRejectionFn)
      })

      const key = createKey()
      const results: Array<string> = []

      const newMutationError = new Error('mutation-error')

      let mutationError: Error | undefined
      executeMutation(
        queryClient,
        {
          mutationKey: key,
          mutationFn: () => Promise.resolve('success'),
          onMutate: async () => {
            results.push('onMutate-async')
            await sleep(10)
            return { backup: 'async-data' }
          },
          onSuccess: async () => {
            results.push('onSuccess-async-start')
            await sleep(10)
            results.push('onSuccess-async-end')
          },
          onError: async () => {
            results.push('onError-async-start')
            await sleep(10)
            results.push('onError-async-end')
          },
          onSettled: async () => {
            results.push('onSettled-async-promise')
            await sleep(10)
            throw newMutationError
          },
        },
        'vars',
      ).catch((error) => {
        mutationError = error
      })
      await vi.advanceTimersByTimeAsync(50)
      expect(results).toStrictEqual([
        'onMutate-async',
        'onSuccess-async-start',
        'onSuccess-async-end',
        'onSettled-async-promise',
        'onError-async-start',
        'onError-async-end',
        'onSettled-async-promise',
      ])

      expect(unhandledRejectionFn).toHaveBeenCalledTimes(1)
      expect(unhandledRejectionFn).toHaveBeenNthCalledWith(
        1,
        newMutationError,
        expect.any(Promise),
      )

      expect(mutationError).toStrictEqual(newMutationError)
    })

    it('should transfer errors by onError and consecutive onSettled callbacks to different execution context where they are reported', async ({
      onTestFinished,
    }) => {
      const unhandledRejectionFn = vi.fn<NodeJS.UnhandledRejectionListener>()
      process.on('unhandledRejection', unhandledRejectionFn)
      onTestFinished(() => {
        process.off('unhandledRejection', unhandledRejectionFn)
      })

      const globalErrorError = new Error('global-error-error')
      const globalSettledError = new Error('global-settled-error')

      queryClient = new QueryClient({
        mutationCache: new MutationCache({
          onError: () => {
            throw globalErrorError
          },
          onSettled: () => {
            throw globalSettledError
          },
        }),
      })
      queryClient.mount()

      const key = createKey()
      const results: Array<string> = []

      const newMutationError = new Error('mutation-error')
      const newErrorError = new Error('error-error')
      const newSettledError = new Error('settled-error')

      let mutationError: Error | undefined
      executeMutation(
        queryClient,
        {
          mutationKey: key,
          mutationFn: () => Promise.resolve('success'),
          onMutate: async () => {
            results.push('onMutate-async')
            await sleep(10)
            throw newMutationError
          },
          onSuccess: () => {
            results.push('onSuccess-async-start')
          },
          onError: async () => {
            results.push('onError-async-start')
            await sleep(10)
            throw newErrorError
          },
          onSettled: async () => {
            results.push('onSettled-promise')
            await sleep(10)
            throw newSettledError
          },
        },
        'vars',
      ).catch((error) => {
        mutationError = error
      })
      await vi.advanceTimersByTimeAsync(30)
      expect(results).toStrictEqual([
        'onMutate-async',
        'onError-async-start',
        'onSettled-promise',
      ])

      expect(mutationError).toStrictEqual(newMutationError)

      expect(unhandledRejectionFn).toHaveBeenCalledTimes(4)
      expect(unhandledRejectionFn).toHaveBeenNthCalledWith(
        1,
        globalErrorError,
        expect.any(Promise),
      )
      expect(unhandledRejectionFn).toHaveBeenNthCalledWith(
        2,
        newErrorError,
        expect.any(Promise),
      )
      expect(unhandledRejectionFn).toHaveBeenNthCalledWith(
        3,
        globalSettledError,
        expect.any(Promise),
      )
      expect(unhandledRejectionFn).toHaveBeenNthCalledWith(
        4,
        newSettledError,
        expect.any(Promise),
      )
    })
  })

  it('should not remove mutation when one observer is removed but another still exists', async () => {
    const observer1 = new MutationObserver(queryClient, {
      gcTime: 10,
      mutationFn: () => sleep(10).then(() => 'data'),
    })
    const unsubscribe1 = observer1.subscribe(() => undefined)

    observer1.mutate()
    await vi.advanceTimersByTimeAsync(10)
    expect(queryClient.getMutationCache().getAll()).toHaveLength(1)

    const mutation = queryClient.getMutationCache().getAll()[0]!
    const observer2 = new MutationObserver(queryClient, {
      gcTime: 10,
      mutationFn: () => sleep(10).then(() => 'data'),
    })
    mutation.addObserver(observer2)

    unsubscribe1()
    await vi.advanceTimersByTimeAsync(10)
    expect(queryClient.getMutationCache().getAll()).toHaveLength(1)
  })

  it('should release the retryer once a mutation settles', async () => {
    const observer = new MutationObserver(queryClient, {
      mutationFn: (text: string) => sleep(10).then(() => text),
    })

    observer.mutate('data')
    await vi.advanceTimersByTimeAsync(10)

    const mutation = queryClient.getMutationCache().getAll()[0]!
    expect(mutation.state.status).toBe('success')

    // continue() is the only reader of the retryer outside execute(): while a
    // settled retryer is still referenced it hands back that retryer's promise,
    // which resolves with the raw result it closed over
    await expect(mutation.continue()).resolves.toBeUndefined()
  })

  it('should release the retryer of a mutation that settled with an error', async () => {
    const observer = new MutationObserver(queryClient, {
      mutationFn: () => sleep(10).then(() => Promise.reject(new Error('oops'))),
    })

    observer.mutate(undefined).catch(() => undefined)
    await vi.advanceTimersByTimeAsync(10)

    const mutation = queryClient.getMutationCache().getAll()[0]!
    expect(mutation.state.status).toBe('error')

    // a retained retryer would hand back its rejected promise here
    await expect(mutation.continue()).resolves.toBeUndefined()
  })

  it('should not re-execute a settled mutation when it is continued', async () => {
    const mutationFn = vi.fn<() => Promise<string>>(() =>
      sleep(10).then(() => 'data'),
    )
    const observer = new MutationObserver(queryClient, { mutationFn })

    observer.mutate()
    await vi.advanceTimersByTimeAsync(10)

    const mutation = queryClient.getMutationCache().getAll()[0]!
    expect(mutation.state.status).toBe('success')
    expect(mutationFn).toHaveBeenCalledTimes(1)

    await mutation.continue()
    await vi.advanceTimersByTimeAsync(10)
    expect(mutationFn).toHaveBeenCalledTimes(1)
    expect(mutation.state.status).toBe('success')
  })

  it('should still continue a restored paused mutation that has no retryer', async () => {
    const mutationFn = vi.fn<() => Promise<string>>(() =>
      sleep(10).then(() => 'data'),
    )
    // a mutation restored from a dehydrated pending state has no retryer yet
    const mutation = Mutation.build(
      queryClient,
      { mutationFn },
      {
        context: undefined,
        data: undefined,
        error: null,
        failureCount: 0,
        failureReason: null,
        isPaused: true,
        status: 'pending',
        variables: undefined,
        submittedAt: Date.now(),
      },
    )

    const continued = mutation.continue()
    await vi.advanceTimersByTimeAsync(10)
    await continued
    expect(mutationFn).toHaveBeenCalledTimes(1)
    expect(mutation.state.status).toBe('success')
  })

  it('should continue a mutation that a cache callback started again', async () => {
    let attempts = 0
    const onSecondRun = vi.fn<(data: unknown) => void>()
    queryClient = new QueryClient({
      mutationCache: new MutationCache({
        onError: (_error, variables, _context, mutation) => {
          void mutation.execute(variables).then(onSecondRun)
        },
      }),
    })
    queryClient.mount()
    const observer = new MutationObserver(queryClient, {
      mutationFn: () =>
        sleep(10).then(() =>
          ++attempts < 3 ? Promise.reject(new Error('failed')) : 'data',
        ),
      retry: () => attempts > 1,
      retryDelay: 10,
    })

    observer.mutate().catch(noop)
    // The first run has failed, and the second one waits for its retry
    await vi.advanceTimersByTimeAsync(20)
    onlineManager.setOnline(false)
    await vi.advanceTimersByTimeAsync(10)
    onlineManager.setOnline(true)
    await vi.advanceTimersByTimeAsync(10)

    expect(onSecondRun).toHaveBeenCalledWith('data')
  })

  it('should keep nothing of the first run when a cache callback started it again', async () => {
    const run = async (
      repeat: (
        mutation: Mutation<unknown, unknown, unknown>,
        variables: unknown,
      ) => unknown,
    ) => {
      const client = new QueryClient({
        mutationCache: new MutationCache({
          onError: (_error, variables, _context, mutation) =>
            repeat(mutation, variables),
        }),
      })
      const observer = new MutationObserver(client, {
        mutationFn: vi
          .fn<() => Promise<string>>()
          .mockRejectedValueOnce(new Error('expired'))
          .mockResolvedValue('saved'),
      })
      const unsubscribe = observer.subscribe(noop)
      observer.mutate().catch(noop)
      await vi.advanceTimersByTimeAsync(0)
      unsubscribe()
      return observer.getCurrentResult()
    }

    // The second run succeeds after the first one has failed
    await expect(
      run((mutation, variables) => {
        void mutation.execute(variables)
      }),
    ).resolves.toMatchObject({ status: 'success', data: 'saved', error: null })
    // The first run fails after the second one has succeeded
    await expect(
      run((mutation, variables) => mutation.execute(variables)),
    ).resolves.toMatchObject({
      status: 'error',
      data: undefined,
      error: new Error('expired'),
    })
  })

  it('should call the callbacks of mutate once for every run when a cache callback starts it again', async () => {
    queryClient = new QueryClient({
      mutationCache: new MutationCache({
        onError: (error, variables, _context, mutation) => {
          if (error.message === 'expired') {
            void mutation.execute(variables)
          }
        },
      }),
    })
    const errors = [new Error('expired'), new Error('busy')]
    const observer = new MutationObserver(queryClient, {
      mutationFn: () =>
        sleep(10).then(() => {
          const error = errors.shift()
          return error ? Promise.reject(error) : 'saved'
        }),
      retry: (_failureCount, error) => error.message === 'busy',
      retryDelay: 10,
    })
    observer.subscribe(noop)
    const onError = vi.fn<(error: Error) => void>()
    const onSuccess = vi.fn<(data: string) => void>()
    const onSettled = vi.fn<() => void>()

    observer.mutate(undefined, { onError, onSuccess, onSettled }).catch(noop)
    // The first run has ended, and the second one waits for its retry
    await vi.advanceTimersByTimeAsync(20)
    expect(observer.getCurrentResult()).toMatchObject({
      status: 'error',
      failureReason: new Error('busy'),
    })
    expect(onError).toHaveBeenCalledTimes(1)
    expect(onSettled).toHaveBeenCalledTimes(1)

    await vi.advanceTimersByTimeAsync(20)
    expect(onError).toHaveBeenCalledTimes(1)
    expect(onSuccess).toHaveBeenCalledTimes(1)
    expect(onSettled).toHaveBeenCalledTimes(2)
  })

  it('should keep the time of the submission while its onMutate runs', async () => {
    const submittedAt = Date.now()
    const observer = new MutationObserver(queryClient, {
      mutationFn: () => sleep(10).then(() => 'data'),
      onMutate: () => sleep(10).then(() => 'context'),
    })

    observer.mutate()
    await vi.advanceTimersByTimeAsync(10)

    expect(observer.getCurrentResult()).toMatchObject({
      context: 'context',
      status: 'pending',
      submittedAt,
    })
  })

  it('should run the code after setOnline before a resumed mutation', async () => {
    let token = 'expired'
    const usedTokens: Array<string> = []
    onlineManager.setOnline(false)
    void new MutationObserver(queryClient, {
      mutationFn: () => {
        usedTokens.push(token)
        return Promise.resolve()
      },
    }).mutate()
    await vi.advanceTimersByTimeAsync(0)

    onlineManager.setOnline(true)
    token = 'new'
    await vi.advanceTimersByTimeAsync(0)

    expect(usedTokens).toStrictEqual(['new'])
  })

  it('should not leave an unhandled rejection when a continued mutation fails', async () => {
    const onUnhandled = vi.fn<() => void>()
    process.on('unhandledRejection', onUnhandled)
    const onlineMock = mockOnlineManagerIsOnline(false)
    executeMutation(
      queryClient,
      { mutationFn: () => Promise.reject(new Error('failed')) },
      undefined,
    ).catch(noop)
    const mutation = queryClient.getMutationCache().getAll()[0]!
    await vi.advanceTimersByTimeAsync(0)

    onlineMock.mockReturnValue(true)
    void mutation.continue()
    vi.useRealTimers()
    await sleep(0)
    process.off('unhandledRejection', onUnhandled)
    onlineMock.mockRestore()

    expect(mutation.state.status).toBe('error')
    expect(onUnhandled).not.toHaveBeenCalled()
  })

  it('should let every call of resumePausedMutations wait for the resumed mutations', async () => {
    const finished: Array<string> = []
    onlineManager.setOnline(false)
    void new MutationObserver(queryClient, {
      mutationFn: () => sleep(10).then(() => finished.push('mutation')),
    }).mutate()
    await vi.advanceTimersByTimeAsync(0)

    // This already resumes the mutation
    onlineManager.setOnline(true)
    void queryClient
      .resumePausedMutations()
      .then(() => finished.push('resumePausedMutations'))
    await vi.advanceTimersByTimeAsync(10)

    expect(finished).toStrictEqual(['mutation', 'resumePausedMutations'])
  })

  it('should notify about the pause of a mutation that starts offline', async () => {
    const actions: Array<string> = []
    const unsubscribe = queryClient.getMutationCache().subscribe((event) => {
      if (event.type === 'updated') {
        actions.push(event.action.type)
      }
    })
    onlineManager.setOnline(false)

    void new MutationObserver(queryClient, {
      mutationFn: () => sleep(5),
    }).mutate()
    await vi.advanceTimersByTimeAsync(0)
    onlineManager.setOnline(true)
    await vi.advanceTimersByTimeAsync(5)

    expect(actions).toStrictEqual(['pending', 'pause', 'continue', 'success'])
    unsubscribe()
  })

  it('should not compare the keys of mutation defaults when a mutation has no key', async () => {
    const equalityFn = vi.fn<(a: any, b: any) => boolean>(
      (a, b) => a.length === b.length,
    )
    const client = new QueryClient({
      mutationCache: new MutationCache({ mutationKey: { equalityFn } }),
    })
    client.setMutationDefaults(createKey(), { retry: 1 })

    await expect(
      new MutationObserver(client, {
        mutationFn: () => Promise.resolve('data'),
      }).mutate(),
    ).resolves.toBe('data')
    expect(equalityFn).not.toHaveBeenCalled()
  })

  it('should start the next mutation of the scope when retry throws', async () => {
    const scope = { id: 'scope' }
    const first = new MutationObserver(queryClient, {
      scope,
      mutationFn: () => Promise.reject(new TypeError('Failed to fetch')),
      retry: (_, error: any) => error.response.status !== 404,
    })
    const second = new MutationObserver(queryClient, {
      scope,
      mutationFn: () => Promise.resolve('data'),
    })

    first.mutate().catch(noop)
    void second.mutate()
    await vi.advanceTimersByTimeAsync(0)

    expect(first.getCurrentResult().status).toBe('error')
    expect(second.getCurrentResult().status).toBe('success')
  })
})
