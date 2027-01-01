import {
  ApplicationRef,
  ElementRef,
  provideZonelessChangeDetection,
  signal,
} from '@angular/core'
import { TestBed } from '@angular/core/testing'
import { QueryClient } from '@tanstack/angular-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { injectDevtoolsPanel } from '../devtools-panel'
import { setupTanStackQueryTestBed } from './test-utils'
import type {
  TanstackQueryDevtoolsPanel,
  Theme,
} from '@tanstack/query-devtools'

const mockDevtoolsPanelInstance = {
  mount: vi.fn<TanstackQueryDevtoolsPanel['mount']>(),
  unmount: vi.fn<TanstackQueryDevtoolsPanel['unmount']>(),
  setClient: vi.fn<TanstackQueryDevtoolsPanel['setClient']>(),
  setErrorTypes: vi.fn<TanstackQueryDevtoolsPanel['setErrorTypes']>(),
  setOnClose: vi.fn<TanstackQueryDevtoolsPanel['setOnClose']>(),
  setTheme: vi.fn<TanstackQueryDevtoolsPanel['setTheme']>(),
}

const mocks = vi.hoisted(() => {
  function MockTanstackQueryDevtoolsPanel() {
    return mockDevtoolsPanelInstance
  }

  return {
    mockTanstackQueryDevtoolsPanel: vi.fn<
      typeof MockTanstackQueryDevtoolsPanel
    >(MockTanstackQueryDevtoolsPanel),
  }
})

// oxlint-disable-next-line vitest/prefer-import-in-mock -- The mock cannot implement the devtools class's private fields.
vi.mock('@tanstack/query-devtools', () => ({
  TanstackQueryDevtoolsPanel: mocks.mockTanstackQueryDevtoolsPanel,
}))

describe('injectDevtoolsPanel', () => {
  let queryClient: QueryClient
  let mockElementRef: ElementRef

  const waitForDevtoolsToBeCreated = async () => {
    await vi.waitFor(() => {
      expect(mocks.mockTanstackQueryDevtoolsPanel).toHaveBeenCalledTimes(1)
    })
  }

  beforeEach(() => {
    vi.clearAllMocks()
    queryClient = new QueryClient()
    mockElementRef = new ElementRef(document.createElement('div'))
    setupTanStackQueryTestBed(queryClient, {
      providers: [{ provide: ElementRef, useValue: mockElementRef }],
    })
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('should return a DevtoolsPanelRef', () => {
    const result = TestBed.runInInjectionContext(() => {
      return injectDevtoolsPanel(() => ({
        hostElement: TestBed.inject(ElementRef),
      }))
    })

    expect(result).toStrictEqual({
      destroy: expect.any(Function),
    })
  })

  it("should throw 'No QueryClient found' when no 'QueryClient' is provided", () => {
    TestBed.resetTestingModule()
    TestBed.configureTestingModule({
      providers: [provideZonelessChangeDetection()],
    })

    TestBed.runInInjectionContext(() => {
      injectDevtoolsPanel(() => ({
        hostElement: mockElementRef,
      }))
    })

    expect(() => TestBed.tick()).toThrow('No QueryClient found')
    expect(mocks.mockTanstackQueryDevtoolsPanel).not.toHaveBeenCalled()
  })

  it('should initialize TanstackQueryDevtoolsPanel', async () => {
    TestBed.runInInjectionContext(() => {
      injectDevtoolsPanel(() => ({
        hostElement: TestBed.inject(ElementRef),
        hideDisabledQueries: true,
      }))
    })

    await TestBed.inject(ApplicationRef).whenStable()

    await waitForDevtoolsToBeCreated()

    expect(mockDevtoolsPanelInstance.mount).toHaveBeenCalledTimes(1)
    expect(mockDevtoolsPanelInstance.mount).toHaveBeenCalledWith(
      expect.toSatisfy((element) => element === mockElementRef.nativeElement),
    )
    expect(mocks.mockTanstackQueryDevtoolsPanel).toHaveBeenCalledWith(
      expect.objectContaining({ theme: undefined, hideDisabledQueries: true }),
    )
  })

  it('should pass construction-only options to the devtools panel', async () => {
    const shadowDOMTarget = document
      .createElement('div')
      .attachShadow({ mode: 'open' })
    const trustedTypesPolicy = { createHTML: (html: string) => html }

    TestBed.runInInjectionContext(() => {
      injectDevtoolsPanel(() => ({
        hostElement: mockElementRef,
        shadowDOMTarget,
        trustedTypesPolicy,
        hideDisabledQueries: true,
      }))
    })

    await TestBed.inject(ApplicationRef).whenStable()
    await waitForDevtoolsToBeCreated()

    expect(mocks.mockTanstackQueryDevtoolsPanel).toHaveBeenCalledWith(
      expect.objectContaining({
        shadowDOMTarget,
        trustedTypesPolicy,
        hideDisabledQueries: true,
      }),
    )
  })

  it('should update the theme and restore the saved preference when it is removed', async () => {
    const theme = signal<Theme | undefined>('dark')

    TestBed.runInInjectionContext(() => {
      injectDevtoolsPanel(() => ({
        hostElement: mockElementRef,
        theme: theme(),
      }))
    })

    await TestBed.inject(ApplicationRef).whenStable()
    await waitForDevtoolsToBeCreated()

    expect(mocks.mockTanstackQueryDevtoolsPanel).toHaveBeenCalledWith(
      expect.objectContaining({ theme: 'dark' }),
    )
    expect(mockDevtoolsPanelInstance.setTheme).not.toHaveBeenCalled()

    theme.set('light')
    await TestBed.inject(ApplicationRef).whenStable()
    expect(mockDevtoolsPanelInstance.setTheme).toHaveBeenLastCalledWith('light')

    theme.set(undefined)
    await TestBed.inject(ApplicationRef).whenStable()
    expect(mockDevtoolsPanelInstance.setTheme).toHaveBeenLastCalledWith(
      undefined,
    )
    expect(mockDevtoolsPanelInstance.setTheme).toHaveBeenCalledTimes(2)
    expect(mocks.mockTanstackQueryDevtoolsPanel).toHaveBeenCalledTimes(1)
  })

  it('should destroy TanstackQueryDevtoolsPanel', async () => {
    const result = TestBed.runInInjectionContext(() => {
      return injectDevtoolsPanel(() => ({
        hostElement: TestBed.inject(ElementRef),
      }))
    })

    await TestBed.inject(ApplicationRef).whenStable()

    await waitForDevtoolsToBeCreated()

    result.destroy()

    expect(mockDevtoolsPanelInstance.unmount).toHaveBeenCalledTimes(1)
  })

  it('should stop reacting after it is manually destroyed', async () => {
    const hostElement = signal<ElementRef | undefined>(mockElementRef)
    const result = TestBed.runInInjectionContext(() =>
      injectDevtoolsPanel(() => ({
        hostElement: hostElement(),
      })),
    )

    await TestBed.inject(ApplicationRef).whenStable()
    await waitForDevtoolsToBeCreated()

    result.destroy()
    hostElement.set(undefined)
    hostElement.set(mockElementRef)
    await TestBed.inject(ApplicationRef).whenStable()

    expect(mocks.mockTanstackQueryDevtoolsPanel).toHaveBeenCalledTimes(1)
    expect(mockDevtoolsPanelInstance.mount).toHaveBeenCalledTimes(1)
    expect(mockDevtoolsPanelInstance.unmount).toHaveBeenCalledTimes(1)
  })

  it('should not mount when destroyed while the devtools import is pending', async () => {
    const result = TestBed.runInInjectionContext(() =>
      injectDevtoolsPanel(() => ({
        hostElement: mockElementRef,
      })),
    )

    TestBed.tick()
    result.destroy()
    await TestBed.inject(ApplicationRef).whenStable()

    expect(mocks.mockTanstackQueryDevtoolsPanel).not.toHaveBeenCalled()
    expect(mockDevtoolsPanelInstance.mount).not.toHaveBeenCalled()
  })

  it('should destroy TanstackQueryDevtoolsPanel when hostElement is removed', async () => {
    const hostElement = signal<ElementRef | null>(mockElementRef)

    TestBed.runInInjectionContext(() => {
      return injectDevtoolsPanel(() => ({
        hostElement: hostElement(),
      }))
    })

    await TestBed.inject(ApplicationRef).whenStable()

    await waitForDevtoolsToBeCreated()

    expect(mockDevtoolsPanelInstance.unmount).toHaveBeenCalledTimes(0)

    hostElement.set(null)

    await TestBed.inject(ApplicationRef).whenStable()

    expect(mockDevtoolsPanelInstance.unmount).toHaveBeenCalledTimes(1)
  })

  it('should update client', async () => {
    const client = signal(new QueryClient())

    TestBed.runInInjectionContext(() => {
      return injectDevtoolsPanel(() => ({
        hostElement: TestBed.inject(ElementRef),
        client: client(),
      }))
    })

    await TestBed.inject(ApplicationRef).whenStable()

    await waitForDevtoolsToBeCreated()

    expect(mockDevtoolsPanelInstance.setClient).toHaveBeenCalledTimes(0)

    client.set(new QueryClient())

    await TestBed.inject(ApplicationRef).whenStable()

    expect(mockDevtoolsPanelInstance.setClient).toHaveBeenCalledTimes(1)
  })

  it('should fall back to the injected client when the "client" option is removed after mount', async () => {
    const client = signal<QueryClient | undefined>(new QueryClient())

    TestBed.runInInjectionContext(() => {
      return injectDevtoolsPanel(() => ({
        hostElement: TestBed.inject(ElementRef),
        client: client(),
      }))
    })

    await TestBed.inject(ApplicationRef).whenStable()
    await waitForDevtoolsToBeCreated()

    expect(mockDevtoolsPanelInstance.setClient).toHaveBeenCalledTimes(0)

    client.set(undefined)
    await TestBed.inject(ApplicationRef).whenStable()

    expect(mockDevtoolsPanelInstance.setClient).toHaveBeenCalledTimes(1)
    expect(mockDevtoolsPanelInstance.setClient).toHaveBeenCalledWith(
      expect.toSatisfy((value) => value === queryClient),
    )
  })

  it('should update error types', async () => {
    const errorTypes = signal([])

    TestBed.runInInjectionContext(() => {
      return injectDevtoolsPanel(() => ({
        hostElement: TestBed.inject(ElementRef),
        errorTypes: errorTypes(),
      }))
    })

    await TestBed.inject(ApplicationRef).whenStable()

    await waitForDevtoolsToBeCreated()

    expect(mockDevtoolsPanelInstance.setErrorTypes).toHaveBeenCalledTimes(0)

    errorTypes.set([])

    await TestBed.inject(ApplicationRef).whenStable()

    expect(mockDevtoolsPanelInstance.setErrorTypes).toHaveBeenCalledTimes(1)
  })

  it('should update onClose and clear it when removed', async () => {
    const functionA = vi.fn<() => void>()
    const functionB = vi.fn<() => void>()

    const onClose = signal<typeof functionA | undefined>(functionA)

    TestBed.runInInjectionContext(() => {
      return injectDevtoolsPanel(() => ({
        hostElement: TestBed.inject(ElementRef),
        onClose: onClose(),
      }))
    })

    await TestBed.inject(ApplicationRef).whenStable()

    await waitForDevtoolsToBeCreated()

    expect(mockDevtoolsPanelInstance.setOnClose).toHaveBeenCalledTimes(0)

    onClose.set(functionB)

    await TestBed.inject(ApplicationRef).whenStable()

    expect(mockDevtoolsPanelInstance.setOnClose).toHaveBeenCalledTimes(1)
    expect(mockDevtoolsPanelInstance.setOnClose).toHaveBeenLastCalledWith(
      functionB,
    )

    onClose.set(undefined)
    await TestBed.inject(ApplicationRef).whenStable()

    expect(mockDevtoolsPanelInstance.setOnClose).toHaveBeenCalledTimes(2)
    const resetOnClose = mockDevtoolsPanelInstance.setOnClose.mock.lastCall?.[0]
    expect(resetOnClose).toBeTypeOf('function')
    resetOnClose?.()
    expect(functionA).not.toHaveBeenCalled()
    expect(functionB).not.toHaveBeenCalled()
  })
})
