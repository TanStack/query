import {
  Component,
  EnvironmentInjector,
  PLATFORM_ID,
  TransferState,
  createEnvironmentInjector,
  effect,
  inject,
  makeStateKey,
  provideEnvironmentInitializer,
} from '@angular/core'
import { TestBed } from '@angular/core/testing'
import { createKey, sleep } from '@tanstack/query-test-utils'
import { render } from '@testing-library/angular'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  QueryClient,
  dehydrate,
  injectQuery,
  noop,
  provideTanStackQuery,
  withHydrationKey,
  withNoQueryHydration,
} from '..'
import { INTERNAL_TANSTACK_QUERY_HYDRATION_STATE_KEY } from '../hydration-state-key'
import { provideAngularQueryChangeDetection } from './test-utils'
import type { DehydratedState } from '@tanstack/query-core'

describe('TransferState', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.useRealTimers()
  })

  describe('TransferState hydration (client)', () => {
    it('should hydrate from the default key in the browser', async () => {
      const key = createKey()
      const sourceClient = new QueryClient()
      sourceClient.setQueryData(key, 'from-server')
      const dehydrated = dehydrate(sourceClient)
      const appClient = new QueryClient()

      @Component({
        template: `<div>{{ state.data() ?? '' }}</div>`,
      })
      class Page {
        state = injectQuery(() => ({
          queryKey: key,
          queryFn: () => sleep(10).then(() => 'from-client'),
        }))
      }

      const rendered = await render(Page, {
        providers: [
          provideAngularQueryChangeDetection(),
          provideEnvironmentInitializer(() => {
            inject(TransferState).set(
              INTERNAL_TANSTACK_QUERY_HYDRATION_STATE_KEY,
              dehydrated,
            )
          }),
          provideTanStackQuery(() => appClient),
        ],
      })

      rendered.fixture.detectChanges()
      expect(rendered.getByText('from-server')).toBeInTheDocument()
      expect(
        rendered.fixture.debugElement.injector
          .get(TransferState)
          .get(INTERNAL_TANSTACK_QUERY_HYDRATION_STATE_KEY, null),
      ).toBeNull()
    })

    it('should hydrate from a custom key in the browser', async () => {
      const customKeyName = 'tanstack-test-custom-hydration'
      const customKey = makeStateKey<DehydratedState>(customKeyName)
      const key = createKey()
      const sourceClient = new QueryClient()
      sourceClient.setQueryData(key, 'from-custom-key')
      const dehydrated = dehydrate(sourceClient)
      const appClient = new QueryClient()

      @Component({
        template: `<div>{{ state.data() ?? '' }}</div>`,
      })
      class Page {
        state = injectQuery(() => ({
          queryKey: key,
          staleTime: Infinity,
          queryFn: () => Promise.resolve('from-client'),
        }))
      }

      const rendered = await render(Page, {
        providers: [
          provideAngularQueryChangeDetection(),
          provideEnvironmentInitializer(() => {
            inject(TransferState).set(customKey, dehydrated)
          }),
          provideTanStackQuery(
            () => appClient,
            withHydrationKey(customKeyName),
          ),
        ],
      })

      rendered.fixture.detectChanges()
      expect(rendered.getByText('from-custom-key')).toBeInTheDocument()
      expect(
        rendered.fixture.debugElement.injector
          .get(TransferState)
          .get(customKey, null),
      ).toBeNull()
    })

    it('should not re-fetch in the browser when hydrated state is fresh', async () => {
      const key = createKey()
      const sourceClient = new QueryClient()
      sourceClient.setQueryData(key, 'cached')
      const dehydrated = dehydrate(sourceClient)
      const appClient = new QueryClient()
      let queryFnCalls = 0

      @Component({
        template: `<div>{{ state.data() ?? '' }}</div>`,
      })
      class Page {
        state = injectQuery(() => ({
          queryKey: key,
          staleTime: Infinity,
          queryFn: () => {
            queryFnCalls++
            return sleep(10).then(() => 'should-not-run')
          },
        }))

        _ = effect(() => {
          void this.state.data()
        })
      }

      await render(Page, {
        providers: [
          provideAngularQueryChangeDetection(),
          provideEnvironmentInitializer(() => {
            inject(TransferState).set(
              INTERNAL_TANSTACK_QUERY_HYDRATION_STATE_KEY,
              dehydrated,
            )
          }),
          provideTanStackQuery(() => appClient),
        ],
      })

      await vi.advanceTimersByTimeAsync(100)
      expect(queryFnCalls).toBe(0)
    })

    it('should disable browser hydration with withNoQueryHydration', async () => {
      const key = createKey()
      const sourceClient = new QueryClient()
      sourceClient.setQueryData(key, 'from-server')
      const dehydrated = dehydrate(sourceClient)
      const appClient = new QueryClient()

      @Component({
        template: `<div>{{ state.data() ?? '' }}</div>`,
      })
      class Page {
        state = injectQuery(() => ({
          queryKey: key,
          queryFn: () => sleep(10).then(() => 'from-client'),
        }))
      }

      const rendered = await render(Page, {
        providers: [
          provideAngularQueryChangeDetection(),
          provideEnvironmentInitializer(() => {
            inject(TransferState).set(
              INTERNAL_TANSTACK_QUERY_HYDRATION_STATE_KEY,
              dehydrated,
            )
          }),
          provideTanStackQuery(() => appClient, withNoQueryHydration()),
        ],
      })

      rendered.fixture.detectChanges()
      await vi.advanceTimersByTimeAsync(10)
      rendered.fixture.detectChanges()

      expect(rendered.getByText('from-client')).toBeInTheDocument()
      expect(
        rendered.fixture.debugElement.injector
          .get(TransferState)
          .get(INTERNAL_TANSTACK_QUERY_HYDRATION_STATE_KEY, null),
      ).toStrictEqual(dehydrated)
    })
  })

  describe('TransferState dehydration (server)', () => {
    function createQueryInjector(
      queryClient: QueryClient,
      platformId: 'server' | 'browser',
      ...features: Array<Parameters<typeof provideTanStackQuery>[1]>
    ) {
      TestBed.configureTestingModule({
        providers: [
          provideAngularQueryChangeDetection(),
          { provide: PLATFORM_ID, useValue: platformId },
        ],
      })

      return createEnvironmentInjector(
        [provideTanStackQuery(() => queryClient, ...features)],
        TestBed.inject(EnvironmentInjector),
      )
    }

    it('should serialize dehydrated queries on TransferState.toJson on the server', async () => {
      const key = createKey()
      const queryClient = new QueryClient()
      const injector = createQueryInjector(queryClient, 'server')

      void queryClient
        .query({
          queryKey: key,
          queryFn: () => Promise.resolve('ssr-data'),
        })
        .catch(noop)
      await vi.advanceTimersByTimeAsync(0)

      injector.get(TransferState).toJson()

      const stored = injector
        .get(TransferState)
        .get(INTERNAL_TANSTACK_QUERY_HYDRATION_STATE_KEY, null)
      expect(stored).not.toBeNull()
      expect(stored!.queries).toHaveLength(1)
      expect(stored!.queries[0]?.queryKey).toStrictEqual(key)
    })

    it('should not write server dehydration state on the browser platform', async () => {
      const key = createKey()
      const queryClient = new QueryClient()
      const injector = createQueryInjector(queryClient, 'browser')

      void queryClient
        .query({
          queryKey: key,
          queryFn: () => Promise.resolve('data'),
        })
        .catch(noop)
      await vi.advanceTimersByTimeAsync(0)

      injector.get(TransferState).toJson()

      expect(
        injector
          .get(TransferState)
          .get(INTERNAL_TANSTACK_QUERY_HYDRATION_STATE_KEY, null),
      ).toBeNull()
    })

    it('should disable server dehydration with withNoQueryHydration', async () => {
      const key = createKey()
      const queryClient = new QueryClient()
      const injector = createQueryInjector(
        queryClient,
        'server',
        withNoQueryHydration(),
      )

      void queryClient
        .query({
          queryKey: key,
          queryFn: () => Promise.resolve('data'),
        })
        .catch(noop)
      await vi.advanceTimersByTimeAsync(0)

      injector.get(TransferState).toJson()

      expect(
        injector
          .get(TransferState)
          .get(INTERNAL_TANSTACK_QUERY_HYDRATION_STATE_KEY, null),
      ).toBeNull()
    })

    it('should allow multiple query clients to use distinct hydration keys', async () => {
      const keyA = createKey()
      const keyB = createKey()
      const clientA = new QueryClient()
      const clientB = new QueryClient()

      TestBed.configureTestingModule({
        providers: [
          provideAngularQueryChangeDetection(),
          { provide: PLATFORM_ID, useValue: 'server' },
        ],
      })

      createEnvironmentInjector(
        [provideTanStackQuery(() => clientA, withHydrationKey('client-a'))],
        TestBed.inject(EnvironmentInjector),
      )
      createEnvironmentInjector(
        [provideTanStackQuery(() => clientB, withHydrationKey('client-b'))],
        TestBed.inject(EnvironmentInjector),
      )

      clientA.setQueryData(keyA, 'a')
      clientB.setQueryData(keyB, 'b')

      const transferState = TestBed.inject(TransferState)
      transferState.toJson()

      expect(
        transferState.get(makeStateKey<DehydratedState>('client-a'), null)
          ?.queries[0]?.queryKey,
      ).toStrictEqual(keyA)
      expect(
        transferState.get(makeStateKey<DehydratedState>('client-b'), null)
          ?.queries[0]?.queryKey,
      ).toStrictEqual(keyB)
    })
  })
})
