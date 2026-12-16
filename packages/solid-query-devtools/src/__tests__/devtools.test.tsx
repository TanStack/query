import { render } from '@solidjs/testing-library'
import { TanstackQueryDevtools } from '@tanstack/query-devtools'
import { QueryClient, QueryClientProvider } from '@tanstack/solid-query'
import { createSignal } from 'solid-js'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import SolidQueryDevtools from '../devtools'
import type {
  DevtoolsButtonPosition,
  DevtoolsErrorType,
  DevtoolsPosition,
  TanstackQueryDevtoolsConfig,
  Theme,
} from '@tanstack/query-devtools'

vi.mock(import('@tanstack/query-devtools'), async (importOriginal) => {
  const actual = await importOriginal()
  const MockTanstackQueryDevtools = vi.fn<
    (config: TanstackQueryDevtoolsConfig) => TanstackQueryDevtools
  >(function (config) {
    return new actual.TanstackQueryDevtools(config)
  })
  MockTanstackQueryDevtools.prototype = actual.TanstackQueryDevtools.prototype
  return {
    ...actual,
    TanstackQueryDevtools:
      MockTanstackQueryDevtools as unknown as typeof actual.TanstackQueryDevtools,
  }
})

describe('SolidQueryDevtools', () => {
  let queryClient: QueryClient

  beforeEach(() => {
    queryClient = new QueryClient()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('should throw an error if no query client has been set', () => {
    expect(() => render(() => <SolidQueryDevtools />)).toThrow(
      'No QueryClient set, use QueryClientProvider to set one',
    )
  })

  it('should not throw an error if query client is provided via context', () => {
    const mount = vi.spyOn(TanstackQueryDevtools.prototype, 'mount')

    expect(() =>
      render(() => (
        <QueryClientProvider client={queryClient}>
          <SolidQueryDevtools />
        </QueryClientProvider>
      )),
    ).not.toThrow()
    expect(mount).toHaveBeenCalledWith(
      expect.toSatisfy(
        (element) =>
          element === document.querySelector('.tsqd-parent-container'),
      ),
    )
  })

  it('should not throw an error if query client is provided via props', () => {
    const mount = vi.spyOn(TanstackQueryDevtools.prototype, 'mount')

    expect(() =>
      render(() => <SolidQueryDevtools client={queryClient} />),
    ).not.toThrow()
    expect(mount).toHaveBeenCalledWith(
      expect.toSatisfy(
        (element) =>
          element === document.querySelector('.tsqd-parent-container'),
      ),
    )
  })

  it('should forward "buttonPosition" to the devtools instance', () => {
    const setButtonPosition = vi.spyOn(
      TanstackQueryDevtools.prototype,
      'setButtonPosition',
    )
    render(() => (
      <SolidQueryDevtools client={queryClient} buttonPosition="top-left" />
    ))

    expect(setButtonPosition).toHaveBeenCalledWith('top-left')
  })

  it('should forward "position" to the devtools instance', () => {
    const setPosition = vi.spyOn(TanstackQueryDevtools.prototype, 'setPosition')
    render(() => <SolidQueryDevtools client={queryClient} position="left" />)

    expect(setPosition).toHaveBeenCalledWith('left')
  })

  it('should forward "initialIsOpen" to the devtools instance', () => {
    const setInitialIsOpen = vi.spyOn(
      TanstackQueryDevtools.prototype,
      'setInitialIsOpen',
    )
    render(() => (
      <SolidQueryDevtools client={queryClient} initialIsOpen={true} />
    ))

    expect(setInitialIsOpen).toHaveBeenCalledWith(true)
  })

  it('should default "initialIsOpen" to "false" when the prop is omitted', () => {
    const setInitialIsOpen = vi.spyOn(
      TanstackQueryDevtools.prototype,
      'setInitialIsOpen',
    )
    render(() => <SolidQueryDevtools client={queryClient} />)

    expect(setInitialIsOpen).toHaveBeenCalledWith(false)
  })

  it('should forward "errorTypes" to the devtools instance', () => {
    const setErrorTypes = vi.spyOn(
      TanstackQueryDevtools.prototype,
      'setErrorTypes',
    )
    const errorTypes = [
      { name: 'Network', initializer: () => new Error('Network') },
    ]

    render(() => (
      <SolidQueryDevtools client={queryClient} errorTypes={errorTypes} />
    ))

    expect(setErrorTypes).toHaveBeenCalledWith(errorTypes)
  })

  it('should default "errorTypes" to an empty array when the prop is omitted', () => {
    const setErrorTypes = vi.spyOn(
      TanstackQueryDevtools.prototype,
      'setErrorTypes',
    )
    render(() => <SolidQueryDevtools client={queryClient} />)

    expect(setErrorTypes).toHaveBeenCalledWith([])
  })

  it('should forward "theme" to the devtools instance', () => {
    const setTheme = vi.spyOn(TanstackQueryDevtools.prototype, 'setTheme')
    render(() => <SolidQueryDevtools client={queryClient} theme="dark" />)

    expect(setTheme).toHaveBeenCalledWith('dark')
  })

  it('should forward an undefined "theme" to the devtools instance when the prop is omitted', () => {
    const setTheme = vi.spyOn(TanstackQueryDevtools.prototype, 'setTheme')
    render(() => <SolidQueryDevtools client={queryClient} />)

    expect(setTheme).toHaveBeenCalledWith(undefined)
  })

  it('should forward the resolved "QueryClient" via "setClient"', () => {
    const setClient = vi.spyOn(TanstackQueryDevtools.prototype, 'setClient')
    render(() => <SolidQueryDevtools client={queryClient} />)

    expect(setClient).toHaveBeenCalledWith(
      expect.toSatisfy((client) => client === queryClient),
    )
  })

  it('should forward "shadowDOMTarget" to the devtools constructor', () => {
    const shadowDOMTarget = document
      .createElement('div')
      .attachShadow({ mode: 'open' })

    render(() => (
      <SolidQueryDevtools
        client={queryClient}
        shadowDOMTarget={shadowDOMTarget}
      />
    ))

    expect(TanstackQueryDevtools).toHaveBeenLastCalledWith(
      expect.objectContaining({ shadowDOMTarget }),
    )
  })

  it('should forward "hideDisabledQueries" to the devtools constructor', () => {
    render(() => (
      <SolidQueryDevtools client={queryClient} hideDisabledQueries={true} />
    ))

    expect(TanstackQueryDevtools).toHaveBeenLastCalledWith(
      expect.objectContaining({ hideDisabledQueries: true }),
    )
  })

  it('should forward "trustedTypesPolicy" to the devtools constructor', () => {
    const trustedTypesPolicy = { createHTML: (html: string) => html }

    render(() => (
      <SolidQueryDevtools
        client={queryClient}
        trustedTypesPolicy={trustedTypesPolicy}
      />
    ))

    expect(TanstackQueryDevtools).toHaveBeenLastCalledWith(
      expect.objectContaining({ trustedTypesPolicy }),
    )
  })

  it('should forward a "client" change to the devtools instance after mount', () => {
    const setClient = vi.spyOn(TanstackQueryDevtools.prototype, 'setClient')
    const nextQueryClient = new QueryClient()
    const [client, setClientSignal] = createSignal(queryClient)

    render(() => <SolidQueryDevtools client={client()} />)
    setClient.mockClear()

    setClientSignal(nextQueryClient)
    expect(setClient).toHaveBeenCalledTimes(1)
    expect(setClient).toHaveBeenCalledWith(
      expect.toSatisfy((client) => client === nextQueryClient),
    )
  })

  it('should fall back to the context client when the "client" prop is removed after mount', () => {
    const setClient = vi.spyOn(TanstackQueryDevtools.prototype, 'setClient')
    const contextQueryClient = new QueryClient()
    const [client, setClientSignal] = createSignal<QueryClient | undefined>(
      queryClient,
    )

    render(() => (
      <QueryClientProvider client={contextQueryClient}>
        <SolidQueryDevtools client={client()} />
      </QueryClientProvider>
    ))
    setClient.mockClear()

    setClientSignal(undefined)
    expect(setClient).toHaveBeenCalledTimes(1)
    expect(setClient).toHaveBeenCalledWith(
      expect.toSatisfy((client) => client === contextQueryClient),
    )
  })

  it('should forward a "buttonPosition" change to the devtools instance after mount', () => {
    const setButtonPosition = vi.spyOn(
      TanstackQueryDevtools.prototype,
      'setButtonPosition',
    )
    const [buttonPosition, setButtonPositionSignal] =
      createSignal<DevtoolsButtonPosition>('bottom-right')

    render(() => (
      <SolidQueryDevtools
        client={queryClient}
        buttonPosition={buttonPosition()}
      />
    ))
    setButtonPosition.mockClear()

    setButtonPositionSignal('top-left')
    expect(setButtonPosition).toHaveBeenCalledWith('top-left')
  })

  it('should forward a "position" change to the devtools instance after mount', () => {
    const setPosition = vi.spyOn(TanstackQueryDevtools.prototype, 'setPosition')
    const [position, setPositionSignal] =
      createSignal<DevtoolsPosition>('bottom')

    render(() => (
      <SolidQueryDevtools client={queryClient} position={position()} />
    ))
    setPosition.mockClear()

    setPositionSignal('top')
    expect(setPosition).toHaveBeenCalledWith('top')
  })

  it('should fall back to the default "buttonPosition" when the prop is removed after mount', () => {
    const setButtonPosition = vi.spyOn(
      TanstackQueryDevtools.prototype,
      'setButtonPosition',
    )
    const [buttonPosition, setButtonPositionSignal] = createSignal<
      DevtoolsButtonPosition | undefined
    >('top-left')

    render(() => (
      <SolidQueryDevtools
        client={queryClient}
        buttonPosition={buttonPosition()}
      />
    ))
    setButtonPosition.mockClear()

    setButtonPositionSignal(undefined)
    expect(setButtonPosition).toHaveBeenCalledTimes(1)
    expect(setButtonPosition).toHaveBeenCalledWith('bottom-right')
  })

  it('should fall back to the default "position" when the prop is removed after mount', () => {
    const setPosition = vi.spyOn(TanstackQueryDevtools.prototype, 'setPosition')
    const [position, setPositionSignal] = createSignal<
      DevtoolsPosition | undefined
    >('top')

    render(() => (
      <SolidQueryDevtools client={queryClient} position={position()} />
    ))
    setPosition.mockClear()

    setPositionSignal(undefined)
    expect(setPosition).toHaveBeenCalledTimes(1)
    expect(setPosition).toHaveBeenCalledWith('bottom')
  })

  it('should forward an "initialIsOpen" change to the devtools instance after mount', () => {
    const setInitialIsOpen = vi.spyOn(
      TanstackQueryDevtools.prototype,
      'setInitialIsOpen',
    )
    const [initialIsOpen, setInitialIsOpenSignal] = createSignal(false)

    render(() => (
      <SolidQueryDevtools
        client={queryClient}
        initialIsOpen={initialIsOpen()}
      />
    ))
    setInitialIsOpen.mockClear()

    setInitialIsOpenSignal(true)
    expect(setInitialIsOpen).toHaveBeenCalledWith(true)
  })

  it('should forward an "errorTypes" change to the devtools instance after mount', () => {
    const setErrorTypes = vi.spyOn(
      TanstackQueryDevtools.prototype,
      'setErrorTypes',
    )
    const [errorTypes, setErrorTypesSignal] = createSignal<
      Array<DevtoolsErrorType>
    >([])

    render(() => (
      <SolidQueryDevtools client={queryClient} errorTypes={errorTypes()} />
    ))
    setErrorTypes.mockClear()

    const nextErrorTypes = [
      { name: 'Network', initializer: () => new Error('Network') },
    ]
    setErrorTypesSignal(nextErrorTypes)
    expect(setErrorTypes).toHaveBeenCalledWith(nextErrorTypes)
  })

  it('should forward a "theme" change to the devtools instance after mount', () => {
    const setTheme = vi.spyOn(TanstackQueryDevtools.prototype, 'setTheme')
    const [theme, setThemeSignal] = createSignal<Theme>('light')

    render(() => <SolidQueryDevtools client={queryClient} theme={theme()} />)
    setTheme.mockClear()

    setThemeSignal('dark')
    expect(setTheme).toHaveBeenCalledWith('dark')
  })

  it('should call "unmount" on the devtools instance when the component unmounts', () => {
    const unmount = vi.spyOn(TanstackQueryDevtools.prototype, 'unmount')
    const { unmount: unmountComponent } = render(() => (
      <SolidQueryDevtools client={queryClient} />
    ))
    unmountComponent()

    expect(unmount).toHaveBeenCalledWith()
  })

  it('should return null in non-development environments', async () => {
    vi.stubEnv('NODE_ENV', 'production')
    vi.resetModules()

    try {
      const { SolidQueryDevtools: ProductionDevtools } = await import('..')
      expect(ProductionDevtools({})).toBeNull()
    } finally {
      vi.resetModules()
    }
  })
})
