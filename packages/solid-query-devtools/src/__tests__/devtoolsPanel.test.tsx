import { render } from '@solidjs/testing-library'
import { TanstackQueryDevtoolsPanel } from '@tanstack/query-devtools'
import { QueryClient, QueryClientProvider } from '@tanstack/solid-query'
import { createSignal } from 'solid-js'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import SolidQueryDevtoolsPanel from '../devtoolsPanel'
import type {
  DevtoolsErrorType,
  TanstackQueryDevtoolsPanelConfig,
  Theme,
} from '@tanstack/query-devtools'

vi.mock(import('@tanstack/query-devtools'), async (importOriginal) => {
  const actual = await importOriginal()
  const MockTanstackQueryDevtoolsPanel = vi.fn<
    (config: TanstackQueryDevtoolsPanelConfig) => TanstackQueryDevtoolsPanel
  >(function (config) {
    return new actual.TanstackQueryDevtoolsPanel(config)
  })
  MockTanstackQueryDevtoolsPanel.prototype =
    actual.TanstackQueryDevtoolsPanel.prototype
  return {
    ...actual,
    TanstackQueryDevtoolsPanel:
      MockTanstackQueryDevtoolsPanel as unknown as typeof actual.TanstackQueryDevtoolsPanel,
  }
})

describe('SolidQueryDevtoolsPanel', () => {
  let queryClient: QueryClient

  beforeEach(() => {
    queryClient = new QueryClient()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('should throw an error if no query client has been set', () => {
    expect(() => render(() => <SolidQueryDevtoolsPanel />)).toThrow(
      'No QueryClient set, use QueryClientProvider to set one',
    )
  })

  it('should not throw an error if query client is provided via context', () => {
    const mount = vi.spyOn(TanstackQueryDevtoolsPanel.prototype, 'mount')

    expect(() =>
      render(() => (
        <QueryClientProvider client={queryClient}>
          <SolidQueryDevtoolsPanel />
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
    const mount = vi.spyOn(TanstackQueryDevtoolsPanel.prototype, 'mount')

    expect(() =>
      render(() => <SolidQueryDevtoolsPanel client={queryClient} />),
    ).not.toThrow()
    expect(mount).toHaveBeenCalledWith(
      expect.toSatisfy(
        (element) =>
          element === document.querySelector('.tsqd-parent-container'),
      ),
    )
  })

  it('should forward "onClose" to the devtools instance', () => {
    const setOnClose = vi.spyOn(
      TanstackQueryDevtoolsPanel.prototype,
      'setOnClose',
    )
    const onClose = vi.fn<() => void>()

    render(() => (
      <SolidQueryDevtoolsPanel client={queryClient} onClose={onClose} />
    ))

    expect(setOnClose).toHaveBeenCalledWith(onClose)
  })

  it('should default "onClose" to a no-op function when the prop is omitted', () => {
    const setOnClose = vi.spyOn(
      TanstackQueryDevtoolsPanel.prototype,
      'setOnClose',
    )
    render(() => <SolidQueryDevtoolsPanel client={queryClient} />)

    const forwarded = setOnClose.mock.calls[0]![0]
    expect(forwarded).toBeInstanceOf(Function)
    expect(forwarded()).toBeUndefined()
  })

  it('should forward "errorTypes" to the devtools instance', () => {
    const setErrorTypes = vi.spyOn(
      TanstackQueryDevtoolsPanel.prototype,
      'setErrorTypes',
    )
    const errorTypes = [
      { name: 'Network', initializer: () => new Error('Network') },
    ]

    render(() => (
      <SolidQueryDevtoolsPanel client={queryClient} errorTypes={errorTypes} />
    ))

    expect(setErrorTypes).toHaveBeenCalledWith(errorTypes)
  })

  it('should default "errorTypes" to an empty array when the prop is omitted', () => {
    const setErrorTypes = vi.spyOn(
      TanstackQueryDevtoolsPanel.prototype,
      'setErrorTypes',
    )
    render(() => <SolidQueryDevtoolsPanel client={queryClient} />)

    expect(setErrorTypes).toHaveBeenCalledWith([])
  })

  it('should forward "theme" to the devtools instance', () => {
    const setTheme = vi.spyOn(TanstackQueryDevtoolsPanel.prototype, 'setTheme')
    render(() => <SolidQueryDevtoolsPanel client={queryClient} theme="dark" />)

    expect(setTheme).toHaveBeenCalledWith('dark')
  })

  it('should forward an undefined "theme" to the devtools instance when the prop is omitted', () => {
    const setTheme = vi.spyOn(TanstackQueryDevtoolsPanel.prototype, 'setTheme')
    render(() => <SolidQueryDevtoolsPanel client={queryClient} />)

    expect(setTheme).toHaveBeenCalledWith(undefined)
  })

  it('should forward the resolved "QueryClient" via "setClient"', () => {
    const setClient = vi.spyOn(
      TanstackQueryDevtoolsPanel.prototype,
      'setClient',
    )
    render(() => <SolidQueryDevtoolsPanel client={queryClient} />)

    expect(setClient).toHaveBeenCalledWith(
      expect.toSatisfy((client) => client === queryClient),
    )
  })

  it('should forward "shadowDOMTarget" to the devtools constructor', () => {
    const shadowDOMTarget = document
      .createElement('div')
      .attachShadow({ mode: 'open' })

    render(() => (
      <SolidQueryDevtoolsPanel
        client={queryClient}
        shadowDOMTarget={shadowDOMTarget}
      />
    ))

    expect(TanstackQueryDevtoolsPanel).toHaveBeenLastCalledWith(
      expect.objectContaining({ shadowDOMTarget }),
    )
  })

  it('should forward "hideDisabledQueries" to the devtools constructor', () => {
    render(() => (
      <SolidQueryDevtoolsPanel
        client={queryClient}
        hideDisabledQueries={true}
      />
    ))

    expect(TanstackQueryDevtoolsPanel).toHaveBeenLastCalledWith(
      expect.objectContaining({ hideDisabledQueries: true }),
    )
  })

  it('should forward "trustedTypesPolicy" to the devtools constructor', () => {
    const trustedTypesPolicy = { createHTML: (html: string) => html }

    render(() => (
      <SolidQueryDevtoolsPanel
        client={queryClient}
        trustedTypesPolicy={trustedTypesPolicy}
      />
    ))

    expect(TanstackQueryDevtoolsPanel).toHaveBeenLastCalledWith(
      expect.objectContaining({ trustedTypesPolicy }),
    )
  })

  it('should forward a "client" change to the devtools instance after mount', () => {
    const setClient = vi.spyOn(
      TanstackQueryDevtoolsPanel.prototype,
      'setClient',
    )
    const nextQueryClient = new QueryClient()
    const [client, setClientSignal] = createSignal(queryClient)

    render(() => <SolidQueryDevtoolsPanel client={client()} />)
    setClient.mockClear()

    setClientSignal(nextQueryClient)
    expect(setClient).toHaveBeenCalledTimes(1)
    expect(setClient).toHaveBeenCalledWith(
      expect.toSatisfy((client) => client === nextQueryClient),
    )
  })

  it('should fall back to the context client when the "client" prop is removed after mount', () => {
    const setClient = vi.spyOn(
      TanstackQueryDevtoolsPanel.prototype,
      'setClient',
    )
    const contextQueryClient = new QueryClient()
    const [client, setClientSignal] = createSignal<QueryClient | undefined>(
      queryClient,
    )

    render(() => (
      <QueryClientProvider client={contextQueryClient}>
        <SolidQueryDevtoolsPanel client={client()} />
      </QueryClientProvider>
    ))
    setClient.mockClear()

    setClientSignal(undefined)
    expect(setClient).toHaveBeenCalledTimes(1)
    expect(setClient).toHaveBeenCalledWith(
      expect.toSatisfy((client) => client === contextQueryClient),
    )
  })

  it('should forward an "onClose" change to the devtools instance after mount', () => {
    const setOnClose = vi.spyOn(
      TanstackQueryDevtoolsPanel.prototype,
      'setOnClose',
    )
    const [onClose, setOnCloseSignal] = createSignal(vi.fn<() => void>())

    render(() => (
      <SolidQueryDevtoolsPanel client={queryClient} onClose={onClose()} />
    ))
    setOnClose.mockClear()

    const nextOnClose = vi.fn<() => void>()
    setOnCloseSignal(() => nextOnClose)
    expect(setOnClose).toHaveBeenCalledWith(nextOnClose)
  })

  it('should forward an "errorTypes" change to the devtools instance after mount', () => {
    const setErrorTypes = vi.spyOn(
      TanstackQueryDevtoolsPanel.prototype,
      'setErrorTypes',
    )
    const [errorTypes, setErrorTypesSignal] = createSignal<
      Array<DevtoolsErrorType>
    >([])

    render(() => (
      <SolidQueryDevtoolsPanel client={queryClient} errorTypes={errorTypes()} />
    ))
    setErrorTypes.mockClear()

    const nextErrorTypes = [
      { name: 'Network', initializer: () => new Error('Network') },
    ]
    setErrorTypesSignal(nextErrorTypes)
    expect(setErrorTypes).toHaveBeenCalledWith(nextErrorTypes)
  })

  it('should forward a "theme" change to the devtools instance after mount', () => {
    const setTheme = vi.spyOn(TanstackQueryDevtoolsPanel.prototype, 'setTheme')
    const [theme, setThemeSignal] = createSignal<Theme>('light')

    render(() => (
      <SolidQueryDevtoolsPanel client={queryClient} theme={theme()} />
    ))
    setTheme.mockClear()

    setThemeSignal('dark')
    expect(setTheme).toHaveBeenCalledWith('dark')
  })

  it('should preserve the default container height when "style" omits "height"', () => {
    const { container } = render(() => (
      <SolidQueryDevtoolsPanel
        client={queryClient}
        style={{ width: '300px' }}
      />
    ))

    expect(container.querySelector('.tsqd-parent-container')).toHaveStyle({
      height: '100%',
      display: 'flex',
      'flex-direction': 'column',
      width: '300px',
    })
  })

  it('should let "style" override the default container height on the rendered element', () => {
    const { container } = render(() => (
      <SolidQueryDevtoolsPanel
        client={queryClient}
        style={{ width: '300px', height: '300px' }}
      />
    ))

    expect(container.querySelector('.tsqd-parent-container')).toHaveStyle({
      height: '300px',
      width: '300px',
    })
  })

  it('should call "unmount" on the devtools instance when the component unmounts', () => {
    const unmount = vi.spyOn(TanstackQueryDevtoolsPanel.prototype, 'unmount')
    const { unmount: unmountComponent } = render(() => (
      <SolidQueryDevtoolsPanel client={queryClient} />
    ))
    unmountComponent()

    expect(unmount).toHaveBeenCalledWith()
  })

  it('should return null in non-development environments', async () => {
    vi.stubEnv('NODE_ENV', 'production')
    vi.resetModules()

    try {
      const { SolidQueryDevtoolsPanel: ProductionDevtoolsPanel } =
        await import('..')
      expect(ProductionDevtoolsPanel({})).toBeNull()
    } finally {
      vi.resetModules()
    }
  })
})
