import { QueryClient, QueryObserver } from '@tanstack/query-core'
import { createKey, sleep } from '@tanstack/query-test-utils'
import { fireEvent, render } from '@testing-library/svelte'
import { flushSync } from 'svelte'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useIsFetching } from '../../src/index.js'
import { withEffectRoot } from '../utils.svelte.js'
import Base from './Base.svelte'

describe('useIsFetching', () => {
  let queryClient: QueryClient

  beforeEach(() => {
    vi.useFakeTimers()
    queryClient = new QueryClient()
  })

  afterEach(() => {
    queryClient.clear()
    vi.useRealTimers()
  })

  it('should update as queries start and stop fetching', async () => {
    const rendered = render(Base, {
      props: { queryClient },
    })

    expect(rendered.getByText('isFetching: 0')).toBeInTheDocument()

    fireEvent.click(rendered.getByRole('button', { name: /setReady/i }))
    await vi.advanceTimersByTimeAsync(0)
    expect(rendered.getByText('isFetching: 1')).toBeInTheDocument()
    await vi.advanceTimersByTimeAsync(10)
    expect(rendered.getByText('isFetching: 0')).toBeInTheDocument()
  })

  it(
    'should ignore observer events when filters do not depend on observers',
    withEffectRoot(async () => {
      const key = createKey()
      const fetchPromise = queryClient.query({
        queryKey: key,
        queryFn: () => sleep(100).then(() => 'data'),
      })

      const isFetching = useIsFetching({ queryKey: key }, queryClient)
      let latest = -1
      $effect(() => {
        latest = isFetching.current
      })
      flushSync()
      expect(latest).toBe(1)

      const isFetchingSpy = vi.spyOn(queryClient, 'isFetching')
      const observer = new QueryObserver(queryClient, {
        queryKey: key,
        enabled: false,
      })
      const unsubscribe = observer.subscribe(() => {})
      observer.setOptions({ queryKey: key, enabled: false, staleTime: 1000 })
      observer.updateResult()
      unsubscribe()
      flushSync()

      expect(isFetchingSpy).toHaveBeenCalledTimes(0)

      await vi.advanceTimersByTimeAsync(100)
      await fetchPromise
      flushSync()
      expect(latest).toBe(0)
    }),
  )

  it(
    'should update on observer events when filtering by type',
    withEffectRoot(async () => {
      const key = createKey()

      const fetchPromise = queryClient.query({
        queryKey: key,
        queryFn: () => sleep(100).then(() => 'data'),
      })

      const dynamicFilter = $state<{
        queryKey: ReadonlyArray<string>
        type: 'all' | 'active'
      }>({ queryKey: key, type: 'all' })
      const active = useIsFetching(
        { queryKey: key, type: 'active' },
        queryClient,
      )
      const inactive = useIsFetching(
        { queryKey: key, type: 'inactive' },
        queryClient,
      )
      const dynamic = useIsFetching(dynamicFilter, queryClient)

      let activeCount = -1
      let inactiveCount = -1
      let dynamicCount = -1
      $effect(() => {
        activeCount = active.current
        inactiveCount = inactive.current
        dynamicCount = dynamic.current
      })
      flushSync()

      expect(activeCount).toBe(0)
      expect(inactiveCount).toBe(1)
      expect(dynamicCount).toBe(1)

      dynamicFilter.type = 'active'
      flushSync()
      expect(dynamicCount).toBe(0)

      const observer = new QueryObserver(queryClient, {
        queryKey: key,
        queryFn: () => sleep(100).then(() => 'data'),
      })
      const unsubscribe = observer.subscribe(() => {})
      flushSync()
      expect(activeCount).toBe(1)
      expect(inactiveCount).toBe(0)
      expect(dynamicCount).toBe(1)

      observer.setOptions({
        queryKey: key,
        queryFn: () => sleep(100).then(() => 'data'),
        enabled: false,
      })
      flushSync()
      expect(activeCount).toBe(0)
      expect(inactiveCount).toBe(1)

      observer.setOptions({
        queryKey: key,
        queryFn: () => sleep(100).then(() => 'data'),
        enabled: true,
      })
      flushSync()
      expect(activeCount).toBe(1)
      expect(inactiveCount).toBe(0)

      unsubscribe()
      flushSync()
      expect(activeCount).toBe(0)
      expect(inactiveCount).toBe(1)

      await vi.advanceTimersByTimeAsync(100)
      await fetchPromise
    }),
  )

  it(
    'should update on idle-query observer events for type filters with callback-based enabled',
    withEffectRoot(async () => {
      const key = createKey()
      const idleKey = createKey()

      queryClient.setQueryData(idleKey, 'idle')
      const idleQuery = queryClient.getQueryCache().find({ queryKey: idleKey })!
      const fetchPromise = queryClient.query({
        queryKey: key,
        queryFn: () => sleep(100).then(() => 'data'),
      })

      const fetchingObserver = new QueryObserver(queryClient, {
        queryKey: key,
        queryFn: () => sleep(100).then(() => 'data'),
        enabled: () => idleQuery.getObserversCount() > 0,
      })
      const unsubscribeFetching = fetchingObserver.subscribe(() => {})

      const active = useIsFetching(
        { queryKey: key, type: 'active' },
        queryClient,
      )
      let activeCount = -1
      $effect(() => {
        activeCount = active.current
      })
      flushSync()
      expect(activeCount).toBe(0)

      const idleObserver = new QueryObserver(queryClient, {
        queryKey: idleKey,
        enabled: false,
      })
      const unsubscribeIdle = idleObserver.subscribe(() => {})
      flushSync()
      expect(activeCount).toBe(1)

      unsubscribeIdle()
      flushSync()
      expect(activeCount).toBe(0)

      unsubscribeFetching()
      await vi.advanceTimersByTimeAsync(100)
      await fetchPromise
    }),
  )

  it(
    'should update on observer events when filtering by stale',
    withEffectRoot(async () => {
      const key = createKey()

      queryClient.setQueryData(key, 'initial')
      const observer = new QueryObserver(queryClient, {
        queryKey: key,
        queryFn: () => sleep(100).then(() => 'updated'),
        staleTime: 50,
      })
      const unsubscribe = observer.subscribe(() => {})
      const refetchPromise = queryClient.refetchQueries({ queryKey: key })

      const stale = useIsFetching({ queryKey: key, stale: true }, queryClient)
      const fresh = useIsFetching({ queryKey: key, stale: false }, queryClient)

      let staleCount = -1
      let freshCount = -1
      $effect(() => {
        staleCount = stale.current
        freshCount = fresh.current
      })
      flushSync()

      expect(staleCount).toBe(0)
      expect(freshCount).toBe(1)

      await vi.advanceTimersByTimeAsync(52)
      flushSync()
      expect(staleCount).toBe(1)
      expect(freshCount).toBe(0)

      observer.setOptions({
        queryKey: key,
        queryFn: () => sleep(100).then(() => 'updated'),
        staleTime: 200,
      })
      flushSync()
      expect(staleCount).toBe(0)
      expect(freshCount).toBe(1)

      unsubscribe()
      await vi.advanceTimersByTimeAsync(50)
      await refetchPromise
    }),
  )

  it(
    'should update on observer events when filtering by predicate',
    withEffectRoot(async () => {
      const key = createKey()
      const fetchPromise = queryClient.query({
        queryKey: key,
        queryFn: () => sleep(100).then(() => 'data'),
      })

      const observed = useIsFetching(
        {
          queryKey: key,
          predicate: (query) => query.getObserversCount() > 0,
        },
        queryClient,
      )

      let observedCount = -1
      $effect(() => {
        observedCount = observed.current
      })
      flushSync()
      expect(observedCount).toBe(0)

      const observer = new QueryObserver(queryClient, {
        queryKey: key,
        enabled: false,
      })
      const unsubscribe = observer.subscribe(() => {})
      flushSync()
      expect(observedCount).toBe(1)

      unsubscribe()
      flushSync()
      expect(observedCount).toBe(0)

      await vi.advanceTimersByTimeAsync(100)
      await fetchPromise
    }),
  )

  it(
    'should update on idle-query observer events for cross-query predicates',
    withEffectRoot(async () => {
      const key = createKey()
      const idleKey = createKey()

      queryClient.setQueryData(idleKey, 'idle')
      const idleQuery = queryClient.getQueryCache().find({ queryKey: idleKey })!
      const fetchPromise = queryClient.query({
        queryKey: key,
        queryFn: () => sleep(100).then(() => 'data'),
      })

      const observed = useIsFetching(
        {
          queryKey: key,
          predicate: () => idleQuery.getObserversCount() > 0,
        },
        queryClient,
      )

      let observedCount = -1
      $effect(() => {
        observedCount = observed.current
      })
      flushSync()
      expect(observedCount).toBe(0)

      const idleObserver = new QueryObserver(queryClient, {
        queryKey: idleKey,
        enabled: false,
      })
      const unsubscribeIdle = idleObserver.subscribe(() => {})
      flushSync()
      expect(observedCount).toBe(1)

      unsubscribeIdle()
      flushSync()
      expect(observedCount).toBe(0)

      await vi.advanceTimersByTimeAsync(100)
      await fetchPromise
    }),
  )
})
