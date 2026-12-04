import { Component, input, inputBinding, signal } from '@angular/core'
import { TestBed } from '@angular/core/testing'
import { QueryObserver } from '@tanstack/query-core'
import { createKey, sleep } from '@tanstack/query-test-utils'
import { render } from '@testing-library/angular'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  QueryClient,
  injectIsFetching,
  injectQuery,
  provideTanStackQuery,
} from '..'
import { provideAngularQueryChangeDetection } from './test-utils'

describe('injectIsFetching', () => {
  let queryClient: QueryClient

  beforeEach(() => {
    vi.useFakeTimers()
    queryClient = new QueryClient()

    TestBed.configureTestingModule({
      providers: [
        provideAngularQueryChangeDetection(),
        provideTanStackQuery(() => queryClient),
      ],
    })
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('should return the number of fetching queries', async () => {
    const key = createKey()

    @Component({
      template: `<div>fetching: {{ isFetching() }}</div>`,
    })
    class Page {
      readonly query = injectQuery(() => ({
        queryKey: key,
        queryFn: () => sleep(100).then(() => 'Some data'),
      }))
      readonly isFetching = injectIsFetching()
    }

    const rendered = await render(Page)

    expect(rendered.getByText('fetching: 1')).toBeInTheDocument()
    await vi.advanceTimersByTimeAsync(101)
    rendered.fixture.detectChanges()
    expect(rendered.getByText('fetching: 0')).toBeInTheDocument()
  })

  it('should return a read-only signal', () => {
    const isFetching = TestBed.runInInjectionContext(() => injectIsFetching())

    expect(isFetching).not.toHaveProperty('set')
  })

  it('should be able to filter by queryKey', async () => {
    const key1 = createKey()
    const key2 = createKey()

    @Component({
      template: `<div>fetching: {{ isFetching() }}</div>`,
    })
    class Page {
      readonly query1 = injectQuery(() => ({
        queryKey: key1,
        queryFn: () => sleep(10).then(() => 'test1'),
      }))
      readonly query2 = injectQuery(() => ({
        queryKey: key2,
        queryFn: () => sleep(100).then(() => 'test2'),
      }))
      readonly isFetching = injectIsFetching(() => ({ queryKey: key1 }))
    }

    const rendered = await render(Page)

    await vi.advanceTimersByTimeAsync(0)
    rendered.fixture.detectChanges()
    expect(rendered.getByText('fetching: 1')).toBeInTheDocument()
    await vi.advanceTimersByTimeAsync(11)
    rendered.fixture.detectChanges()
    expect(rendered.getByText('fetching: 0')).toBeInTheDocument()
  })

  it('should support signal reads in filter predicates', async () => {
    const key = createKey()

    void queryClient.query({
      queryKey: key,
      queryFn: () => sleep(100).then(() => 'data'),
    })

    @Component({
      template: `<div>fetching: {{ isFetching() }}</div>`,
    })
    class Page {
      readonly includeQuery = input.required<boolean>()
      readonly isFetching = injectIsFetching(() => ({
        predicate: () => this.includeQuery(),
      }))
    }

    const subscribe = vi.spyOn(queryClient.getQueryCache(), 'subscribe')
    const includeQuery = signal(true)
    const rendered = await render(Page, {
      bindings: [inputBinding('includeQuery', includeQuery)],
    })

    expect(rendered.getByText('fetching: 1')).toBeInTheDocument()

    includeQuery.set(false)
    rendered.fixture.detectChanges()
    expect(subscribe).toHaveBeenCalledTimes(1)
    expect(rendered.getByText('fetching: 0')).toBeInTheDocument()
  })

  it('should ignore observer events when filters do not depend on observers', async () => {
    const key = createKey()
    const fetchPromise = queryClient.query({
      queryKey: key,
      queryFn: () => sleep(100).then(() => 'data'),
    })

    @Component({
      template: `<div>fetching: {{ isFetching() }}</div>`,
    })
    class Page {
      readonly isFetching = injectIsFetching(() => ({ queryKey: key }))
    }

    const rendered = await render(Page)

    expect(rendered.getByText('fetching: 1')).toBeInTheDocument()

    const isFetchingSpy = vi.spyOn(queryClient, 'isFetching')
    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      enabled: false,
    })
    const unsubscribe = observer.subscribe(() => {})
    observer.setOptions({ queryKey: key, enabled: false, staleTime: 1000 })
    observer.updateResult()
    unsubscribe()

    rendered.fixture.detectChanges()
    expect(isFetchingSpy).toHaveBeenCalledTimes(0)

    await vi.advanceTimersByTimeAsync(100)
    await fetchPromise
    rendered.fixture.detectChanges()
    expect(rendered.getByText('fetching: 0')).toBeInTheDocument()
  })

  it('should update on observer events when filtering by type', async () => {
    const key = createKey()

    const fetchPromise = queryClient.query({
      queryKey: key,
      queryFn: () => sleep(100).then(() => 'data'),
    })

    const filterType = signal<'all' | 'active'>('all')

    @Component({
      template: `
        <div>active: {{ active() }}</div>
        <div>inactive: {{ inactive() }}</div>
        <div>dynamic: {{ dynamic() }}</div>
      `,
    })
    class Page {
      readonly active = injectIsFetching(() => ({
        queryKey: key,
        type: 'active',
      }))
      readonly inactive = injectIsFetching(() => ({
        queryKey: key,
        type: 'inactive',
      }))
      readonly dynamic = injectIsFetching(() => ({
        queryKey: key,
        type: filterType(),
      }))
    }

    const rendered = await render(Page)

    expect(rendered.getByText('active: 0')).toBeInTheDocument()
    expect(rendered.getByText('inactive: 1')).toBeInTheDocument()
    expect(rendered.getByText('dynamic: 1')).toBeInTheDocument()

    filterType.set('active')
    rendered.fixture.detectChanges()
    expect(rendered.getByText('dynamic: 0')).toBeInTheDocument()

    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: () => sleep(100).then(() => 'data'),
    })
    const unsubscribe = observer.subscribe(() => {})
    rendered.fixture.detectChanges()
    expect(rendered.getByText('active: 1')).toBeInTheDocument()
    expect(rendered.getByText('inactive: 0')).toBeInTheDocument()
    expect(rendered.getByText('dynamic: 1')).toBeInTheDocument()

    observer.setOptions({
      queryKey: key,
      queryFn: () => sleep(100).then(() => 'data'),
      enabled: false,
    })
    rendered.fixture.detectChanges()
    expect(rendered.getByText('active: 0')).toBeInTheDocument()
    expect(rendered.getByText('inactive: 1')).toBeInTheDocument()

    observer.setOptions({
      queryKey: key,
      queryFn: () => sleep(100).then(() => 'data'),
      enabled: true,
    })
    rendered.fixture.detectChanges()
    expect(rendered.getByText('active: 1')).toBeInTheDocument()
    expect(rendered.getByText('inactive: 0')).toBeInTheDocument()

    unsubscribe()
    rendered.fixture.detectChanges()
    expect(rendered.getByText('active: 0')).toBeInTheDocument()
    expect(rendered.getByText('inactive: 1')).toBeInTheDocument()

    await vi.advanceTimersByTimeAsync(100)
    await fetchPromise
  })

  it('should update on idle-query observer events for type filters with callback-based enabled', async () => {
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

    @Component({
      template: `<div>active: {{ active() }}</div>`,
    })
    class Page {
      readonly active = injectIsFetching(() => ({
        queryKey: key,
        type: 'active',
      }))
    }

    const rendered = await render(Page)
    expect(rendered.getByText('active: 0')).toBeInTheDocument()

    const idleObserver = new QueryObserver(queryClient, {
      queryKey: idleKey,
      enabled: false,
    })
    const unsubscribeIdle = idleObserver.subscribe(() => {})
    rendered.fixture.detectChanges()
    expect(rendered.getByText('active: 1')).toBeInTheDocument()

    unsubscribeIdle()
    rendered.fixture.detectChanges()
    expect(rendered.getByText('active: 0')).toBeInTheDocument()

    unsubscribeFetching()
    await vi.advanceTimersByTimeAsync(100)
    await fetchPromise
  })

  it('should update on observer events when filtering by stale', async () => {
    const key = createKey()

    queryClient.setQueryData(key, 'initial')
    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: () => sleep(100).then(() => 'updated'),
      staleTime: 50,
    })
    const unsubscribe = observer.subscribe(() => {})
    const refetchPromise = queryClient.refetchQueries({ queryKey: key })

    @Component({
      template: `
        <div>stale: {{ stale() }}</div>
        <div>fresh: {{ fresh() }}</div>
      `,
    })
    class Page {
      readonly stale = injectIsFetching(() => ({
        queryKey: key,
        stale: true,
      }))
      readonly fresh = injectIsFetching(() => ({
        queryKey: key,
        stale: false,
      }))
    }

    const rendered = await render(Page)

    expect(rendered.getByText('stale: 0')).toBeInTheDocument()
    expect(rendered.getByText('fresh: 1')).toBeInTheDocument()

    await vi.advanceTimersByTimeAsync(52)
    rendered.fixture.detectChanges()
    expect(rendered.getByText('stale: 1')).toBeInTheDocument()
    expect(rendered.getByText('fresh: 0')).toBeInTheDocument()

    observer.setOptions({
      queryKey: key,
      queryFn: () => sleep(100).then(() => 'updated'),
      staleTime: 200,
    })
    rendered.fixture.detectChanges()
    expect(rendered.getByText('stale: 0')).toBeInTheDocument()
    expect(rendered.getByText('fresh: 1')).toBeInTheDocument()

    unsubscribe()
    await vi.advanceTimersByTimeAsync(50)
    await refetchPromise
  })

  it('should update on observer events when filtering by predicate', async () => {
    const key = createKey()
    const fetchPromise = queryClient.query({
      queryKey: key,
      queryFn: () => sleep(100).then(() => 'data'),
    })

    @Component({
      template: `<div>observed: {{ observed() }}</div>`,
    })
    class Page {
      readonly observed = injectIsFetching(() => ({
        queryKey: key,
        predicate: (query) => query.getObserversCount() > 0,
      }))
    }

    const rendered = await render(Page)

    expect(rendered.getByText('observed: 0')).toBeInTheDocument()

    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      enabled: false,
    })
    const unsubscribe = observer.subscribe(() => {})
    rendered.fixture.detectChanges()
    expect(rendered.getByText('observed: 1')).toBeInTheDocument()

    unsubscribe()
    rendered.fixture.detectChanges()
    expect(rendered.getByText('observed: 0')).toBeInTheDocument()

    await vi.advanceTimersByTimeAsync(100)
    await fetchPromise
  })

  it('should update on idle-query observer events for cross-query predicates', async () => {
    const key = createKey()
    const idleKey = createKey()

    queryClient.setQueryData(idleKey, 'idle')
    const idleQuery = queryClient.getQueryCache().find({ queryKey: idleKey })!
    const fetchPromise = queryClient.query({
      queryKey: key,
      queryFn: () => sleep(100).then(() => 'data'),
    })

    @Component({
      template: `<div>observed: {{ observed() }}</div>`,
    })
    class Page {
      readonly observed = injectIsFetching(() => ({
        queryKey: key,
        predicate: () => idleQuery.getObserversCount() > 0,
      }))
    }

    const rendered = await render(Page)
    expect(rendered.getByText('observed: 0')).toBeInTheDocument()

    const idleObserver = new QueryObserver(queryClient, {
      queryKey: idleKey,
      enabled: false,
    })
    const unsubscribeIdle = idleObserver.subscribe(() => {})
    rendered.fixture.detectChanges()
    expect(rendered.getByText('observed: 1')).toBeInTheDocument()

    unsubscribeIdle()
    rendered.fixture.detectChanges()
    expect(rendered.getByText('observed: 0')).toBeInTheDocument()

    await vi.advanceTimersByTimeAsync(100)
    await fetchPromise
  })

  describe('injection context', () => {
    it('should throw NG0203 with descriptive error outside injection context', () => {
      expect(() => {
        injectIsFetching()
      }).toThrow(/NG0203(.*?)injectIsFetching/)
    })
  })
})
