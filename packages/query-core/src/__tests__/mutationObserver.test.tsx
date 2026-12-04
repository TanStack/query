import { createKey, sleep } from '@tanstack/query-test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MutationObserver, QueryClient } from '..'
import type { MutationFunctionContext, MutationObserverResult } from '..'

describe('mutationObserver', () => {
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

  it('should not remove the current mutation observer on onUnsubscribe if there is still a subscription', async () => {
    const mutation = new MutationObserver(queryClient, {
      mutationFn: (text: string) => sleep(20).then(() => text),
    })

    const subscription1Handler =
      vi.fn<
        (result: MutationObserverResult<string, Error, string, unknown>) => void
      >()
    const subscription2Handler =
      vi.fn<
        (result: MutationObserverResult<string, Error, string, unknown>) => void
      >()

    const unsubscribe1 = mutation.subscribe(subscription1Handler)
    const unsubscribe2 = mutation.subscribe(subscription2Handler)

    mutation.mutate('input')

    unsubscribe1()
    expect(subscription1Handler).toHaveBeenCalledTimes(1)
    expect(subscription2Handler).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(20)
    expect(subscription1Handler).toHaveBeenCalledTimes(1)
    expect(subscription2Handler).toHaveBeenCalledTimes(2)

    unsubscribe2()
  })

  it('should remove observer on unsubscribe to trigger GC', async () => {
    const mutation = new MutationObserver(queryClient, {
      mutationFn: (text: string) => sleep(5).then(() => text),
      gcTime: 10,
    })

    const subscriptionHandler =
      vi.fn<
        (result: MutationObserverResult<string, Error, string, unknown>) => void
      >()

    const unsubscribe = mutation.subscribe(subscriptionHandler)

    mutation.mutate('input')
    await vi.advanceTimersByTimeAsync(5)
    expect(queryClient.getMutationCache().findAll()).toHaveLength(1)

    unsubscribe()
    await vi.advanceTimersByTimeAsync(10)
    expect(queryClient.getMutationCache().findAll()).toHaveLength(0)
  })

  it('should reattach the observer to the in-flight mutation when resubscribing', async () => {
    const mutation = new MutationObserver(queryClient, {
      mutationFn: (text: string) => sleep(20).then(() => text),
    })

    const unsubscribe = mutation.subscribe(vi.fn())

    mutation.mutate('input')

    unsubscribe()

    const subscriptionHandler =
      vi.fn<
        (result: MutationObserverResult<string, Error, string, unknown>) => void
      >()
    mutation.subscribe(subscriptionHandler)
    await vi.advanceTimersByTimeAsync(20)
    expect(mutation.getCurrentResult()).toMatchObject({
      status: 'success',
      data: 'input',
    })
    expect(subscriptionHandler).toHaveBeenCalledTimes(1)
  })

  it('should pick up a mutation that settled while unsubscribed when resubscribing', async () => {
    const mutation = new MutationObserver(queryClient, {
      mutationFn: (text: string) => sleep(20).then(() => text),
    })

    const unsubscribe = mutation.subscribe(vi.fn())

    mutation.mutate('input')

    unsubscribe()
    await vi.advanceTimersByTimeAsync(20)
    mutation.subscribe(vi.fn())
    expect(mutation.getCurrentResult()).toMatchObject({
      status: 'success',
      data: 'input',
    })
  })

  it('should remove observer on reset to trigger GC', async () => {
    const mutation = new MutationObserver(queryClient, {
      mutationFn: (text: string) => sleep(5).then(() => text),
      gcTime: 10,
    })

    const subscriptionHandler =
      vi.fn<
        (result: MutationObserverResult<string, Error, string, unknown>) => void
      >()

    const unsubscribe = mutation.subscribe(subscriptionHandler)

    mutation.mutate('input')
    await vi.advanceTimersByTimeAsync(5)
    expect(queryClient.getMutationCache().findAll()).toHaveLength(1)

    mutation.reset()
    await vi.advanceTimersByTimeAsync(10)
    expect(queryClient.getMutationCache().findAll()).toHaveLength(0)

    unsubscribe()
  })

  it('should reset the observer when changing mutation keys', async () => {
    const key = createKey()
    const mutation = new MutationObserver(queryClient, {
      mutationKey: [...key, '1'],
      mutationFn: (text: string) => sleep(5).then(() => text),
    })

    const subscriptionHandler =
      vi.fn<
        (result: MutationObserverResult<string, Error, string, unknown>) => void
      >()

    const unsubscribe = mutation.subscribe(subscriptionHandler)

    mutation.mutate('input')
    await vi.advanceTimersByTimeAsync(5)
    expect(mutation.getCurrentResult()).toMatchObject({
      status: 'success',
      data: 'input',
    })

    mutation.setOptions({
      mutationKey: [...key, '2'],
    })
    expect(mutation.getCurrentResult()).toMatchObject({
      status: 'idle',
    })

    unsubscribe()
  })

  it('should not affect already existing mutations when changing mutation keys', async () => {
    const key = createKey()
    const mutationObserver = new MutationObserver(queryClient, {
      mutationKey: [...key, '1'],
      mutationFn: (text: string) => sleep(5).then(() => text),
    })

    const subscriptionHandler =
      vi.fn<
        (result: MutationObserverResult<string, Error, string, unknown>) => void
      >()

    const unsubscribe = mutationObserver.subscribe(subscriptionHandler)

    mutationObserver.mutate('input')
    await vi.advanceTimersByTimeAsync(5)
    expect(
      queryClient.getMutationCache().find({ mutationKey: [...key, '1'] }),
    ).toMatchObject({
      options: { mutationKey: [...key, '1'] },
      state: {
        status: 'success',
        data: 'input',
      },
    })

    mutationObserver.setOptions({
      mutationKey: [...key, '2'],
    })
    expect(
      queryClient.getMutationCache().find({ mutationKey: [...key, '1'] }),
    ).toMatchObject({
      options: { mutationKey: [...key, '1'] },
      state: {
        status: 'success',
        data: 'input',
      },
    })

    unsubscribe()
  })

  it('should not affect successful mutations when changing mutation meta', async () => {
    const mutationObserver = new MutationObserver(queryClient, {
      meta: { a: 1 },
      mutationFn: (text: string) => sleep(5).then(() => text),
    })

    const subscriptionHandler =
      vi.fn<
        (result: MutationObserverResult<string, Error, string, unknown>) => void
      >()

    const unsubscribe = mutationObserver.subscribe(subscriptionHandler)

    mutationObserver.mutate('input')
    await vi.advanceTimersByTimeAsync(5)
    expect(queryClient.getMutationCache().find({})).toMatchObject({
      options: { meta: { a: 1 } },
      state: {
        status: 'success',
        data: 'input',
      },
    })

    mutationObserver.setOptions({
      meta: { a: 2 },
    })
    expect(queryClient.getMutationCache().find({})).toMatchObject({
      options: { meta: { a: 1 } },
      state: {
        status: 'success',
        data: 'input',
      },
    })

    unsubscribe()
  })

  it('should have different meta in mutation cache when updated between mutations', async () => {
    const mutationFn = (text: string) => sleep(5).then(() => text)
    const mutationObserver = new MutationObserver(queryClient, {
      meta: { a: 1 },
      mutationFn,
    })

    const subscriptionHandler =
      vi.fn<
        (result: MutationObserverResult<string, Error, string, unknown>) => void
      >()

    const unsubscribe = mutationObserver.subscribe(subscriptionHandler)

    mutationObserver.mutate('input')
    await vi.advanceTimersByTimeAsync(5)

    mutationObserver.setOptions({
      meta: { a: 2 },
      mutationFn,
    })

    mutationObserver.mutate('input')
    await vi.advanceTimersByTimeAsync(5)

    const mutations = queryClient.getMutationCache().findAll()
    expect(mutations[0]).toMatchObject({
      options: { meta: { a: 1 } },
      state: {
        status: 'success',
        data: 'input',
      },
    })
    expect(mutations[1]).toMatchObject({
      options: { meta: { a: 2 } },
      state: {
        status: 'success',
        data: 'input',
      },
    })

    unsubscribe()
  })

  it('should not affect rejected mutations when changing mutation meta', async () => {
    const mutationObserver = new MutationObserver(queryClient, {
      meta: { a: 1 },
      mutationFn: (_: string) =>
        sleep(5).then(() => Promise.reject(new Error('err'))),
    })

    const subscriptionHandler =
      vi.fn<
        (result: MutationObserverResult<never, Error, string, unknown>) => void
      >()

    const unsubscribe = mutationObserver.subscribe(subscriptionHandler)

    mutationObserver.mutate('input').catch(() => undefined)
    await vi.advanceTimersByTimeAsync(5)
    expect(queryClient.getMutationCache().find({})).toMatchObject({
      options: { meta: { a: 1 } },
      state: {
        status: 'error',
      },
    })

    mutationObserver.setOptions({
      meta: { a: 2 },
    })
    expect(queryClient.getMutationCache().find({})).toMatchObject({
      options: { meta: { a: 1 } },
      state: {
        status: 'error',
      },
    })

    unsubscribe()
  })

  it('should affect pending mutations when changing mutation meta', async () => {
    const mutationObserver = new MutationObserver(queryClient, {
      meta: { a: 1 },
      mutationFn: (text: string) => sleep(20).then(() => text),
    })

    const subscriptionHandler =
      vi.fn<
        (result: MutationObserverResult<string, Error, string, unknown>) => void
      >()

    const unsubscribe = mutationObserver.subscribe(subscriptionHandler)

    mutationObserver.mutate('input')
    await vi.advanceTimersByTimeAsync(5)
    expect(queryClient.getMutationCache().find({})).toMatchObject({
      options: { meta: { a: 1 } },
      state: {
        status: 'pending',
      },
    })

    mutationObserver.setOptions({
      meta: { a: 2 },
    })
    expect(queryClient.getMutationCache().find({})).toMatchObject({
      options: { meta: { a: 2 } },
      state: {
        status: 'pending',
      },
    })

    unsubscribe()
  })

  it('should call mutation callbacks in correct order with correct arguments for success case', async () => {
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

    const mutationObserver = new MutationObserver(queryClient, {
      mutationFn: (text: string) => Promise.resolve(text.toUpperCase()),
    })

    const subscriptionHandler =
      vi.fn<
        (result: MutationObserverResult<string, Error, string, unknown>) => void
      >()
    const unsubscribe = mutationObserver.subscribe(subscriptionHandler)

    mutationObserver.mutate('success', {
      onSuccess,
      onSettled,
    })
    await vi.advanceTimersByTimeAsync(0)
    expect(onSuccess).toHaveBeenCalledTimes(1)
    expect(onSuccess).toHaveBeenCalledWith('SUCCESS', 'success', undefined, {
      client: queryClient,
      meta: undefined,
      mutationKey: undefined,
    })
    expect(onSettled).toHaveBeenCalledTimes(1)
    expect(onSettled).toHaveBeenCalledWith(
      'SUCCESS',
      null,
      'success',
      undefined,
      {
        client: queryClient,
        meta: undefined,
        mutationKey: undefined,
      },
    )

    unsubscribe()
  })

  it('should call mutation callbacks in correct order with correct arguments for error case', async () => {
    const onError =
      vi.fn<
        (
          error: Error,
          variables: string,
          onMutateResult: unknown,
          context: MutationFunctionContext,
        ) => void
      >()
    const onSettled =
      vi.fn<
        (
          data: undefined,
          error: Error | null,
          variables: string,
          onMutateResult: unknown,
          context: MutationFunctionContext,
        ) => void
      >()

    const error = new Error('error')
    const mutationObserver = new MutationObserver(queryClient, {
      mutationFn: (_: string) => Promise.reject(error),
    })

    const subscriptionHandler =
      vi.fn<
        (result: MutationObserverResult<never, Error, string, unknown>) => void
      >()
    const unsubscribe = mutationObserver.subscribe(subscriptionHandler)

    mutationObserver
      .mutate('error', {
        onError,
        onSettled,
      })
      .catch(() => {})
    await vi.advanceTimersByTimeAsync(0)
    expect(onError).toHaveBeenCalledTimes(1)
    expect(onError).toHaveBeenCalledWith(error, 'error', undefined, {
      client: queryClient,
      meta: undefined,
      mutationKey: undefined,
    })
    expect(onSettled).toHaveBeenCalledTimes(1)
    expect(onSettled).toHaveBeenCalledWith(
      undefined,
      error,
      'error',
      undefined,
      {
        client: queryClient,
        meta: undefined,
        mutationKey: undefined,
      },
    )

    unsubscribe()
  })

  describe('erroneous mutation callback', () => {
    it('should transfer onSuccess and onSettled to different execution context where they are reported', async ({
      onTestFinished,
    }) => {
      const unhandledRejectionFn = vi.fn<NodeJS.UnhandledRejectionListener>()
      process.on('unhandledRejection', unhandledRejectionFn)
      onTestFinished(() => {
        process.off('unhandledRejection', unhandledRejectionFn)
      })

      const onSuccessError = new Error('onSuccess-error')
      const onSuccess = vi.fn<() => never>(() => {
        throw onSuccessError
      })
      const onSettledError = new Error('onSettled-error')
      const onSettled = vi.fn<() => never>(() => {
        throw onSettledError
      })

      const mutationObserver = new MutationObserver(queryClient, {
        mutationFn: (text: string) => Promise.resolve(text.toUpperCase()),
      })

      const subscriptionHandler =
        vi.fn<
          (
            result: MutationObserverResult<string, Error, string, unknown>,
          ) => void
        >()
      const unsubscribe = mutationObserver.subscribe(subscriptionHandler)

      mutationObserver.mutate('success', {
        onSuccess,
        onSettled,
      })
      await vi.advanceTimersByTimeAsync(0)
      expect(onSuccess).toHaveBeenCalledTimes(1)
      expect(onSettled).toHaveBeenCalledTimes(1)

      expect(unhandledRejectionFn).toHaveBeenCalledTimes(2)
      expect(unhandledRejectionFn).toHaveBeenNthCalledWith(
        1,
        onSuccessError,
        expect.any(Promise),
      )
      expect(unhandledRejectionFn).toHaveBeenNthCalledWith(
        2,
        onSettledError,
        expect.any(Promise),
      )

      expect(subscriptionHandler).toHaveBeenCalledTimes(2)

      unsubscribe()
    })

    it('should transfer onError and onSettled to different execution context where they are reported', async ({
      onTestFinished,
    }) => {
      const unhandledRejectionFn = vi.fn<NodeJS.UnhandledRejectionListener>()
      process.on('unhandledRejection', unhandledRejectionFn)
      onTestFinished(() => {
        process.off('unhandledRejection', unhandledRejectionFn)
      })

      const onErrorError = new Error('onError-error')
      const onError = vi.fn<() => never>(() => {
        throw onErrorError
      })
      const onSettledError = new Error('onSettled-error')
      const onSettled = vi.fn<() => never>(() => {
        throw onSettledError
      })

      const error = new Error('error')
      const mutationObserver = new MutationObserver(queryClient, {
        mutationFn: (_: string) => Promise.reject(error),
      })

      const subscriptionHandler =
        vi.fn<
          (
            result: MutationObserverResult<never, Error, string, unknown>,
          ) => void
        >()
      const unsubscribe = mutationObserver.subscribe(subscriptionHandler)

      mutationObserver
        .mutate('error', {
          onError,
          onSettled,
        })
        .catch(() => {})
      await vi.advanceTimersByTimeAsync(0)
      expect(onError).toHaveBeenCalledTimes(1)
      expect(onSettled).toHaveBeenCalledTimes(1)

      expect(unhandledRejectionFn).toHaveBeenCalledTimes(2)
      expect(unhandledRejectionFn).toHaveBeenNthCalledWith(
        1,
        onErrorError,
        expect.any(Promise),
      )
      expect(unhandledRejectionFn).toHaveBeenNthCalledWith(
        2,
        onSettledError,
        expect.any(Promise),
      )

      expect(subscriptionHandler).toHaveBeenCalledTimes(2)

      unsubscribe()
    })
  })

  it('should not notify cache when setOptions is called with same options', () => {
    const mutationObserver = new MutationObserver(queryClient, {
      mutationFn: (text: string) => Promise.resolve(text),
    })

    const notifySpy = vi.spyOn(queryClient.getMutationCache(), 'notify')

    const unsubscribe = mutationObserver.subscribe(() => undefined)

    notifySpy.mockClear()

    // Call setOptions with the same options
    mutationObserver.setOptions({
      mutationFn: mutationObserver.options.mutationFn,
    })
    expect(notifySpy).not.toHaveBeenCalledWith(
      expect.objectContaining({ type: 'observerOptionsUpdated' }),
    )

    unsubscribe()
  })

  it('should not invoke onSettled with the next mutation options when mutate is called inside onSuccess', async () => {
    // Regression test for https://github.com/TanStack/query/issues/11451
    // If mutate() is called inside onSuccess, this.#mutateOptions is overwritten
    // before onSettled fires. Without snapshotting mutateOptions at the start of
    // #notify(), onSettled would receive the next mutation's callback but the
    // current mutation's data/variables.
    const onSettledFirst =
      vi.fn<
        (
          data: number | undefined,
          error: Error | null,
          variables: number,
          onMutateResult: unknown,
          context: MutationFunctionContext,
        ) => void
      >()
    const onSettledSecond =
      vi.fn<
        (
          data: number | undefined,
          error: Error | null,
          variables: number,
          onMutateResult: unknown,
          context: MutationFunctionContext,
        ) => void
      >()

    const mutation = new MutationObserver(queryClient, {
      mutationFn: (value: number) => Promise.resolve(value),
    })

    const unsubscribe = mutation.subscribe(() => {})

    mutation.mutate(1, {
      onSuccess: () => {
        // Trigger a second mutation from inside onSuccess of the first
        mutation.mutate(2, { onSettled: onSettledSecond })
      },
      onSettled: onSettledFirst,
    })

    // Let both mutations settle
    await vi.runAllTimersAsync()

    // onSettled for the first mutation must have been called with data=1
    expect(onSettledFirst).toHaveBeenCalledTimes(1)
    expect(onSettledFirst).toHaveBeenCalledWith(
      1,
      null,
      1,
      undefined,
      expect.any(Object),
    )

    // onSettled for the second mutation must have been called with data=2
    expect(onSettledSecond).toHaveBeenCalledTimes(1)
    expect(onSettledSecond).toHaveBeenCalledWith(
      2,
      null,
      2,
      undefined,
      expect.any(Object),
    )

    unsubscribe()
  })

  it('should not invoke onSettled with the next mutation options when mutate is called inside onError', async () => {
    const onSettledFirst =
      vi.fn<
        (
          data: number | undefined,
          error: Error | null,
          variables: number,
          onMutateResult: unknown,
          context: MutationFunctionContext,
        ) => void
      >()
    const onSettledSecond =
      vi.fn<
        (
          data: number | undefined,
          error: Error | null,
          variables: number,
          onMutateResult: unknown,
          context: MutationFunctionContext,
        ) => void
      >()

    const error = new Error('error')
    const mutation = new MutationObserver(queryClient, {
      mutationFn: (value: number) =>
        value === 1 ? Promise.reject(error) : Promise.resolve(value),
    })

    const unsubscribe = mutation.subscribe(() => {})

    mutation
      .mutate(1, {
        onError: () => {
          void mutation.mutate(2, { onSettled: onSettledSecond })
        },
        onSettled: onSettledFirst,
      })
      .catch(() => {})

    await vi.runAllTimersAsync()

    expect(onSettledFirst).toHaveBeenCalledTimes(1)
    expect(onSettledFirst).toHaveBeenCalledWith(
      undefined,
      error,
      1,
      undefined,
      expect.any(Object),
    )

    expect(onSettledSecond).toHaveBeenCalledTimes(1)
    expect(onSettledSecond).toHaveBeenCalledWith(
      2,
      null,
      2,
      undefined,
      expect.any(Object),
    )

    unsubscribe()
  })

  it('should update pending mutation options before notifying observerOptionsUpdated', async () => {
    const mutationFn = (text: string) => sleep(20).then(() => text)
    const mutationObserver = new MutationObserver(queryClient, {
      meta: { visible: false },
      mutationFn,
    })

    const unsubscribeObserver = mutationObserver.subscribe(() => undefined)
    const promise = mutationObserver.mutate('input')

    const seenMeta: Array<unknown> = []
    const unsubscribeCache = queryClient
      .getMutationCache()
      .subscribe((event) => {
        if (event.type === 'observerOptionsUpdated') {
          seenMeta.push(event.mutation?.options.meta)
        }
      })

    mutationObserver.setOptions({
      meta: { visible: true },
      mutationFn,
    })

    expect(seenMeta).toStrictEqual([{ visible: true }])

    await vi.advanceTimersByTimeAsync(20)
    await promise

    unsubscribeCache()
    unsubscribeObserver()
  })

  it('should not overwrite pending mutation options when changing mutation keys', async () => {
    const key = createKey()
    const mutationFn = (text: string) => sleep(20).then(() => text)
    const mutationObserver = new MutationObserver(queryClient, {
      mutationKey: [...key, '1'],
      meta: { visible: false },
      mutationFn,
    })

    const unsubscribeObserver = mutationObserver.subscribe(() => undefined)
    const promise = mutationObserver.mutate('input')

    mutationObserver.setOptions({
      mutationKey: [...key, '2'],
      meta: { visible: true },
      mutationFn,
    })

    expect(mutationObserver.getCurrentResult()).toMatchObject({
      status: 'idle',
    })
    expect(
      queryClient.getMutationCache().find({ mutationKey: [...key, '1'] }),
    ).toMatchObject({
      options: { mutationKey: [...key, '1'], meta: { visible: false } },
      state: { status: 'pending' },
    })

    await vi.advanceTimersByTimeAsync(20)
    await promise

    unsubscribeObserver()
  })
})
