import { QueryClient } from '@tanstack/vue-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, h, nextTick, shallowRef } from 'vue'
import DevtoolsPanel from '../devtoolsPanel.vue'
import type {
  TanstackQueryDevtoolsPanel,
  TanstackQueryDevtoolsPanelConfig,
} from '@tanstack/query-devtools'
import type { App } from 'vue'
import type { DevtoolsPanelOptions } from '../types'

const { constructorMock, setOnCloseMock, setErrorTypesMock, setThemeMock } =
  vi.hoisted(() => ({
    constructorMock:
      vi.fn<(config: TanstackQueryDevtoolsPanelConfig) => void>(),
    setOnCloseMock: vi.fn<TanstackQueryDevtoolsPanel['setOnClose']>(),
    setErrorTypesMock: vi.fn<TanstackQueryDevtoolsPanel['setErrorTypes']>(),
    setThemeMock: vi.fn<TanstackQueryDevtoolsPanel['setTheme']>(),
  }))

// oxlint-disable-next-line vitest/prefer-import-in-mock -- the mocked devtools classes have '#private' fields, and this environment cannot load the real Solid module
vi.mock('@tanstack/query-devtools', () => {
  class MockDevtoolsPanel {
    constructor(config: TanstackQueryDevtoolsPanelConfig) {
      constructorMock(config)
    }

    setClient = vi.fn<TanstackQueryDevtoolsPanel['setClient']>()
    mount = vi.fn<TanstackQueryDevtoolsPanel['mount']>()
    unmount = vi.fn<TanstackQueryDevtoolsPanel['unmount']>()
    setOnClose = setOnCloseMock
    setErrorTypes = setErrorTypesMock
    setTheme = setThemeMock
  }
  return { TanstackQueryDevtoolsPanel: MockDevtoolsPanel }
})

describe('VueQueryDevtoolsPanel', () => {
  let queryClient: QueryClient
  let app: App | undefined
  let container: HTMLDivElement | undefined

  const renderDevtoolsPanel = (initialProps: DevtoolsPanelOptions) => {
    const props = shallowRef(initialProps)
    container = document.createElement('div')
    app = createApp(() => h(DevtoolsPanel, props.value))
    app.mount(container)
    return props
  }

  beforeEach(() => {
    queryClient = new QueryClient()
  })

  afterEach(() => {
    app?.unmount()
    container?.remove()
    vi.clearAllMocks()
  })

  it('should forward "onClose" to the devtools instance', () => {
    const onClose = vi.fn<() => void>()

    renderDevtoolsPanel({ client: queryClient, onClose })

    expect(setOnCloseMock).toHaveBeenCalledWith(onClose)
  })

  it('should default "onClose" to a no-op function when the prop is omitted', () => {
    renderDevtoolsPanel({ client: queryClient })

    const forwarded = setOnCloseMock.mock.calls[0]![0]
    expect(forwarded).toBeInstanceOf(Function)
    expect(forwarded()).toBeUndefined()
  })

  it('should forward "errorTypes" to the devtools instance', () => {
    const errorTypes = [
      { name: 'Network', initializer: () => new Error('Network') },
    ]

    renderDevtoolsPanel({ client: queryClient, errorTypes })

    expect(setErrorTypesMock).toHaveBeenCalledWith(errorTypes)
  })

  it('should default "errorTypes" to an empty array when the prop is omitted', () => {
    renderDevtoolsPanel({ client: queryClient })

    expect(setErrorTypesMock).toHaveBeenCalledWith([])
  })

  it('should forward "theme" to the devtools instance', () => {
    renderDevtoolsPanel({ client: queryClient, theme: 'dark' })

    expect(setThemeMock).toHaveBeenCalledWith('dark')
  })

  it('should forward an undefined "theme" to the devtools instance when the prop is omitted', () => {
    renderDevtoolsPanel({ client: queryClient })

    expect(setThemeMock).toHaveBeenCalledWith(undefined)
  })

  it('should forward "shadowDOMTarget" to the devtools constructor', () => {
    const shadowDOMTarget = document
      .createElement('div')
      .attachShadow({ mode: 'open' })

    renderDevtoolsPanel({ client: queryClient, shadowDOMTarget })

    expect(constructorMock).toHaveBeenCalledWith(
      expect.objectContaining({ shadowDOMTarget }),
    )
  })

  it('should forward "hideDisabledQueries" to the devtools constructor', () => {
    renderDevtoolsPanel({ client: queryClient, hideDisabledQueries: true })

    expect(constructorMock).toHaveBeenCalledWith(
      expect.objectContaining({ hideDisabledQueries: true }),
    )
  })

  it('should forward "trustedTypesPolicy" to the devtools constructor', () => {
    const trustedTypesPolicy = { createHTML: (html: string) => html }

    renderDevtoolsPanel({ client: queryClient, trustedTypesPolicy })

    expect(constructorMock).toHaveBeenCalledWith(
      expect.objectContaining({ trustedTypesPolicy }),
    )
  })

  it('should forward an "onClose" change to the devtools instance after mount', async () => {
    const props = renderDevtoolsPanel({
      client: queryClient,
      onClose: vi.fn<() => void>(),
    })
    setOnCloseMock.mockClear()

    const onClose = vi.fn<() => void>()
    props.value = { client: queryClient, onClose }
    await nextTick()

    expect(setOnCloseMock).toHaveBeenCalledWith(onClose)
  })

  it('should forward an "errorTypes" change to the devtools instance after mount', async () => {
    const props = renderDevtoolsPanel({ client: queryClient, errorTypes: [] })
    setErrorTypesMock.mockClear()

    const errorTypes = [
      { name: 'Network', initializer: () => new Error('Network') },
    ]
    props.value = { client: queryClient, errorTypes }
    await nextTick()

    expect(setErrorTypesMock).toHaveBeenCalledWith(errorTypes)
  })

  it('should forward a "theme" change to the devtools instance after mount', async () => {
    const props = renderDevtoolsPanel({ client: queryClient, theme: 'light' })
    setThemeMock.mockClear()

    props.value = { client: queryClient, theme: 'dark' }
    await nextTick()

    expect(setThemeMock).toHaveBeenCalledWith('dark')
  })
})
