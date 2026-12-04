import { QueryObserver } from '@tanstack/query-core'
import { createKey, sleep } from '@tanstack/query-test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { onScopeDispose, reactive, ref } from 'vue-demi'
import { QueryClient } from '../queryClient'
import { useIsFetching } from '../useIsFetching'
import { useQuery } from '../useQuery'

vi.mock(import('../useQueryClient'))

describe('useIsFetching', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('should properly return isFetching state', async () => {
    const key1 = createKey()
    const key2 = createKey()
    const { isFetching: isFetchingQuery } = useQuery({
      queryKey: key1,
      queryFn: () => sleep(0).then(() => 'Some data'),
    })
    useQuery({
      queryKey: key2,
      queryFn: () => sleep(0).then(() => 'Some data'),
    })
    const isFetching = useIsFetching()

    expect(isFetchingQuery.value).toBe(true)
    expect(isFetching.value).toBe(2)
    await vi.advanceTimersByTimeAsync(0)
    expect(isFetchingQuery.value).toBe(false)
    expect(isFetching.value).toBe(0)
  })

  it('should stop listening to changes on onScopeDispose', async () => {
    const key = createKey()
    const onScopeDisposeMock = vi.mocked(onScopeDispose)
    onScopeDisposeMock.mockImplementation((fn) => fn())

    const { status } = useQuery({
      queryKey: key,
      queryFn: () => sleep(0).then(() => 'Some data'),
    })
    const isFetching = useIsFetching()

    expect(status.value).toBe('pending')
    expect(isFetching.value).toBe(1)
    await vi.advanceTimersByTimeAsync(0)
    expect(status.value).toBe('pending')
    expect(isFetching.value).toBe(1)
    await vi.advanceTimersByTimeAsync(0)
    expect(status.value).toBe('pending')
    expect(isFetching.value).toBe(1)

    onScopeDisposeMock.mockReset()
  })

  it('should properly update filters', async () => {
    const key = createKey()
    const filter = reactive({ stale: false, queryKey: key })
    useQuery({
      queryKey: key,
      queryFn: () => sleep(10).then(() => 'Some data'),
    })
    const isFetching = useIsFetching(filter)

    expect(isFetching.value).toBe(0)

    filter.stale = true
    await vi.advanceTimersByTimeAsync(0)
    expect(isFetching.value).toBe(1)
  })

  it('should work with options getter and be reactive', async () => {
    const key = createKey()
    const staleRef = ref(false)
    useQuery({
      queryKey: key,
      queryFn: () => sleep(10).then(() => 'Some data'),
    })
    const isFetching = useIsFetching(() => ({
      stale: staleRef.value,
      queryKey: key,
    }))

    expect(isFetching.value).toBe(0)

    staleRef.value = true
    await vi.advanceTimersByTimeAsync(0)
    expect(isFetching.value).toBe(1)
  })

  it('should warn when used outside of setup function in development mode', () => {
    vi.stubEnv('NODE_ENV', 'development')
    const consoleWarnMock = vi
      .spyOn(console, 'warn')
      .mockImplementation(() => {})

    useIsFetching()

    expect(consoleWarnMock).toHaveBeenCalledWith(
      'vue-query composable like "useQuery()" should only be used inside a "setup()" function or a running effect scope. They might otherwise lead to memory leaks.',
    )
  })

  it('should ignore observer events when filters do not depend on observers', async () => {
    const queryClient = new QueryClient()
    const key = createKey()

    const fetchPromise = queryClient.query({
      queryKey: key,
      queryFn: () => sleep(100).then(() => 'data'),
    })

    const isFetching = useIsFetching({ queryKey: key }, queryClient)
    expect(isFetching.value).toBe(1)

    const isFetchingSpy = vi.spyOn(queryClient, 'isFetching')
    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      enabled: false,
    })
    const unsubscribe = observer.subscribe(() => {})
    observer.setOptions({ queryKey: key, enabled: false, staleTime: 1000 })
    observer.updateResult()
    unsubscribe()

    await vi.advanceTimersByTimeAsync(0)
    expect(isFetchingSpy).toHaveBeenCalledTimes(0)

    await vi.advanceTimersByTimeAsync(100)
    await fetchPromise
    expect(isFetching.value).toBe(0)
  })

  it('should update on observer events when filtering by type', async () => {
    const queryClient = new QueryClient()
    const key = createKey()

    const fetchPromise = queryClient.query({
      queryKey: key,
      queryFn: () => sleep(100).then(() => 'data'),
    })

    const filterType = ref<'all' | 'active'>('all')
    const active = useIsFetching({ queryKey: key, type: 'active' }, queryClient)
    const inactive = useIsFetching(
      { queryKey: key, type: 'inactive' },
      queryClient,
    )
    const dynamic = useIsFetching(
      () => ({ queryKey: key, type: filterType.value }),
      queryClient,
    )

    expect(active.value).toBe(0)
    expect(inactive.value).toBe(1)
    expect(dynamic.value).toBe(1)

    filterType.value = 'active'
    await vi.advanceTimersByTimeAsync(0)
    expect(dynamic.value).toBe(0)

    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: () => sleep(100).then(() => 'data'),
    })
    const unsubscribe = observer.subscribe(() => {})
    expect(active.value).toBe(1)
    expect(inactive.value).toBe(0)
    expect(dynamic.value).toBe(1)

    observer.setOptions({
      queryKey: key,
      queryFn: () => sleep(100).then(() => 'data'),
      enabled: false,
    })
    expect(active.value).toBe(0)
    expect(inactive.value).toBe(1)

    observer.setOptions({
      queryKey: key,
      queryFn: () => sleep(100).then(() => 'data'),
      enabled: true,
    })
    expect(active.value).toBe(1)
    expect(inactive.value).toBe(0)

    unsubscribe()
    expect(active.value).toBe(0)
    expect(inactive.value).toBe(1)

    await vi.advanceTimersByTimeAsync(100)
    await fetchPromise
  })

  it('should update on idle-query observer events for type filters with callback-based enabled', async () => {
    const queryClient = new QueryClient()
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

    const active = useIsFetching({ queryKey: key, type: 'active' }, queryClient)
    expect(active.value).toBe(0)

    const idleObserver = new QueryObserver(queryClient, {
      queryKey: idleKey,
      enabled: false,
    })
    const unsubscribeIdle = idleObserver.subscribe(() => {})
    expect(active.value).toBe(1)

    unsubscribeIdle()
    expect(active.value).toBe(0)

    unsubscribeFetching()
    await vi.advanceTimersByTimeAsync(100)
    await fetchPromise
  })

  it('should update on observer events when filtering by stale', async () => {
    const queryClient = new QueryClient()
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

    expect(stale.value).toBe(0)
    expect(fresh.value).toBe(1)

    await vi.advanceTimersByTimeAsync(52)
    expect(stale.value).toBe(1)
    expect(fresh.value).toBe(0)

    observer.setOptions({
      queryKey: key,
      queryFn: () => sleep(100).then(() => 'updated'),
      staleTime: 200,
    })
    expect(stale.value).toBe(0)
    expect(fresh.value).toBe(1)

    unsubscribe()
    await vi.advanceTimersByTimeAsync(50)
    await refetchPromise
  })

  it('should update on observer events when filtering by predicate', async () => {
    const queryClient = new QueryClient()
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

    expect(observed.value).toBe(0)

    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      enabled: false,
    })
    const unsubscribe = observer.subscribe(() => {})
    expect(observed.value).toBe(1)

    unsubscribe()
    expect(observed.value).toBe(0)

    await vi.advanceTimersByTimeAsync(100)
    await fetchPromise
  })

  it('should update on idle-query observer events for cross-query predicates', async () => {
    const queryClient = new QueryClient()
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
    expect(observed.value).toBe(0)

    const idleObserver = new QueryObserver(queryClient, {
      queryKey: idleKey,
      enabled: false,
    })
    const unsubscribeIdle = idleObserver.subscribe(() => {})
    expect(observed.value).toBe(1)

    unsubscribeIdle()
    expect(observed.value).toBe(0)

    await vi.advanceTimersByTimeAsync(100)
    await fetchPromise
  })
})
