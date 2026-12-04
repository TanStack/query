import { MutationObserver } from '@tanstack/query-core'
import { createKey, sleep } from '@tanstack/query-test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ref, watch } from 'vue-demi'
import { QueryClient } from '../queryClient'
import { useMutation } from '../useMutation'
import { useIsMutating, useMutationState } from '../useMutationState'
import { useQueryClient } from '../useQueryClient'

vi.mock(import('../useQueryClient'))

describe('useMutationState', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('should return variables after calling mutate 1', () => {
    const key = createKey()
    const variables = 'foo123'

    const { mutate } = useMutation({
      mutationKey: key,
      mutationFn: (params: string) => sleep(0).then(() => params),
    })

    mutate(variables)

    const mutationState = useMutationState({
      filters: { mutationKey: key, status: 'pending' },
      select: (mutation) => mutation.state.variables,
    })

    expect(mutationState.value).toStrictEqual([variables])
  })

  it('should return variables after calling mutate 2', () => {
    const queryClient = useQueryClient()
    queryClient.clear()
    const key = createKey()
    const variables = 'bar234'

    const { mutate } = useMutation({
      mutationKey: key,
      mutationFn: (params: string) => sleep(0).then(() => params),
    })

    mutate(variables)

    const mutationState = useMutationState()

    expect(mutationState.value[0]?.variables).toStrictEqual(variables)
  })

  it('should work with options getter and be reactive', async () => {
    const key = createKey()
    const keyRef = ref('useMutationStateGetter2')
    const variables = 'foo123'

    const { mutate } = useMutation({
      mutationKey: key,
      mutationFn: (params: string) => sleep(10).then(() => params),
    })

    mutate(variables)

    const mutationState = useMutationState(() => ({
      filters: { mutationKey: [keyRef.value], status: 'pending' },
      select: (mutation) => mutation.state.variables,
    }))

    expect(mutationState.value).toStrictEqual([])

    keyRef.value = key[0]!
    await vi.advanceTimersByTimeAsync(0)
    expect(mutationState.value).toStrictEqual([variables])
  })

  it('should ignore observer-only mutation cache events', async () => {
    const queryClient = new QueryClient()
    const key = createKey()
    const cache = queryClient.getMutationCache()
    const mutation = cache.build(queryClient, {
      mutationKey: key,
      gcTime: Infinity,
      mutationFn: () => Promise.resolve('done'),
    })

    const mutationState = useMutationState(
      {
        filters: { mutationKey: key },
        select: (m) => m.state.status,
      },
      queryClient,
    )
    const onChange = vi.fn<() => void>()
    const stopWatch = watch(mutationState, onChange, { flush: 'sync' })

    expect(mutationState.value).toStrictEqual(['idle'])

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

    expect(findAllSpy).not.toHaveBeenCalled()
    expect(onChange).not.toHaveBeenCalled()

    await mutation.execute(undefined)
    expect(mutationState.value).toStrictEqual(['success'])

    cache.remove(mutation)
    expect(mutationState.value).toStrictEqual([])
    stopWatch()
  })

  it('should update predicate and meta filters when pending mutation observer options change', async () => {
    const queryClient = new QueryClient()
    const key = createKey()
    const mutationFn = () => sleep(10).then(() => 'done')

    const mutationState = useMutationState(
      {
        filters: {
          mutationKey: key,
          predicate: (m) => m.options.meta?.visible === true,
        },
        select: (m) => m.options.meta?.visible,
      },
      queryClient,
    )
    const isMutating = useIsMutating(
      {
        mutationKey: key,
        predicate: (m) => m.options.meta?.visible === true,
      },
      queryClient,
    )

    const observer = new MutationObserver(queryClient, {
      mutationKey: key,
      meta: { visible: false },
      gcTime: Infinity,
      mutationFn,
    })
    const unsubscribe = observer.subscribe(() => undefined)
    const promise = observer.mutate(undefined)

    expect(mutationState.value).toStrictEqual([])
    expect(isMutating.value).toBe(0)

    observer.setOptions({
      mutationKey: key,
      meta: { visible: true },
      gcTime: Infinity,
      mutationFn,
    })

    expect(mutationState.value).toStrictEqual([true])
    expect(isMutating.value).toBe(1)

    await vi.advanceTimersByTimeAsync(10)
    await promise
    expect(isMutating.value).toBe(0)

    unsubscribe()
  })
})
