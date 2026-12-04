import { Component, input, inputBinding, signal } from '@angular/core'
import { TestBed } from '@angular/core/testing'
import { createKey, sleep } from '@tanstack/query-test-utils'
import { render } from '@testing-library/angular'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  MutationObserver,
  QueryClient,
  injectIsMutating,
  injectMutation,
  provideTanStackQuery,
} from '..'
import { provideAngularQueryChangeDetection } from './test-utils'

describe('injectIsMutating', () => {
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

  it('should properly return isMutating state', async () => {
    const key = createKey()

    @Component({
      template: `<div>mutating: {{ isMutating() }}</div>`,
    })
    class Page {
      readonly mutation = injectMutation(() => ({
        mutationKey: key,
        mutationFn: (params: { par1: string }) => sleep(10).then(() => params),
      }))
      readonly isMutating = injectIsMutating()
    }

    const rendered = await render(Page)

    expect(rendered.getByText('mutating: 0')).toBeInTheDocument()

    rendered.fixture.componentInstance.mutation.mutate({ par1: 'par1' })
    await vi.advanceTimersByTimeAsync(0)
    rendered.fixture.detectChanges()
    expect(rendered.getByText('mutating: 1')).toBeInTheDocument()
    await vi.advanceTimersByTimeAsync(11)
    rendered.fixture.detectChanges()
    expect(rendered.getByText('mutating: 0')).toBeInTheDocument()
  })

  it('should be able to filter by mutationKey', async () => {
    const key1 = createKey()
    const key2 = createKey()

    @Component({
      template: `<div>mutating: {{ isMutating() }}</div>`,
    })
    class Page {
      readonly mutation1 = injectMutation(() => ({
        mutationKey: key1,
        mutationFn: () => sleep(10).then(() => 'data1'),
      }))
      readonly mutation2 = injectMutation(() => ({
        mutationKey: key2,
        mutationFn: () => sleep(100).then(() => 'data2'),
      }))
      readonly isMutating = injectIsMutating(() => ({ mutationKey: key1 }))
    }

    const rendered = await render(Page)

    rendered.fixture.componentInstance.mutation1.mutate()
    rendered.fixture.componentInstance.mutation2.mutate()
    await vi.advanceTimersByTimeAsync(0)
    rendered.fixture.detectChanges()
    expect(rendered.getByText('mutating: 1')).toBeInTheDocument()
    await vi.advanceTimersByTimeAsync(11)
    rendered.fixture.detectChanges()
    expect(rendered.getByText('mutating: 0')).toBeInTheDocument()
  })

  it('should support signal reads in filter predicates', async () => {
    const mutation = queryClient.getMutationCache().build(queryClient, {
      mutationFn: () => sleep(100).then(() => 'data'),
    })
    void mutation.execute(undefined)

    @Component({
      template: `<div>mutating: {{ isMutating() }}</div>`,
    })
    class Page {
      readonly includeMutation = input.required<boolean>()
      readonly isMutating = injectIsMutating(() => ({
        predicate: () => this.includeMutation(),
      }))
    }

    const subscribe = vi.spyOn(queryClient.getMutationCache(), 'subscribe')
    const includeMutation = signal(true)
    const rendered = await render(Page, {
      bindings: [inputBinding('includeMutation', includeMutation)],
    })

    expect(rendered.getByText('mutating: 1')).toBeInTheDocument()

    includeMutation.set(false)
    rendered.fixture.detectChanges()
    expect(subscribe).toHaveBeenCalledTimes(1)
    expect(rendered.getByText('mutating: 0')).toBeInTheDocument()
  })

  describe('injection context', () => {
    it('should throw NG0203 with descriptive error outside injection context', () => {
      expect(() => {
        injectIsMutating()
      }).toThrow(/NG0203(.*?)injectIsMutating/)
    })
  })

  it('should ignore observer-only mutation cache events', async () => {
    const key = createKey()
    const cache = queryClient.getMutationCache()
    const mutation = cache.build(queryClient, {
      mutationKey: key,
      gcTime: Infinity,
      mutationFn: () => sleep(10).then(() => 'done'),
    })

    const isMutating = TestBed.runInInjectionContext(() =>
      injectIsMutating(() => ({ mutationKey: key })),
    )

    TestBed.flushEffects()
    expect(isMutating()).toBe(0)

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

    expect(isMutating()).toBe(0)
    expect(isMutatingSpy).not.toHaveBeenCalled()

    const promise = mutation.execute(undefined)
    expect(isMutating()).toBe(1)
    await vi.advanceTimersByTimeAsync(10)
    await promise
    expect(isMutating()).toBe(0)
  })

  it('should update predicate filter when pending mutation observer options change', async () => {
    const key = createKey()
    const mutationFn = () => sleep(10).then(() => 'done')

    const isMutating = TestBed.runInInjectionContext(() =>
      injectIsMutating(() => ({
        mutationKey: key,
        predicate: (m) => m.options.meta?.visible === true,
      })),
    )

    TestBed.flushEffects()
    expect(isMutating()).toBe(0)

    const observer = new MutationObserver(queryClient, {
      mutationKey: key,
      meta: { visible: false },
      gcTime: Infinity,
      mutationFn,
    })
    const unsubscribe = observer.subscribe(() => undefined)
    const promise = observer.mutate(undefined)

    expect(isMutating()).toBe(0)

    observer.setOptions({
      mutationKey: key,
      meta: { visible: true },
      gcTime: Infinity,
      mutationFn,
    })

    expect(isMutating()).toBe(1)

    await vi.advanceTimersByTimeAsync(10)
    await promise
    expect(isMutating()).toBe(0)

    unsubscribe()
  })
})
