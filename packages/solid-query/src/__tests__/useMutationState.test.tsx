import { fireEvent } from '@solidjs/testing-library'
import { createKey, sleep } from '@tanstack/query-test-utils'
import { createEffect } from 'solid-js'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  MutationObserver,
  QueryClient,
  useMutation,
  useMutationState,
} from '..'
import { renderWithClient } from './utils'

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

  it('should return all mutation states when called without options', async () => {
    const mutationKey = createKey()

    function States() {
      const mutationStates = useMutationState()

      return <div>count: {mutationStates().length}</div>
    }

    function Mutate() {
      const mutation = useMutation(() => ({
        mutationKey,
        mutationFn: (input: number) => sleep(150).then(() => `data${input}`),
      }))

      return (
        <div>
          <button onClick={() => mutation.mutate(1)}>mutate</button>
        </div>
      )
    }

    function Page() {
      return (
        <div>
          <States />
          <Mutate />
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, () => <Page />)

    expect(rendered.getByText('count: 0')).toBeInTheDocument()

    fireEvent.click(rendered.getByRole('button', { name: /mutate/i }))
    await vi.advanceTimersByTimeAsync(0)
    expect(rendered.getByText('count: 1')).toBeInTheDocument()
    await vi.advanceTimersByTimeAsync(150)
    expect(rendered.getByText('count: 1')).toBeInTheDocument()
  })

  it('should return variables after calling mutate', async () => {
    const variables: Array<Array<unknown>> = []
    const mutationKey = createKey()

    function Variables() {
      const states = useMutationState(() => ({
        filters: { mutationKey, status: 'pending' },
        select: (mutation) => mutation.state.variables,
      }))

      createEffect(() => {
        variables.push(states())
      })

      return null
    }

    function Mutate() {
      const mutation = useMutation(() => ({
        mutationKey,
        mutationFn: (input: number) => sleep(150).then(() => `data${input}`),
      }))

      return (
        <div>
          data: {mutation.data ?? 'null'}
          <button onClick={() => mutation.mutate(1)}>mutate</button>
        </div>
      )
    }

    function Page() {
      return (
        <div>
          <Variables />
          <Mutate />
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, () => <Page />)

    expect(rendered.getByText('data: null')).toBeInTheDocument()

    fireEvent.click(rendered.getByRole('button', { name: /mutate/i }))
    await vi.advanceTimersByTimeAsync(150)
    expect(rendered.getByText('data: data1')).toBeInTheDocument()

    expect(variables).toStrictEqual([[], [1], []])
  })

  it('should ignore observer-only mutation cache events', async () => {
    const key = createKey()
    const cache = queryClient.getMutationCache()
    const mutation = cache.build(queryClient, {
      mutationKey: key,
      gcTime: Infinity,
      mutationFn: () => Promise.resolve('done'),
    })

    function Page() {
      const statuses = useMutationState(() => ({
        filters: { mutationKey: key },
        select: (m) => m.state.status,
      }))

      return <div>statuses: {JSON.stringify(statuses())}</div>
    }

    const rendered = renderWithClient(queryClient, () => <Page />)
    expect(rendered.getByText('statuses: ["idle"]')).toBeInTheDocument()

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

    await mutation.execute(undefined)
    expect(rendered.getByText('statuses: ["success"]')).toBeInTheDocument()

    cache.remove(mutation)
    expect(rendered.getByText('statuses: []')).toBeInTheDocument()
  })

  it('should update predicate and meta filters when pending mutation observer options change', async () => {
    const key = createKey()
    const mutationFn = () => sleep(10).then(() => 'done')

    function Page() {
      const visible = useMutationState(() => ({
        filters: {
          mutationKey: key,
          predicate: (m) => m.options.meta?.visible === true,
        },
        select: (m) => m.options.meta?.visible,
      }))

      return <div>visible: {JSON.stringify(visible())}</div>
    }

    const rendered = renderWithClient(queryClient, () => <Page />)
    expect(rendered.getByText('visible: []')).toBeInTheDocument()

    const observer = new MutationObserver(queryClient, {
      mutationKey: key,
      meta: { visible: false },
      gcTime: Infinity,
      mutationFn,
    })
    const unsubscribe = observer.subscribe(() => undefined)
    const promise = observer.mutate(undefined)

    expect(rendered.getByText('visible: []')).toBeInTheDocument()

    observer.setOptions({
      mutationKey: key,
      meta: { visible: true },
      gcTime: Infinity,
      mutationFn,
    })

    expect(rendered.getByText('visible: [true]')).toBeInTheDocument()

    await vi.advanceTimersByTimeAsync(10)
    await promise

    unsubscribe()
  })
})
