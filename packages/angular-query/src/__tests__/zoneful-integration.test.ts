// cspell:ignore zoneful
import {
  ApplicationRef,
  Component,
  NgZone,
  provideZoneChangeDetection,
  signal,
} from '@angular/core'
import { TestBed } from '@angular/core/testing'
import {
  findCachedQuery,
  getQueryCache,
  getQueryObserverCount,
  setQueryData,
} from '@tanstack/query-core'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  QueryClient,
  injectMutation,
  injectQueries,
  injectQuery,
  provideTanStackQuery,
  skipToken,
} from '..'
import { provideIsRestoring } from '../internal'

/**
 * These tests deliberately provide Angular's zone-based scheduler directly.
 * They are run by vitest.zoneful.config.ts, whose setup also loads the Zone.js
 * testing patches. Keeping this small integration set separate avoids making
 * every signal assertion in the zoneless suite depend on Zone.js scheduling.
 */
describe('Zone.js notification integration', () => {
  let queryClient: QueryClient

  beforeEach(() => {
    queryClient = new QueryClient()
    TestBed.configureTestingModule({
      providers: [
        provideZoneChangeDetection(),
        provideTanStackQuery(() => queryClient),
      ],
    })
  })

  afterEach(() => {
    TestBed.resetTestingModule()
  })

  it('should keep an injectQuery signal current after its subscription commits', () => {
    const key = ['zoneful-query']
    const query = TestBed.runInInjectionContext(() =>
      injectQuery(() => ({
        queryKey: key,
        queryFn: skipToken,
      })),
    )

    expect(query.data()).toBeUndefined()
    TestBed.tick()
    setQueryData(queryClient, key, 'updated')

    expect(query.data()).toBe('updated')
  })

  it('should keep injectQueries current after its subscription commits', () => {
    const key = ['zoneful-queries']
    const queries = TestBed.runInInjectionContext(() =>
      injectQueries(() => ({
        queries: [{ queryKey: key, queryFn: skipToken }],
      })),
    )

    expect(queries()[0].data()).toBeUndefined()
    TestBed.tick()
    setQueryData(queryClient, key, 'updated')

    expect(queries()[0].data()).toBe('updated')
  })

  it('should make committed query notifications visible inside mutation onMutate', async () => {
    const key = ['zoneful-optimistic']
    const query = TestBed.runInInjectionContext(() =>
      injectQuery(() => ({
        queryKey: key,
        queryFn: skipToken,
      })),
    )
    const seenInOnMutate: Array<string | undefined> = []
    const mutation = TestBed.runInInjectionContext(() =>
      injectMutation(() => ({
        mutationKey: ['zoneful-mutation'],
        mutationFn: async () => 'server',
        onMutate: () => {
          setQueryData(queryClient, key, 'optimistic')
          seenInOnMutate.push(query.data() as string | undefined)
        },
      })),
    )

    query.data()
    TestBed.tick()
    await mutation.mutateAsync()

    expect(seenInOnMutate).toStrictEqual(['optimistic'])
  })

  it('should use the latest options when restoration ends in the same Zone.js turn', async () => {
    const isRestoring = signal(true)
    const key = signal('old')
    const queriedKeys: Array<string> = []

    TestBed.resetTestingModule()
    TestBed.configureTestingModule({
      providers: [
        provideZoneChangeDetection(),
        provideTanStackQuery(() => queryClient),
        provideIsRestoring(() => isRestoring.asReadonly()),
      ],
    })

    const query = TestBed.runInInjectionContext(() =>
      injectQuery(() => ({
        queryKey: ['zoneful-restoration', key()],
        queryFn: ({ queryKey }) => {
          const currentKey = queryKey[1] as string
          queriedKeys.push(currentKey)
          return Promise.resolve(currentKey)
        },
      })),
    )

    expect(query.status()).toBe('pending')
    key.set('new')
    isRestoring.set(false)
    TestBed.tick()
    await TestBed.inject(ApplicationRef).whenStable()

    expect(queriedKeys).toStrictEqual(['new'])
    expect(query.data()).toBe('new')
    expect(
      getQueryObserverCount(
        findCachedQuery(getQueryCache(queryClient), {
          queryKey: ['zoneful-restoration', 'new'],
        })!,
      ),
    ).toBe(1)
  })

  it('should complete dependent queries before application stability without manual effect flushing', async () => {
    @Component({ template: '{{ second.data() }}' })
    class Page {
      first = injectQuery(() => ({
        queryKey: ['zoneful-dependency-first'],
        queryFn: async () => 'ready',
      }))
      second = injectQuery(() => ({
        queryKey: ['zoneful-dependency-second'],
        enabled: this.first.isSuccess(),
        queryFn: async () => 'dependent data',
      }))
    }

    const fixture = TestBed.createComponent(Page)
    fixture.autoDetectChanges()
    await TestBed.inject(ApplicationRef).whenStable()
    expect(fixture.componentInstance.second.data()).toBe('dependent data')
  })

  it('should render outside-zone query, multi-query and mutation notifications automatically', async () => {
    @Component({
      template:
        '{{ query.data() }} / {{ queries()[0].data() }} / {{ mutation.status() }}',
    })
    class Page {
      query = injectQuery(() => ({
        queryKey: ['outside-single'],
        queryFn: skipToken,
      }))
      queries = injectQueries(() => ({
        queries: [{ queryKey: ['outside-multiple'], queryFn: skipToken }],
      }))
      mutation = injectMutation(() => ({ mutationFn: async () => 'done' }))
    }
    const fixture = TestBed.createComponent(Page)
    fixture.autoDetectChanges()
    await fixture.whenStable()
    const zone = TestBed.inject(NgZone)
    const promise = zone.runOutsideAngular(() => {
      setQueryData(queryClient, ['outside-single'], 'single')
      setQueryData(queryClient, ['outside-multiple'], 'multiple')
      return fixture.componentInstance.mutation.mutateAsync()
    })
    await promise
    await fixture.whenStable()
    expect(fixture.nativeElement.textContent).toBe(
      'single / multiple / success',
    )
  })
})
