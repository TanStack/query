import {
  ApplicationRef,
  ChangeDetectionStrategy,
  Component,
  VERSION,
  effect,
  input,
  signal,
} from '@angular/core'
import { TestBed } from '@angular/core/testing'
import {
  clearQueryClient,
  getQueryData,
  setQueryData,
} from '@tanstack/query-core'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  QueryClient,
  injectMutation,
  injectQuery,
  provideTanStackQuery,
  skipToken,
} from '..'
import { provideAngularQueryChangeDetection } from './test-utils'

// Reproductions transcribed from TanStack/query issues. Use real promises and
// Angular stability, without notification-scheduler overrides or timer flushes.
describe('upstream Angular issue reproductions', () => {
  let client: QueryClient

  beforeEach(() => {
    vi.useRealTimers()
    if (
      process.env.ANGULAR_ISSUE_VERSION &&
      VERSION.full !== process.env.ANGULAR_ISSUE_VERSION
    ) {
      throw new Error(`Unexpected Angular runtime: ${VERSION.full}`)
    }
    client = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: Infinity } },
    })
    TestBed.configureTestingModule({
      providers: [
        provideAngularQueryChangeDetection(),
        provideTanStackQuery(() => client),
      ],
    })
  })

  afterEach(() => {
    TestBed.resetTestingModule()
    clearQueryClient(client)
  })

  it('should not prevent whenStable from seeing success when a template reads a signal (#9910)', async () => {
    @Component({ template: '{{ query.isSuccess() }}' })
    class App {
      query = injectQuery(() => ({
        queryKey: ['9910'],
        queryFn: () => Promise.resolve([1, 2, 3, 4, 5]),
      }))
    }
    const fixture = TestBed.createComponent(App)
    fixture.autoDetectChanges()
    await fixture.whenStable()
    fixture.detectChanges()
    expect(fixture.componentInstance.query.isSuccess()).toBe(true)
    expect(fixture.componentInstance.query.data()).toStrictEqual([
      1, 2, 3, 4, 5,
    ])
    expect(fixture.nativeElement.textContent).toBe('true')
  })

  it('should populate a class-field data alias after whenStable (#10046)', async () => {
    @Component({ template: '{{ data() }}' })
    class App {
      query = injectQuery(() => ({
        queryKey: ['10046'],
        queryFn: () => Promise.resolve('loaded'),
      }))
      data = this.query.data
    }
    const fixture = TestBed.createComponent(App)
    fixture.autoDetectChanges()
    await fixture.whenStable()
    fixture.detectChanges()
    expect(fixture.componentInstance.data()).toBe('loaded')
    expect(fixture.nativeElement.textContent).toBe('loaded')
  })

  it.each(['TestBed', 'Testing Library'] as const)(
    'should update component state from an isSuccess effect using %s (#9981)',
    async (runner) => {
      @Component({
        template: '{{ value }}',
        changeDetection: ChangeDetectionStrategy.OnPush,
      })
      class App {
        value = 42
        query = injectQuery(() => ({
          queryKey: ['9981'],
          queryFn: () => Promise.resolve([30, 40, 50]),
        }))
        constructor() {
          effect(() => {
            if (this.query.isSuccess()) this.value = 9999
          })
        }
      }
      const fixture =
        runner === 'TestBed'
          ? TestBed.createComponent(App)
          : (await (await import('@testing-library/angular')).render(App))
              .fixture
      fixture.autoDetectChanges()
      await fixture.whenStable()
      fixture.detectChanges()
      expect(fixture.componentInstance.value).toBe(9999)
    },
  )

  it('should not read an unset required input when taking a data alias (#7488)', async () => {
    const optionsRead = vi.fn<() => void>()
    @Component({ template: '{{ data() }}' })
    class App {
      name = input.required<string>()
      data = injectQuery(() => {
        optionsRead()
        return {
          queryKey: ['7488', this.name()],
          queryFn: () => Promise.resolve(this.name()),
        }
      }).data
    }
    const fixture = TestBed.createComponent(App)
    expect(optionsRead).not.toHaveBeenCalled()
    fixture.componentRef.setInput('name', 'ready')
    fixture.autoDetectChanges()
    await fixture.whenStable()
    expect(fixture.componentInstance.data()).toBe('ready')
    expect(optionsRead).toHaveBeenCalledTimes(1)
  })

  it.each(['constructor', 'ngOnInit', 'ngAfterContentInit'] as const)(
    'should expose pending from %s immediately after mutate (#9020)',
    async (phase) => {
      let finish!: (value: string) => void
      const request = new Promise<string>((resolve) => {
        finish = resolve
      })
      @Component({ template: '{{ mutation.status() }}' })
      class App {
        immediate = ''
        mutation = injectMutation(() => ({ mutationFn: () => request }))
        constructor() {
          if (phase === 'constructor') this.start()
        }
        ngOnInit() {
          if (phase === 'ngOnInit') this.start()
        }
        ngAfterContentInit() {
          if (phase === 'ngAfterContentInit') this.start()
        }
        start() {
          this.mutation.mutate()
          this.immediate = this.mutation.status()
        }
      }
      const fixture = TestBed.createComponent(App)
      fixture.detectChanges()
      expect(fixture.componentInstance.immediate).toBe('pending')
      expect(fixture.nativeElement.textContent).toBe('pending')
      finish('done')
      await fixture.whenStable()
      expect(fixture.componentInstance.mutation.data()).toBe('done')
    },
  )

  it('should wait in whenStable for a just-triggered fire-and-forget mutation (#11176)', async () => {
    const app = TestBed.inject(ApplicationRef)
    const mutation = TestBed.runInInjectionContext(() =>
      injectMutation(() => ({
        mutationFn: (value: string) =>
          new Promise<string>((resolve) => {
            setTimeout(() => resolve(value), 5)
          }),
      })),
    )
    TestBed.tick()
    mutation.mutate('mutated')
    await app.whenStable()
    expect(mutation.status()).toBe('success')
    expect(mutation.data()).toBe('mutated')
  })

  it.each([false, true])(
    'should not let a newer mutation settling release an older invocation (reset=%s) (#11176)',
    async (reset) => {
      let finish!: () => void
      const first = new Promise<void>((resolve) => {
        finish = resolve
      })
      const mutation = TestBed.runInInjectionContext(() =>
        injectMutation(() => ({
          mutationFn: (request: Promise<void>) => request,
        })),
      )
      TestBed.tick()
      mutation.mutate(first)
      // oxlint-disable-next-line vitest-js/no-conditional-in-test -- The parameter selects setup/actions; every case runs the assertions.
      if (reset) mutation.reset()
      const second = mutation.mutateAsync(Promise.resolve())
      let stable = false
      const settled = TestBed.inject(ApplicationRef)
        .whenStable()
        .then(() => {
          stable = true
        })
      await second
      expect(stable).toBe(false)
      finish()
      await settled
      expect(stable).toBe(true)
    },
  )

  it('should expose optimistic data in the same turn and render when saving an edit (#9735)', async () => {
    const snapshots: Array<string | undefined> = []
    @Component({
      template: '@if (!editing()) { <output>{{ query.data() }}</output> }',
      changeDetection: ChangeDetectionStrategy.OnPush,
    })
    class App {
      editing = signal(true)
      query = injectQuery(() => ({
        queryKey: ['9735'],
        queryFn: () => Promise.resolve('old title'),
        initialData: 'old title',
        staleTime: Infinity,
      }))
      mutation = injectMutation(() => ({
        mutationFn: async (title: string) => title,
        onMutate: (title: string) => {
          setQueryData(client, ['9735'], title)
          snapshots.push(this.query.data())
        },
      }))
      save() {
        this.mutation.mutate('new title')
        this.editing.set(false)
        snapshots.push(this.query.data())
      }
    }
    const fixture = TestBed.createComponent(App)
    fixture.detectChanges()
    fixture.componentInstance.save()
    expect(snapshots).toStrictEqual(['new title', 'new title'])
    expect(getQueryData(client, ['9735'])).toBe('new title')
    fixture.detectChanges()
    expect(fixture.nativeElement.textContent).toBe('new title')
    await fixture.whenStable()
  })

  it('should update data immediately when changing to another cached key (#6567)', () => {
    setQueryData(client, ['6567', 'a'], 'A')
    setQueryData(client, ['6567', 'b'], 'B')
    const key = signal('a')
    const query = TestBed.runInInjectionContext(() =>
      injectQuery(() => ({
        queryKey: ['6567', key()],
        queryFn: skipToken,
      })),
    )
    expect(query.data()).toBe('A')
    TestBed.tick()
    key.set('b')
    expect(query.data()).toBe('B')
  })

  it('should settle when enabling a fresh cached query and immediately refetching (#6771)', async () => {
    setQueryData(client, ['6771'], 'cached')
    const enabled = signal(false)
    const query = TestBed.runInInjectionContext(() =>
      injectQuery(() => ({
        queryKey: ['6771'],
        enabled: enabled(),
        staleTime: Infinity,
        queryFn: () => Promise.resolve('updated'),
      })),
    )
    TestBed.tick()
    enabled.set(true)
    await query.refetch()
    await TestBed.inject(ApplicationRef).whenStable()
    expect(query.data()).toBe('updated')
    expect(query.isRefetching()).toBe(false)
  })
})
