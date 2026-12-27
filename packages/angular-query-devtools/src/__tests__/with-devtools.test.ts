import {
  ApplicationRef,
  ENVIRONMENT_INITIALIZER,
  EnvironmentInjector,
  InjectionToken,
  PLATFORM_ID,
  createEnvironmentInjector,
  inject,
  isDevMode,
  provideZonelessChangeDetection,
  signal,
} from '@angular/core'
import { TestBed } from '@angular/core/testing'
import { QueryClient, provideTanStackQuery } from '@tanstack/angular-query'
import { getQueryFeatureProviders } from '@tanstack/angular-query/internal'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { withDevtools } from '../index'
import type { WritableSignal } from '@angular/core'
import type {
  DevtoolsButtonPosition,
  DevtoolsErrorType,
  DevtoolsPosition,
  TanstackQueryDevtools,
  Theme,
} from '@tanstack/query-devtools'
import type { DevtoolsOptions } from '../types'

const { mockDevtoolsInstance, mockTanstackQueryDevtools } = vi.hoisted(() => {
  const instance = {
    mount: vi.fn<TanstackQueryDevtools['mount']>(),
    unmount: vi.fn<TanstackQueryDevtools['unmount']>(),
    setClient: vi.fn<TanstackQueryDevtools['setClient']>(),
    setPosition: vi.fn<TanstackQueryDevtools['setPosition']>(),
    setErrorTypes: vi.fn<TanstackQueryDevtools['setErrorTypes']>(),
    setButtonPosition: vi.fn<TanstackQueryDevtools['setButtonPosition']>(),
    setInitialIsOpen: vi.fn<TanstackQueryDevtools['setInitialIsOpen']>(),
    setTheme: vi.fn<TanstackQueryDevtools['setTheme']>(),
  }

  return {
    mockDevtoolsInstance: instance,
    mockTanstackQueryDevtools: vi.fn<() => typeof instance>(
      function MockTanstackQueryDevtools() {
        return instance
      },
    ),
  }
})

// oxlint-disable-next-line vitest/prefer-import-in-mock -- The mock cannot implement the devtools class's private fields.
vi.mock('@tanstack/query-devtools', () => ({
  TanstackQueryDevtools: mockTanstackQueryDevtools,
}))

vi.mock(import('@angular/core'), async () => {
  const actual = await vi.importActual('@angular/core')
  return {
    ...actual,
    isDevMode: vi.fn<() => boolean>(),
  }
})

const mockIsDevMode = vi.mocked(isDevMode)

describe('withDevtools feature', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => {
    vi.restoreAllMocks()
    TestBed.resetTestingModule()
  })

  it.each([
    {
      description: 'should load devtools in development mode',
      isDevMode: true,
      expectedCalled: true,
    },
    {
      description: 'should not load devtools in production mode',
      isDevMode: false,
      expectedCalled: false,
    },
    {
      description: `should load devtools in development mode when 'loadDevtools' is set to 'auto'`,
      isDevMode: true,
      loadDevtools: 'auto',
      expectedCalled: true,
    },
    {
      description: `should not load devtools in production mode when 'loadDevtools' is set to 'auto'`,
      isDevMode: false,
      loadDevtools: 'auto',
      expectedCalled: false,
    },
    {
      description:
        "should load devtools in development mode when 'loadDevtools' is set to true",
      isDevMode: true,
      loadDevtools: true,
      expectedCalled: true,
    },
    {
      description:
        "should load devtools in production mode when 'loadDevtools' is set to true",
      isDevMode: false,
      loadDevtools: true,
      expectedCalled: true,
    },
    {
      description:
        "should not load devtools in development mode when 'loadDevtools' is set to false",
      isDevMode: true,
      loadDevtools: false,
      expectedCalled: false,
    },
    {
      description:
        "should not load devtools in production mode when 'loadDevtools' is set to false",
      isDevMode: false,
      loadDevtools: false,
      expectedCalled: false,
    },
  ])(
    '$description',
    async ({ isDevMode: isDevModeValue, loadDevtools, expectedCalled }) => {
      mockIsDevMode.mockReturnValue(isDevModeValue)

      const providers = [
        provideZonelessChangeDetection(),
        provideTanStackQuery(
          () => new QueryClient(),
          loadDevtools !== undefined
            ? withDevtools(
                () =>
                  ({
                    loadDevtools,
                  }) as DevtoolsOptions,
              )
            : withDevtools(),
        ),
      ]

      TestBed.configureTestingModule({
        providers,
      })

      TestBed.inject(ENVIRONMENT_INITIALIZER)
      expect(mockTanstackQueryDevtools).toHaveBeenCalledTimes(1)

      await TestBed.inject(ApplicationRef).whenStable()

      expect(mockDevtoolsInstance.mount).toHaveBeenCalledTimes(
        expectedCalled ? 1 : 0,
      )
    },
  )

  it("should throw 'No QueryClient found' when 'loadDevtools' is 'true' and no 'QueryClient' is provided", () => {
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        getQueryFeatureProviders(
          withDevtools(() => ({
            loadDevtools: true,
          })),
        ),
      ],
    })

    expect(() => TestBed.inject(ENVIRONMENT_INITIALIZER)).toThrow(
      'No QueryClient found',
    )
    expect(mockTanstackQueryDevtools).not.toHaveBeenCalled()
  })

  it('should not continue loading devtools after injector is destroyed', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideTanStackQuery(
          () => new QueryClient(),
          withDevtools(() => ({
            loadDevtools: true,
          })),
        ),
      ],
    })

    const app = TestBed.inject(ApplicationRef)
    TestBed.inject(ENVIRONMENT_INITIALIZER)
    const stable = app.whenStable()
    // Destroys injector
    TestBed.resetTestingModule()
    await stable

    expect(mockTanstackQueryDevtools).toHaveBeenCalledTimes(1)
    expect(mockDevtoolsInstance.mount).not.toHaveBeenCalled()
  })

  it('should not create devtools again when already provided', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideTanStackQuery(
          () => new QueryClient(),
          withDevtools(() => ({
            loadDevtools: true,
          })),
        ),
      ],
    })

    TestBed.inject(ENVIRONMENT_INITIALIZER)
    await TestBed.inject(ApplicationRef).whenStable()

    expect(mockTanstackQueryDevtools).toHaveBeenCalledTimes(1)

    const injector = TestBed.inject(EnvironmentInjector)

    createEnvironmentInjector(
      [
        getQueryFeatureProviders(
          withDevtools(() => ({
            loadDevtools: true,
          })),
        ),
      ],
      injector,
    )

    TestBed.inject(ENVIRONMENT_INITIALIZER)
    await TestBed.inject(ApplicationRef).whenStable()

    expect(mockTanstackQueryDevtools).toHaveBeenCalledTimes(1)
  })

  it('should not load devtools if platform is not browser', async () => {
    TestBed.configureTestingModule({
      providers: [
        {
          provide: PLATFORM_ID,
          useValue: 'server',
        },
        provideZonelessChangeDetection(),
        provideTanStackQuery(
          () => new QueryClient(),
          withDevtools(() => ({
            loadDevtools: true,
          })),
        ),
      ],
    })

    TestBed.inject(ENVIRONMENT_INITIALIZER)
    await TestBed.inject(ApplicationRef).whenStable()

    expect(mockTanstackQueryDevtools).not.toHaveBeenCalled()
  })

  it('should update error types', async () => {
    const errorTypes = signal([] as Array<DevtoolsErrorType>)

    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideTanStackQuery(
          () => new QueryClient(),
          withDevtools(() => ({
            loadDevtools: true,
            errorTypes,
          })),
        ),
      ],
    })

    TestBed.inject(ENVIRONMENT_INITIALIZER)
    await TestBed.inject(ApplicationRef).whenStable()

    expect(mockDevtoolsInstance.setErrorTypes).toHaveBeenCalledTimes(1)
    expect(mockDevtoolsInstance.setErrorTypes).toHaveBeenLastCalledWith(
      errorTypes(),
    )

    const newErrorTypes = [
      {
        name: '',
        initializer: () => new Error(),
      },
    ]

    errorTypes.set(newErrorTypes)
    await TestBed.inject(ApplicationRef).whenStable()

    expect(mockDevtoolsInstance.setErrorTypes).toHaveBeenCalledTimes(2)
    expect(mockDevtoolsInstance.setErrorTypes).toHaveBeenLastCalledWith(
      newErrorTypes,
    )
  })

  it('should update client', async () => {
    const client = signal(new QueryClient())

    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideTanStackQuery(
          () => new QueryClient(),
          withDevtools(() => ({
            loadDevtools: true,
            client,
          })),
        ),
      ],
    })

    TestBed.inject(ENVIRONMENT_INITIALIZER)
    await TestBed.inject(ApplicationRef).whenStable()

    expect(mockDevtoolsInstance.setClient).toHaveBeenCalledTimes(1)
    expect(mockDevtoolsInstance.setClient).toHaveBeenLastCalledWith(
      expect.toSatisfy((value) => value === client()),
    )

    const newClient = new QueryClient()
    client.set(newClient)
    await TestBed.inject(ApplicationRef).whenStable()

    expect(mockDevtoolsInstance.setClient).toHaveBeenCalledTimes(2)
    expect(mockDevtoolsInstance.setClient).toHaveBeenLastCalledWith(
      expect.toSatisfy((value) => value === newClient),
    )
  })

  it('should fall back to the injected client when the "client" option is removed after mount', async () => {
    const injectedQueryClient = new QueryClient()
    const explicitQueryClient = new QueryClient()
    const client = signal<QueryClient | undefined>(explicitQueryClient)

    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideTanStackQuery(
          () => injectedQueryClient,
          withDevtools(() => ({
            loadDevtools: true,
            client,
          })),
        ),
      ],
    })

    TestBed.inject(ENVIRONMENT_INITIALIZER)
    await TestBed.inject(ApplicationRef).whenStable()

    expect(mockDevtoolsInstance.setClient).toHaveBeenCalledTimes(1)
    expect(mockDevtoolsInstance.setClient).toHaveBeenLastCalledWith(
      expect.toSatisfy((value) => value === explicitQueryClient),
    )

    client.set(undefined)
    await TestBed.inject(ApplicationRef).whenStable()

    expect(mockDevtoolsInstance.setClient).toHaveBeenCalledTimes(2)
    expect(mockDevtoolsInstance.setClient).toHaveBeenLastCalledWith(
      expect.toSatisfy((value) => value === injectedQueryClient),
    )
  })

  it('should update position', async () => {
    const position = signal<DevtoolsPosition>('top')

    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideTanStackQuery(
          () => new QueryClient(),
          withDevtools(() => ({
            loadDevtools: true,
            position,
          })),
        ),
      ],
    })

    TestBed.inject(ENVIRONMENT_INITIALIZER)
    await TestBed.inject(ApplicationRef).whenStable()

    expect(mockDevtoolsInstance.setPosition).toHaveBeenCalledTimes(1)
    expect(mockDevtoolsInstance.setPosition).toHaveBeenLastCalledWith('top')

    position.set('left')
    await TestBed.inject(ApplicationRef).whenStable()

    expect(mockDevtoolsInstance.setPosition).toHaveBeenCalledTimes(2)
    expect(mockDevtoolsInstance.setPosition).toHaveBeenLastCalledWith('left')
  })

  it('should update button position', async () => {
    const buttonPosition = signal<DevtoolsButtonPosition>('bottom-left')

    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideTanStackQuery(
          () => new QueryClient(),
          withDevtools(() => ({
            loadDevtools: true,
            buttonPosition,
          })),
        ),
      ],
    })

    TestBed.inject(ENVIRONMENT_INITIALIZER)
    await TestBed.inject(ApplicationRef).whenStable()

    expect(mockDevtoolsInstance.setButtonPosition).toHaveBeenCalledTimes(1)
    expect(mockDevtoolsInstance.setButtonPosition).toHaveBeenLastCalledWith(
      'bottom-left',
    )

    buttonPosition.set('bottom-right')
    await TestBed.inject(ApplicationRef).whenStable()

    expect(mockDevtoolsInstance.setButtonPosition).toHaveBeenCalledTimes(2)
    expect(mockDevtoolsInstance.setButtonPosition).toHaveBeenLastCalledWith(
      'bottom-right',
    )
  })

  it('should update initialIsOpen', async () => {
    const initialIsOpen = signal(false)

    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideTanStackQuery(
          () => new QueryClient(),
          withDevtools(() => ({
            loadDevtools: true,
            initialIsOpen,
          })),
        ),
      ],
    })

    TestBed.inject(ENVIRONMENT_INITIALIZER)
    await TestBed.inject(ApplicationRef).whenStable()

    expect(mockDevtoolsInstance.setInitialIsOpen).toHaveBeenCalledTimes(1)
    expect(mockDevtoolsInstance.setInitialIsOpen).toHaveBeenLastCalledWith(
      false,
    )

    initialIsOpen.set(true)
    await TestBed.inject(ApplicationRef).whenStable()

    expect(mockDevtoolsInstance.setInitialIsOpen).toHaveBeenCalledTimes(2)
    expect(mockDevtoolsInstance.setInitialIsOpen).toHaveBeenLastCalledWith(true)
  })

  it('should update theme', async () => {
    const theme = signal<Theme>('system')

    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideTanStackQuery(
          () => new QueryClient(),
          withDevtools(() => ({
            loadDevtools: true,
            theme,
          })),
        ),
      ],
    })

    TestBed.inject(ENVIRONMENT_INITIALIZER)
    await TestBed.inject(ApplicationRef).whenStable()

    expect(mockDevtoolsInstance.setTheme).toHaveBeenCalledTimes(1)
    expect(mockDevtoolsInstance.setTheme).toHaveBeenLastCalledWith('system')

    theme.set('dark')
    await TestBed.inject(ApplicationRef).whenStable()

    expect(mockDevtoolsInstance.setTheme).toHaveBeenCalledTimes(2)
    expect(mockDevtoolsInstance.setTheme).toHaveBeenLastCalledWith('dark')
  })

  it('should update theme to undefined when it is removed', async () => {
    const theme = signal<Theme | undefined>('dark')

    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideTanStackQuery(
          () => new QueryClient(),
          withDevtools(() => ({
            loadDevtools: true,
            theme,
          })),
        ),
      ],
    })

    TestBed.inject(ENVIRONMENT_INITIALIZER)
    await TestBed.inject(ApplicationRef).whenStable()

    expect(mockDevtoolsInstance.setTheme).toHaveBeenCalledTimes(1)
    expect(mockDevtoolsInstance.setTheme).toHaveBeenLastCalledWith('dark')

    theme.set(undefined)
    await TestBed.inject(ApplicationRef).whenStable()

    expect(mockDevtoolsInstance.setTheme).toHaveBeenCalledTimes(2)
    expect(mockDevtoolsInstance.setTheme).toHaveBeenLastCalledWith(undefined)
    expect(mockTanstackQueryDevtools).toHaveBeenCalledTimes(1)
  })

  it('should pass construction-only options to the devtools', async () => {
    const shadowDOMTarget = document
      .createElement('div')
      .attachShadow({ mode: 'open' })
    const trustedTypesPolicy = { createHTML: (html: string) => html }

    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideTanStackQuery(
          () => new QueryClient(),
          withDevtools(() => ({
            loadDevtools: true,
            shadowDOMTarget,
            trustedTypesPolicy,
            hideDisabledQueries: true,
          })),
        ),
      ],
    })

    TestBed.inject(ENVIRONMENT_INITIALIZER)
    await TestBed.inject(ApplicationRef).whenStable()

    expect(mockTanstackQueryDevtools).toHaveBeenCalledWith(
      expect.objectContaining({
        shadowDOMTarget,
        trustedTypesPolicy,
        hideDisabledQueries: true,
      }),
    )
  })

  it('should destroy devtools', async () => {
    const loadDevtools = signal(true)

    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideTanStackQuery(
          () => new QueryClient(),
          withDevtools(() => ({
            loadDevtools,
          })),
        ),
      ],
    })

    TestBed.inject(ENVIRONMENT_INITIALIZER)
    await TestBed.inject(ApplicationRef).whenStable()

    expect(mockDevtoolsInstance.mount).toHaveBeenCalledTimes(1)
    expect(mockDevtoolsInstance.unmount).toHaveBeenCalledTimes(0)

    loadDevtools.set(false)
    await TestBed.inject(ApplicationRef).whenStable()

    expect(mockDevtoolsInstance.unmount).toHaveBeenCalledTimes(1)
  })

  it('should unmount devtools when injector is destroyed', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideTanStackQuery(
          () => new QueryClient(),
          withDevtools(() => ({
            loadDevtools: true,
          })),
        ),
      ],
    })

    TestBed.inject(ENVIRONMENT_INITIALIZER)
    await TestBed.inject(ApplicationRef).whenStable()

    expect(mockTanstackQueryDevtools).toHaveBeenCalledTimes(1)
    expect(mockDevtoolsInstance.mount).toHaveBeenCalledTimes(1)
    expect(mockDevtoolsInstance.unmount).toHaveBeenCalledTimes(0)

    // Destroy the injector
    TestBed.resetTestingModule()

    expect(mockDevtoolsInstance.unmount).toHaveBeenCalledTimes(1)
  })

  it('should remount devtools when toggled from false to true', async () => {
    const loadDevtools = signal(false)

    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideTanStackQuery(
          () => new QueryClient(),
          withDevtools(() => ({
            loadDevtools,
          })),
        ),
      ],
    })

    TestBed.inject(ENVIRONMENT_INITIALIZER)
    await TestBed.inject(ApplicationRef).whenStable()

    expect(mockTanstackQueryDevtools).toHaveBeenCalledTimes(1)
    expect(mockDevtoolsInstance.mount).not.toHaveBeenCalled()

    loadDevtools.set(true)
    await TestBed.inject(ApplicationRef).whenStable()

    expect(mockDevtoolsInstance.mount).toHaveBeenCalledTimes(1)
    expect(mockDevtoolsInstance.unmount).not.toHaveBeenCalled()

    loadDevtools.set(false)
    await TestBed.inject(ApplicationRef).whenStable()

    expect(mockDevtoolsInstance.unmount).toHaveBeenCalledTimes(1)
    expect(mockDevtoolsInstance.mount).toHaveBeenCalledTimes(1)

    loadDevtools.set(true)
    await TestBed.inject(ApplicationRef).whenStable()

    // Should remount (mount called twice now)
    expect(mockDevtoolsInstance.mount).toHaveBeenCalledTimes(2)
    expect(mockDevtoolsInstance.unmount).toHaveBeenCalledTimes(1)
  })

  it('should keep devtools mounted when loadDevtools resolves to the same state', async () => {
    mockIsDevMode.mockReturnValue(true)
    const loadDevtools = signal<'auto' | boolean>(true)

    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideTanStackQuery(
          () => new QueryClient(),
          withDevtools(() => ({ loadDevtools })),
        ),
      ],
    })
    await TestBed.inject(ApplicationRef).whenStable()

    const container = document.querySelector('.tsqd-parent-container')
    expect(container).not.toBeNull()
    expect(mockDevtoolsInstance.mount).toHaveBeenCalledTimes(1)
    expect(mockDevtoolsInstance.mount).toHaveBeenCalledWith(
      expect.toSatisfy((element) => element === container),
    )

    loadDevtools.set('auto')
    await TestBed.inject(ApplicationRef).whenStable()

    expect(mockDevtoolsInstance.mount).toHaveBeenCalledTimes(1)
    expect(mockDevtoolsInstance.unmount).not.toHaveBeenCalled()
    expect(document.querySelector('.tsqd-parent-container')).toBe(container)
  })

  describe('injection context', () => {
    it('should inject dependencies directly in the callback', async () => {
      const firstService = { value: 'first' }
      const secondService = { value: 'second' }
      const firstServiceToken = new InjectionToken('FirstService')
      const secondServiceToken = new InjectionToken('SecondService')
      const withDevtoolsFn = vi.fn<
        () => { loadDevtools: boolean; initialIsOpen: boolean }
      >(() => {
        const first = inject(firstServiceToken)
        const second = inject(secondServiceToken)

        return {
          loadDevtools: true,
          initialIsOpen: first === firstService && second === secondService,
        }
      })

      TestBed.configureTestingModule({
        providers: [
          provideZonelessChangeDetection(),
          { provide: firstServiceToken, useValue: firstService },
          { provide: secondServiceToken, useValue: secondService },
          provideTanStackQuery(
            () => new QueryClient(),
            withDevtools(withDevtoolsFn),
          ),
        ],
      })

      TestBed.inject(ENVIRONMENT_INITIALIZER)
      await TestBed.inject(ApplicationRef).whenStable()

      expect(withDevtoolsFn).toHaveBeenCalledWith()
      expect(mockTanstackQueryDevtools).toHaveBeenCalledWith(
        expect.objectContaining({ initialIsOpen: true }),
      )
    })

    it('should reactively update when an injected service changes', async () => {
      class ReactiveService {
        enabled = signal(false)
        position = signal<DevtoolsPosition>('bottom')
      }

      const withDevtoolsFn = vi.fn<
        () => {
          loadDevtools: WritableSignal<boolean>
          position: WritableSignal<DevtoolsPosition>
        }
      >(() => {
        const service = inject(ReactiveService)
        return {
          loadDevtools: service.enabled,
          position: service.position,
        }
      })

      TestBed.configureTestingModule({
        providers: [
          provideZonelessChangeDetection(),
          ReactiveService,
          provideTanStackQuery(
            () => new QueryClient(),
            withDevtools(withDevtoolsFn),
          ),
        ],
      })

      TestBed.inject(ENVIRONMENT_INITIALIZER)
      await TestBed.inject(ApplicationRef).whenStable()

      const service = TestBed.inject(ReactiveService)

      expect(mockTanstackQueryDevtools).toHaveBeenCalledTimes(1)
      expect(mockDevtoolsInstance.mount).not.toHaveBeenCalled()

      service.enabled.set(true)
      await TestBed.inject(ApplicationRef).whenStable()

      expect(mockTanstackQueryDevtools).toHaveBeenCalledWith(
        expect.objectContaining({
          position: 'bottom',
        }),
      )

      service.position.set('top')
      await TestBed.inject(ApplicationRef).whenStable()

      expect(mockDevtoolsInstance.setPosition).toHaveBeenLastCalledWith('top')
      expect(withDevtoolsFn).toHaveBeenCalledTimes(1)
    })
  })
})
