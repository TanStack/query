import { MutationObserver, QueryClient } from '@tanstack/query-core'
import { createKey, sleep } from '@tanstack/query-test-utils'
import { fireEvent, render } from '@testing-library/svelte'
import { flushSync } from 'svelte'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Base from './Base.svelte'

describe('useIsMutating', () => {
  let queryClient: QueryClient

  beforeEach(() => {
    vi.useFakeTimers()
    queryClient = new QueryClient()
  })

  afterEach(() => {
    queryClient.clear()
    vi.useRealTimers()
  })

  it('should update as queries start and stop mutating', async () => {
    const rendered = render(Base, {
      props: { queryClient },
    })

    expect(rendered.getByText('isMutating: 0')).toBeInTheDocument()

    fireEvent.click(rendered.getByRole('button', { name: /Trigger/i }))
    await vi.advanceTimersByTimeAsync(0)
    expect(rendered.getByText('isMutating: 1')).toBeInTheDocument()
    await vi.advanceTimersByTimeAsync(10)
    expect(rendered.getByText('isMutating: 0')).toBeInTheDocument()
  })

  it('should ignore observer-only mutation cache events', async () => {
    const key = createKey()
    const cache = queryClient.getMutationCache()
    const mutation = cache.build(queryClient, {
      mutationKey: key,
      gcTime: Infinity,
      mutationFn: () => sleep(10).then(() => 'done'),
    })

    const rendered = render(Base, {
      props: { queryClient },
    })

    flushSync()
    expect(rendered.getByText('isMutating: 0')).toBeInTheDocument()

    const isMutatingSpy = vi.spyOn(queryClient, 'isMutating')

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
    expect(isMutatingSpy).not.toHaveBeenCalled()

    const promise = mutation.execute(undefined)
    flushSync()
    expect(rendered.getByText('isMutating: 1')).toBeInTheDocument()
    await vi.advanceTimersByTimeAsync(10)
    await promise
    flushSync()
    expect(rendered.getByText('isMutating: 0')).toBeInTheDocument()
  })
})
