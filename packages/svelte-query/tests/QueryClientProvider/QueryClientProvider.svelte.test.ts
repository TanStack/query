import { QueryClient } from '@tanstack/query-core'
import { render } from '@testing-library/svelte'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Base from './Base.svelte'
import ClientChange from './ClientChange.svelte'

describe('QueryClientProvider', () => {
  let queryClient: QueryClient

  beforeEach(() => {
    vi.useFakeTimers()
    queryClient = new QueryClient()
  })

  afterEach(() => {
    queryClient.clear()
    vi.useRealTimers()
  })

  it('should set a specific cache for all queries to use', async () => {
    const queryCache = queryClient.getQueryCache()

    const rendered = render(Base, {
      props: {
        queryClient,
      },
    })

    await vi.advanceTimersByTimeAsync(10)
    expect(rendered.getByText('Data: test')).toBeInTheDocument()

    expect(queryCache.find({ queryKey: ['hello'] })?.state.data).toBe('test')
  })

  it('should provide the new client to children when the client prop changes', async () => {
    const newQueryClient = new QueryClient()
    queryClient.setQueryData(['client'], 'old')
    newQueryClient.setQueryData(['client'], 'new')

    const rendered = render(ClientChange, {
      props: {
        queryClient,
      },
    })

    expect(rendered.getByText('Data: old')).toBeInTheDocument()

    await rendered.rerender({ queryClient: newQueryClient })

    expect(rendered.getByText('Data: new')).toBeInTheDocument()

    newQueryClient.clear()
  })

  it('should unmount the previous client and mount the new client when the client prop changes', async () => {
    const newQueryClient = new QueryClient()
    const mountSpy = vi.spyOn(queryClient, 'mount')
    const unmountSpy = vi.spyOn(queryClient, 'unmount')
    const newMountSpy = vi.spyOn(newQueryClient, 'mount')
    const newUnmountSpy = vi.spyOn(newQueryClient, 'unmount')

    const rendered = render(Base, {
      props: {
        queryClient,
      },
    })

    expect(mountSpy).toHaveBeenCalledTimes(1)
    expect(unmountSpy).not.toHaveBeenCalled()

    await rendered.rerender({ queryClient: newQueryClient })

    expect(unmountSpy).toHaveBeenCalledTimes(1)
    expect(newMountSpy).toHaveBeenCalledTimes(1)
    expect(newUnmountSpy).not.toHaveBeenCalled()

    rendered.unmount()

    expect(mountSpy).toHaveBeenCalledTimes(1)
    expect(unmountSpy).toHaveBeenCalledTimes(1)
    expect(newMountSpy).toHaveBeenCalledTimes(1)
    expect(newUnmountSpy).toHaveBeenCalledTimes(1)

    newQueryClient.clear()
  })
})
