import { MutationObserver, QueryClient } from '@tanstack/query-core'
import { createKey, sleep } from '@tanstack/query-test-utils'
import { fireEvent, render } from '@testing-library/svelte'
import { flushSync } from 'svelte'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Base from './Base.svelte'
import Select from './Select.svelte'
import type { Mutation } from '@tanstack/query-core'

describe('useMutationState', () => {
  let queryClient: QueryClient

  beforeEach(() => {
    vi.useFakeTimers()
    queryClient = new QueryClient()
  })

  afterEach(() => {
    queryClient.clear()
    vi.useRealTimers()
  })

  it('should run few mutation functions and check from useMutationState', async () => {
    const successKey = createKey()
    const errorKey = createKey()
    const successMutationFn = vi.fn<() => Promise<string>>(() =>
      sleep(10).then(() => 'data'),
    )
    const errorMutationFn = vi.fn<() => Promise<never>>(() =>
      sleep(20).then(() => Promise.reject(new Error('error'))),
    )

    const rendered = render(Base, {
      props: {
        queryClient,
        successMutationOpts: () => ({
          mutationKey: successKey,
          mutationFn: successMutationFn,
        }),
        errorMutationOpts: () => ({
          mutationKey: errorKey,
          mutationFn: errorMutationFn,
        }),
      },
    })

    fireEvent.click(rendered.getByRole('button', { name: /Success/i }))
    await vi.advanceTimersByTimeAsync(10)
    expect(successMutationFn).toHaveBeenCalledTimes(1)
    expect(rendered.getByText('Data: ["success"]')).toBeInTheDocument()

    fireEvent.click(rendered.getByRole('button', { name: /Error/i }))
    await vi.advanceTimersByTimeAsync(20)
    expect(errorMutationFn).toHaveBeenCalledTimes(1)
    expect(rendered.getByText('Data: ["success","error"]')).toBeInTheDocument()
  })

  it('should select specific type of mutation ( i.e: error only )', async () => {
    const successKey = createKey()
    const errorKey = createKey()
    const successMutationFn = vi.fn<() => Promise<string>>(() =>
      sleep(10).then(() => 'data'),
    )
    const errorMutationFn = vi.fn<() => Promise<never>>(() =>
      sleep(20).then(() => Promise.reject(new Error('error'))),
    )

    const rendered = render(Base, {
      props: {
        queryClient,
        successMutationOpts: () => ({
          mutationKey: successKey,
          mutationFn: successMutationFn,
        }),
        errorMutationOpts: () => ({
          mutationKey: errorKey,
          mutationFn: errorMutationFn,
        }),
        mutationStateOpts: {
          filters: { status: 'error' },
        },
      },
    })

    fireEvent.click(rendered.getByRole('button', { name: /Success/i }))
    await vi.advanceTimersByTimeAsync(10)
    expect(successMutationFn).toHaveBeenCalledTimes(1)
    expect(rendered.getByText('Data: []')).toBeInTheDocument()

    fireEvent.click(rendered.getByRole('button', { name: /Error/i }))
    await vi.advanceTimersByTimeAsync(20)
    expect(errorMutationFn).toHaveBeenCalledTimes(1)
    expect(rendered.getByText('Data: ["error"]')).toBeInTheDocument()
  })

  it('should return selected value when using select option', async () => {
    const mutationKey = createKey()

    const rendered = render(Select, {
      props: {
        queryClient,
        mutationOpts: () => ({
          mutationKey,
          mutationFn: () => sleep(10).then(() => 'data'),
        }),
        mutationStateOpts: {
          filters: { mutationKey },
          select: (mutation: Mutation) => mutation.state.status,
        },
      },
    })

    expect(rendered.getByText('Variables: []')).toBeInTheDocument()

    fireEvent.click(rendered.getByRole('button', { name: /mutate/i }))
    await vi.advanceTimersByTimeAsync(0)
    expect(rendered.getByText('Variables: ["pending"]')).toBeInTheDocument()
    await vi.advanceTimersByTimeAsync(10)
    expect(rendered.getByText('Variables: ["success"]')).toBeInTheDocument()
  })

  it('should select specific mutation using mutation key', async () => {
    const successKey = createKey()
    const errorKey = createKey()
    const successMutationFn = vi.fn<() => Promise<string>>(() =>
      sleep(10).then(() => 'data'),
    )
    const errorMutationFn = vi.fn<() => Promise<never>>(() =>
      sleep(20).then(() => Promise.reject(new Error('error'))),
    )

    const rendered = render(Base, {
      props: {
        queryClient,
        successMutationOpts: () => ({
          mutationKey: successKey,
          mutationFn: successMutationFn,
        }),
        errorMutationOpts: () => ({
          mutationKey: errorKey,
          mutationFn: errorMutationFn,
        }),
        mutationStateOpts: {
          filters: { mutationKey: successKey },
        },
      },
    })

    fireEvent.click(rendered.getByRole('button', { name: /Success/i }))
    await vi.advanceTimersByTimeAsync(10)
    expect(successMutationFn).toHaveBeenCalledTimes(1)
    expect(rendered.getByText('Data: ["success"]')).toBeInTheDocument()

    fireEvent.click(rendered.getByRole('button', { name: /Error/i }))
    await vi.advanceTimersByTimeAsync(20)
    expect(errorMutationFn).toHaveBeenCalledTimes(1)
    expect(rendered.getByText('Data: ["success"]')).toBeInTheDocument()
  })

  it('should remove mutations that no longer match the filter', async () => {
    const firstKey = createKey()
    const secondKey = createKey()
    const mutationFn = vi.fn<() => Promise<string>>(() =>
      sleep(10).then(() => 'data'),
    )

    const rendered = render(Base, {
      props: {
        queryClient,
        successMutationOpts: () => ({
          mutationKey: firstKey,
          mutationFn,
        }),
        errorMutationOpts: () => ({
          mutationKey: secondKey,
          mutationFn,
        }),
        mutationStateOpts: {
          filters: { status: 'pending' },
        },
      },
    })

    fireEvent.click(rendered.getByRole('button', { name: /Success/i }))
    fireEvent.click(rendered.getByRole('button', { name: /Error/i }))
    await vi.advanceTimersByTimeAsync(0)
    expect(
      rendered.getByText('Data: ["pending","pending"]'),
    ).toBeInTheDocument()
    await vi.advanceTimersByTimeAsync(10)
    expect(rendered.getByText('Data: []')).toBeInTheDocument()
  })

  it('should ignore observer-only mutation cache events', async () => {
    const key = createKey()
    const cache = queryClient.getMutationCache()
    const mutation = cache.build(queryClient, {
      mutationKey: key,
      gcTime: Infinity,
      mutationFn: () => Promise.resolve('done'),
    })

    const rendered = render(Base, {
      props: {
        queryClient,
        successMutationOpts: () => ({
          mutationKey: createKey(),
          mutationFn: () => Promise.resolve('data'),
        }),
        errorMutationOpts: () => ({
          mutationKey: createKey(),
          mutationFn: () => Promise.reject(new Error('error')),
        }),
        mutationStateOpts: {
          filters: { mutationKey: key },
        },
      },
    })

    flushSync()
    expect(rendered.getByText('Data: ["idle"]')).toBeInTheDocument()

    const findAllSpy = vi.spyOn(cache, 'findAll')

    const observer = new MutationObserver(queryClient, {
      mutationKey: key,
      gcTime: Infinity,
    })
    mutation.addObserver(observer)
    observer.setOptions({
      mutationKey: key,
      gcTime: Infinity,
      meta: { updated: true },
    })
    mutation.removeObserver(observer)

    flushSync()
    expect(findAllSpy).not.toHaveBeenCalled()

    await mutation.execute(undefined)
    flushSync()
    expect(rendered.getByText('Data: ["success"]')).toBeInTheDocument()

    cache.remove(mutation)
    flushSync()
    expect(rendered.getByText('Data: []')).toBeInTheDocument()
  })

  it('should update predicate and meta filters when pending mutation observer options change', async () => {
    const key = createKey()
    const mutationFn = () => sleep(10).then(() => 'done')

    const rendered = render(Base, {
      props: {
        queryClient,
        successMutationOpts: () => ({
          mutationKey: createKey(),
          mutationFn: () => Promise.resolve('data'),
        }),
        errorMutationOpts: () => ({
          mutationKey: createKey(),
          mutationFn: () => Promise.reject(new Error('error')),
        }),
        mutationStateOpts: {
          filters: {
            mutationKey: key,
            predicate: (m: Mutation) => m.options.meta?.visible === true,
          },
        },
      },
    })

    flushSync()
    expect(rendered.getByText('Data: []')).toBeInTheDocument()

    const observer = new MutationObserver(queryClient, {
      mutationKey: key,
      meta: { visible: false },
      gcTime: Infinity,
      mutationFn,
    })
    const unsubscribe = observer.subscribe(() => undefined)
    const promise = observer.mutate(undefined)

    flushSync()
    expect(rendered.getByText('Data: []')).toBeInTheDocument()

    observer.setOptions({
      mutationKey: key,
      meta: { visible: true },
      gcTime: Infinity,
      mutationFn,
    })

    flushSync()
    expect(rendered.getByText('Data: ["pending"]')).toBeInTheDocument()

    await vi.advanceTimersByTimeAsync(10)
    await promise
    flushSync()
    expect(rendered.getByText('Data: ["success"]')).toBeInTheDocument()

    unsubscribe()
  })
})
