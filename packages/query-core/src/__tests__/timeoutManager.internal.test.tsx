import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { MockInstance } from 'vitest'
import type * as Core from '..'
import type { TimeoutCallback, TimeoutProvider } from '../timeoutManager'

describe('timeoutManager', () => {
  function createMockProvider(name: string = 'custom') {
    return {
      __TEST_ONLY__name: name,
      setTimeout: vi.fn<TimeoutProvider<number>['setTimeout']>(() => 123),
      clearTimeout: vi.fn<TimeoutProvider<number>['clearTimeout']>(),
      setInterval: vi.fn<TimeoutProvider<number>['setInterval']>(() => 456),
      clearInterval: vi.fn<TimeoutProvider<number>['clearInterval']>(),
    }
  }

  let core: typeof Core
  let manager: typeof core.timeoutManager
  let consoleErrorMock: MockInstance<typeof console.error>

  beforeEach(async () => {
    // The timeout manager keeps its state in the module, so a fresh one needs a fresh module
    vi.resetModules()
    core = await import('..')
    manager = core.timeoutManager
    consoleErrorMock = vi.spyOn(console, 'error')
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
    vi.resetModules()
  })

  it('returns no timer handle with the default provider on the server', () => {
    core.environmentManager.setIsServer(() => true)

    const callback = vi.fn<TimeoutCallback>()
    expect(manager.setTimeout(callback, 100)).toBeUndefined()
    expect(manager.setInterval(callback, 100)).toBeUndefined()
  })

  it('should proxy calls to globalThis setTimeout/clearTimeout by default', () => {
    const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout')
    const clearTimeoutSpy = vi.spyOn(globalThis, 'clearTimeout')
    const setIntervalSpy = vi.spyOn(globalThis, 'setInterval')
    const clearIntervalSpy = vi.spyOn(globalThis, 'clearInterval')

    const callback = vi.fn<TimeoutCallback>()
    const timeoutId = manager.setTimeout(callback, 100)
    expect(setTimeoutSpy).toHaveBeenCalledWith(callback, 100)
    clearTimeout(Number(timeoutId))

    manager.clearTimeout(200)
    expect(clearTimeoutSpy).toHaveBeenCalledWith(200)

    const intervalId = manager.setInterval(callback, 300)
    expect(setIntervalSpy).toHaveBeenCalledWith(callback, 300)
    clearInterval(Number(intervalId))

    manager.clearInterval(400)
    expect(clearIntervalSpy).toHaveBeenCalledWith(400)
  })

  describe('setTimeoutProvider', () => {
    it('should mark new data stale when the provider skipped the first timer', () => {
      vi.useFakeTimers()
      const provider = createMockProvider()
      provider.setTimeout
        .mockReturnValueOnce(undefined)
        .mockImplementation((callback, delay) =>
          window.setTimeout(callback, delay),
        )
      manager.setTimeoutProvider(provider)
      const client = new core.QueryClient()
      const queryKey = ['issues']
      const observer = new core.QueryObserver(client, {
        queryKey,
        queryFn: () => 'data',
        initialData: 'first',
        gcTime: Infinity,
        staleTime: 20,
      })
      const unsubscribe = observer.subscribe(core.noop)

      vi.advanceTimersByTime(10)
      client.setQueryData(queryKey, 'second')
      vi.advanceTimersByTime(11)
      expect(observer.getCurrentResult().isStale).toBe(false)
      vi.advanceTimersByTime(10)
      expect(observer.getCurrentResult().isStale).toBe(true)

      unsubscribe()
    })

    it('should clear the GC timer only once when two observers subscribe', () => {
      const provider = createMockProvider()
      provider.setTimeout.mockReturnValue(0)
      manager.setTimeoutProvider(provider)
      const client = new core.QueryClient()
      const options = {
        queryKey: ['issues'],
        queryFn: () => 'data',
        initialData: 'data',
        staleTime: Infinity,
      }

      new core.QueryObserver(client, options).subscribe(core.noop)
      new core.QueryObserver(client, options).subscribe(core.noop)
      client.clear()

      expect(provider.clearTimeout).toHaveBeenCalledExactlyOnceWith(0)
      expect(provider.clearInterval).not.toHaveBeenCalled()
    })

    it('should clear stale and polling timers only once when a query is disabled', () => {
      const provider = createMockProvider()
      provider.setInterval.mockReturnValue(0)
      manager.setTimeoutProvider(provider)
      const options = {
        queryKey: ['issues'],
        queryFn: () => 'data',
        initialData: 'data',
        gcTime: Infinity,
        staleTime: 60_000,
        refetchInterval: 1000,
      }
      const observer = new core.QueryObserver(new core.QueryClient(), options)
      const unsubscribe = observer.subscribe(core.noop)

      observer.setOptions({ ...options, enabled: false })
      unsubscribe()

      expect(provider.clearTimeout).toHaveBeenCalledExactlyOnceWith(123)
      expect(provider.clearInterval).toHaveBeenCalledExactlyOnceWith(0)
    })

    it('should proxy calls to the configured timeout provider', () => {
      const customProvider = createMockProvider()
      manager.setTimeoutProvider(customProvider)

      const callback = vi.fn<TimeoutCallback>()

      manager.setTimeout(callback, 100)
      expect(customProvider.setTimeout).toHaveBeenCalledWith(callback, 100)

      manager.clearTimeout(999)
      expect(customProvider.clearTimeout).toHaveBeenCalledWith(999)

      manager.setInterval(callback, 200)
      expect(customProvider.setInterval).toHaveBeenCalledWith(callback, 200)

      manager.clearInterval(888)
      expect(customProvider.clearInterval).toHaveBeenCalledWith(888)
    })

    it('should warn when switching providers after making call', () => {
      // 1. switching before making any calls does not warn
      const customProvider = createMockProvider()
      manager.setTimeoutProvider(customProvider)
      expect(consoleErrorMock).not.toHaveBeenCalled()

      // Make a call. The next switch should warn
      manager.setTimeout(vi.fn(), 100)

      // 2. switching after making a call should warn
      const customProvider2 = createMockProvider('custom2')
      manager.setTimeoutProvider(customProvider2)
      expect(consoleErrorMock).toHaveBeenCalledTimes(1)
      expect(consoleErrorMock).toHaveBeenCalledWith(
        expect.stringMatching(
          /\[timeoutManager\]: Switching .* might result in unexpected behavior\..*/,
        ),
        { previous: customProvider, provider: customProvider2 },
      )

      // 3. Switching again with no intermediate calls should not warn
      consoleErrorMock.mockClear()
      const customProvider3 = createMockProvider('custom3')
      manager.setTimeoutProvider(customProvider3)
      expect(consoleErrorMock).not.toHaveBeenCalled()
    })
  })
})
