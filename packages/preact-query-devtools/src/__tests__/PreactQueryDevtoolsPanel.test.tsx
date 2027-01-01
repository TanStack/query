import { QueryClient, QueryClientProvider } from '@tanstack/preact-query'
import { TanstackQueryDevtoolsPanel } from '@tanstack/query-devtools'
import { act, render } from '@testing-library/preact'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { PreactQueryDevtoolsPanel as PreactQueryDevtoolsPanelComponent } from '../PreactQueryDevtoolsPanel'

const mountMock = vi.fn<TanstackQueryDevtoolsPanel['mount']>()
const unmountMock = vi.fn<TanstackQueryDevtoolsPanel['unmount']>()
const setClientMock = vi.fn<TanstackQueryDevtoolsPanel['setClient']>()
const setOnCloseMock = vi.fn<TanstackQueryDevtoolsPanel['setOnClose']>()
const setErrorTypesMock = vi.fn<TanstackQueryDevtoolsPanel['setErrorTypes']>()
const setThemeMock = vi.fn<TanstackQueryDevtoolsPanel['setTheme']>()

// oxlint-disable-next-line vitest/prefer-import-in-mock -- the mocked devtools classes have '#private' fields, and this environment cannot load the real Solid module
vi.mock('@tanstack/query-devtools', () => ({
  TanstackQueryDevtoolsPanel: vi.fn<(this: TanstackQueryDevtoolsPanel) => void>(
    function (this: TanstackQueryDevtoolsPanel) {
      this.mount = mountMock
      this.unmount = unmountMock
      this.setClient = setClientMock
      this.setOnClose = setOnCloseMock
      this.setErrorTypes = setErrorTypesMock
      this.setTheme = setThemeMock
    },
  ),
}))

describe('PreactQueryDevtoolsPanel', () => {
  let PreactQueryDevtoolsPanel: typeof PreactQueryDevtoolsPanelComponent
  let queryClient: QueryClient

  beforeEach(async () => {
    vi.clearAllMocks()
    ;({ PreactQueryDevtoolsPanel } =
      await import('../PreactQueryDevtoolsPanel'))
    queryClient = new QueryClient()
  })

  it('should throw an error if no query client has been set', () => {
    expect(() => render(<PreactQueryDevtoolsPanel />)).toThrow(
      'No QueryClient set, use QueryClientProvider to set one',
    )
  })

  it('should not throw an error if query client is provided via context', () => {
    expect(() =>
      render(
        <QueryClientProvider client={queryClient}>
          <PreactQueryDevtoolsPanel />
        </QueryClientProvider>,
      ),
    ).not.toThrow()
    expect(mountMock).toHaveBeenCalledWith(
      expect.toSatisfy(
        (element) =>
          // oxlint-disable-next-line testing-library/no-node-access -- the devtools mount container has no role or text to query by
          element === document.querySelector('.tsqd-parent-container'),
      ),
    )
  })

  it('should not throw an error if query client is provided via props', () => {
    expect(() =>
      render(<PreactQueryDevtoolsPanel client={queryClient} />),
    ).not.toThrow()
    expect(mountMock).toHaveBeenCalledWith(
      expect.toSatisfy(
        (element) =>
          // oxlint-disable-next-line testing-library/no-node-access -- the devtools mount container has no role or text to query by
          element === document.querySelector('.tsqd-parent-container'),
      ),
    )
  })

  it('should forward "onClose" to the devtools instance', () => {
    const onClose = vi.fn<() => unknown>()

    render(<PreactQueryDevtoolsPanel client={queryClient} onClose={onClose} />)

    expect(setOnCloseMock).toHaveBeenCalledWith(onClose)
  })

  it('should default "onClose" to a no-op function when the prop is omitted', () => {
    render(<PreactQueryDevtoolsPanel client={queryClient} />)

    const forwarded = setOnCloseMock.mock.calls[0]![0]
    expect(forwarded).toBeInstanceOf(Function)
    expect(forwarded()).toBeUndefined()
  })

  it('should forward "errorTypes" to the devtools instance', () => {
    const errorTypes = [
      { name: 'Network', initializer: () => new Error('Network') },
    ]

    render(
      <PreactQueryDevtoolsPanel client={queryClient} errorTypes={errorTypes} />,
    )

    expect(setErrorTypesMock).toHaveBeenCalledWith(errorTypes)
  })

  it('should default "errorTypes" to an empty array when the prop is omitted', () => {
    render(<PreactQueryDevtoolsPanel client={queryClient} />)

    expect(setErrorTypesMock).toHaveBeenCalledWith([])
  })

  it('should forward "theme" to the devtools instance', () => {
    render(<PreactQueryDevtoolsPanel client={queryClient} theme="dark" />)

    expect(setThemeMock).toHaveBeenCalledWith('dark')
  })

  it('should forward an undefined "theme" to the devtools instance when the prop is omitted', () => {
    render(<PreactQueryDevtoolsPanel client={queryClient} />)

    expect(setThemeMock).toHaveBeenCalledWith(undefined)
  })

  it('should forward the resolved "QueryClient" via "setClient"', () => {
    render(<PreactQueryDevtoolsPanel client={queryClient} />)

    expect(setClientMock).toHaveBeenCalledWith(
      expect.toSatisfy((client) => client === queryClient),
    )
  })

  it('should forward "shadowDOMTarget" to the devtools constructor', () => {
    const shadowDOMTarget = document
      .createElement('div')
      .attachShadow({ mode: 'open' })

    render(
      <PreactQueryDevtoolsPanel
        client={queryClient}
        shadowDOMTarget={shadowDOMTarget}
      />,
    )

    expect(TanstackQueryDevtoolsPanel).toHaveBeenCalledWith(
      expect.objectContaining({ shadowDOMTarget }),
    )
  })

  it('should forward "hideDisabledQueries" to the devtools constructor', () => {
    render(
      <PreactQueryDevtoolsPanel
        client={queryClient}
        hideDisabledQueries={true}
      />,
    )

    expect(TanstackQueryDevtoolsPanel).toHaveBeenCalledWith(
      expect.objectContaining({ hideDisabledQueries: true }),
    )
  })

  it('should forward "trustedTypesPolicy" to the devtools constructor', () => {
    const trustedTypesPolicy = { createHTML: (html: string) => html }

    render(
      <PreactQueryDevtoolsPanel
        client={queryClient}
        trustedTypesPolicy={trustedTypesPolicy}
      />,
    )

    expect(TanstackQueryDevtoolsPanel).toHaveBeenCalledWith(
      expect.objectContaining({ trustedTypesPolicy }),
    )
  })

  it('should create the devtools instance only once across re-renders', () => {
    const { rerender } = render(
      <PreactQueryDevtoolsPanel client={queryClient} errorTypes={[]} />,
    )

    rerender(<PreactQueryDevtoolsPanel client={queryClient} errorTypes={[]} />)

    expect(TanstackQueryDevtoolsPanel).toHaveBeenCalledTimes(1)
  })

  it('should forward a "client" change to the devtools instance after mount', () => {
    const nextQueryClient = new QueryClient()
    const { rerender } = render(
      <PreactQueryDevtoolsPanel client={queryClient} />,
    )
    setClientMock.mockClear()

    rerender(<PreactQueryDevtoolsPanel client={nextQueryClient} />)

    expect(setClientMock).toHaveBeenCalledTimes(1)
    expect(setClientMock).toHaveBeenCalledWith(
      expect.toSatisfy((client) => client === nextQueryClient),
    )
  })

  it('should fall back to the context client when the "client" prop is removed after mount', () => {
    const contextQueryClient = new QueryClient()
    const { rerender } = render(
      <QueryClientProvider client={contextQueryClient}>
        <PreactQueryDevtoolsPanel client={queryClient} />
      </QueryClientProvider>,
    )
    setClientMock.mockClear()

    rerender(
      <QueryClientProvider client={contextQueryClient}>
        <PreactQueryDevtoolsPanel />
      </QueryClientProvider>,
    )

    expect(setClientMock).toHaveBeenCalledTimes(1)
    expect(setClientMock).toHaveBeenCalledWith(
      expect.toSatisfy((client) => client === contextQueryClient),
    )
  })

  it('should forward an "onClose" change to the devtools instance after mount', () => {
    const onClose = vi.fn<() => void>()
    const { rerender } = render(
      <PreactQueryDevtoolsPanel client={queryClient} onClose={onClose} />,
    )
    setOnCloseMock.mockClear()

    const nextOnClose = vi.fn<() => void>()
    rerender(
      <PreactQueryDevtoolsPanel client={queryClient} onClose={nextOnClose} />,
    )

    expect(setOnCloseMock).toHaveBeenCalledWith(nextOnClose)
  })

  it('should forward an "errorTypes" change to the devtools instance after mount', () => {
    const { rerender } = render(
      <PreactQueryDevtoolsPanel client={queryClient} errorTypes={[]} />,
    )
    setErrorTypesMock.mockClear()

    const errorTypes = [
      { name: 'Network', initializer: () => new Error('Network') },
    ]
    rerender(
      <PreactQueryDevtoolsPanel client={queryClient} errorTypes={errorTypes} />,
    )

    expect(setErrorTypesMock).toHaveBeenCalledWith(errorTypes)
  })

  it('should forward a "theme" change to the devtools instance after mount', () => {
    const { rerender } = render(
      <PreactQueryDevtoolsPanel client={queryClient} theme="light" />,
    )
    setThemeMock.mockClear()

    rerender(<PreactQueryDevtoolsPanel client={queryClient} theme="dark" />)

    expect(setThemeMock).toHaveBeenCalledWith('dark')
  })

  it('should preserve the default container height when "style" omits "height"', () => {
    const { container } = render(
      <PreactQueryDevtoolsPanel
        client={queryClient}
        style={{ width: '300px' }}
      />,
    )

    // oxlint-disable-next-line testing-library/no-node-access -- the devtools mount container has no role or text to query by
    expect(container.querySelector('.tsqd-parent-container')).toHaveStyle({
      height: '100%',
      display: 'flex',
      'flex-direction': 'column',
      width: '300px',
    })
  })

  it('should let "style" override the default container height on the rendered element', () => {
    const { container } = render(
      <PreactQueryDevtoolsPanel
        client={queryClient}
        style={{ width: '300px', height: '300px' }}
      />,
    )

    // oxlint-disable-next-line testing-library/no-node-access -- the devtools mount container has no role or text to query by
    expect(container.querySelector('.tsqd-parent-container')).toHaveStyle({
      height: '300px',
      width: '300px',
    })
  })

  it('should call "unmount" on the devtools instance when the component unmounts', () => {
    const { unmount } = render(
      <PreactQueryDevtoolsPanel client={queryClient} />,
    )
    act(() => {
      unmount()
    })

    expect(unmountMock).toHaveBeenCalledWith()
  })

  it('should return null in non-development environments', async () => {
    vi.stubEnv('NODE_ENV', 'production')
    vi.resetModules()

    try {
      const { PreactQueryDevtoolsPanel: ProductionDevtoolsPanel } =
        await import('..')
      expect(ProductionDevtoolsPanel({})).toBeNull()
    } finally {
      vi.resetModules()
    }
  })
})
