import {
  QueryClient,
  dehydrate,
  noop,
  onlineManager,
} from '@tanstack/query-core'
import { sleep } from '@tanstack/query-test-utils'
import { render } from '@testing-library/svelte'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Base from './Base.svelte'
import CustomClient from './CustomClient.svelte'
import Page from './Page.svelte'

describe('HydrationBoundary', () => {
  let queryClient: QueryClient
  let stringifiedState: string

  beforeEach(async () => {
    vi.useFakeTimers()
    queryClient = new QueryClient()
    const dehydrateClient = new QueryClient()
    void dehydrateClient
      .query({
        queryKey: ['string'],
        queryFn: () => sleep(10).then(() => 'stringCached'),
      })
      .catch(noop)
    await vi.advanceTimersByTimeAsync(10)
    const dehydrated = dehydrate(dehydrateClient)
    stringifiedState = JSON.stringify(dehydrated)
    dehydrateClient.clear()
  })

  const dehydrateQuery = async (queryKey: Array<unknown>, data: string) => {
    const dehydrateClient = new QueryClient()
    void dehydrateClient
      .query({
        queryKey,
        queryFn: () => sleep(10).then(() => data),
      })
      .catch(noop)
    await vi.advanceTimersByTimeAsync(10)
    const dehydratedState = JSON.parse(
      JSON.stringify(dehydrate(dehydrateClient)),
    )
    dehydrateClient.clear()
    return dehydratedState
  }

  afterEach(() => {
    queryClient.clear()
    vi.useRealTimers()
  })

  it('should hydrate queries to the cache on context', async () => {
    const dehydratedState = JSON.parse(stringifiedState)

    const rendered = render(Base, {
      props: {
        queryClient,
        dehydratedState,
        queryFn: () => sleep(20).then(() => 'string'),
      },
    })

    expect(rendered.getByText('data: stringCached')).toBeInTheDocument()
    await vi.advanceTimersByTimeAsync(20)
    expect(rendered.getByText('data: string')).toBeInTheDocument()
  })

  it('should hydrate new queries when the state changes after mount', async () => {
    const queryFn = (id: number) => sleep(1000).then(() => `post ${id}`)

    const rendered = render(Page, {
      props: {
        queryClient,
        dehydratedState: await dehydrateQuery(['post', 1], 'post 1 cached'),
        id: 1,
        queryFn,
      },
    })

    expect(rendered.getByText('data: post 1 cached')).toBeInTheDocument()

    const dehydratedState = await dehydrateQuery(['post', 2], 'post 2 cached')
    await rendered.rerender({ dehydratedState, id: 2 })

    expect(rendered.getByText('data: post 2 cached')).toBeInTheDocument()
    await vi.advanceTimersByTimeAsync(1000)
    expect(rendered.getByText('data: post 2')).toBeInTheDocument()
  })

  it('should hydrate newer data for existing queries when the state changes after mount', async () => {
    const queryFn = (id: number) => sleep(1000).then(() => `post ${id}`)

    const rendered = render(Page, {
      props: {
        queryClient,
        dehydratedState: await dehydrateQuery(['post', 1], 'post 1 cached'),
        id: 1,
        queryFn,
      },
    })

    expect(rendered.getByText('data: post 1 cached')).toBeInTheDocument()

    const dehydratedState = await dehydrateQuery(['post', 1], 'post 1 updated')
    await rendered.rerender({ dehydratedState })
    await vi.advanceTimersByTimeAsync(0)

    expect(rendered.getByText('data: post 1 updated')).toBeInTheDocument()
  })

  it('should hydrate queries to the new client when the queryClient changes after mount', async () => {
    const dehydratedState = JSON.parse(stringifiedState)
    const newQueryClient = new QueryClient()
    const queryFn = () => sleep(1000).then(() => 'string')

    const rendered = render(CustomClient, {
      props: {
        queryClient,
        dehydratedState,
        queryFn,
      },
    })

    expect(rendered.getByText('data: stringCached')).toBeInTheDocument()

    await rendered.rerender({ queryClient: newQueryClient })

    expect(rendered.getByText('data: stringCached')).toBeInTheDocument()
    await vi.advanceTimersByTimeAsync(1000)
    expect(rendered.getByText('data: string')).toBeInTheDocument()

    newQueryClient.clear()
  })

  it('should not restore paused mutations again when the state changes after mount', async () => {
    const onlineMock = vi
      .spyOn(onlineManager, 'isOnline')
      .mockReturnValue(false)
    const offlineClient = new QueryClient()
    void offlineClient
      .getMutationCache()
      .build(offlineClient, {
        mutationKey: ['mutation'],
        mutationFn: (text: string) => sleep(10).then(() => text),
      })
      .execute('text')
      .catch(noop)
    await vi.advanceTimersByTimeAsync(0)
    const stringifiedMutationState = JSON.stringify(dehydrate(offlineClient))
    offlineClient.clear()
    onlineMock.mockRestore()

    const mutationFn = vi.fn<(text: string) => Promise<string>>((text) =>
      sleep(10).then(() => text),
    )
    queryClient.setMutationDefaults(['mutation'], { mutationFn })

    const rendered = render(Base, {
      props: {
        queryClient,
        dehydratedState: JSON.parse(stringifiedMutationState),
        queryFn: () => sleep(10).then(() => 'string'),
      },
    })

    await rendered.rerender({
      dehydratedState: JSON.parse(stringifiedMutationState),
    })
    void queryClient.resumePausedMutations()
    await vi.advanceTimersByTimeAsync(10)

    expect(mutationFn).toHaveBeenCalledTimes(1)
  })
})
