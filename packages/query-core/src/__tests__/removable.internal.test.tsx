import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Removable } from '../removable'
import { timeoutManager } from '../timeoutManager'
import type { TimeoutCallback, TimeoutProvider } from '../timeoutManager'

class RemovableTest extends Removable {
  options: { gcTime?: number } = {}
  observers: Array<unknown> = []
  optionalRemoveSpy = vi.fn<() => void>()

  // Expose the protected members so they can be exercised directly.
  callScheduleGc(): void {
    this.scheduleGc()
  }

  setGcTime(gcTime: number | undefined): void {
    this.options = { gcTime }
  }

  protected optionalRemove(): void {
    this.optionalRemoveSpy()
  }
}

describe('Removable', () => {
  function createMockProvider() {
    return {
      setTimeout: vi.fn<TimeoutProvider<number>['setTimeout']>(
        (_callback: TimeoutCallback, _delay: number) => 123,
      ),
      clearTimeout: vi.fn<TimeoutProvider<number>['clearTimeout']>(),
      setInterval: vi.fn<TimeoutProvider<number>['setInterval']>(
        (_callback: TimeoutCallback, _delay: number) => 456,
      ),
      clearInterval: vi.fn<TimeoutProvider<number>['clearInterval']>(),
    }
  }

  let provider: ReturnType<typeof createMockProvider>

  beforeEach(() => {
    provider = createMockProvider()
    timeoutManager.setTimeoutProvider(provider)
  })

  afterEach(() => {
    timeoutManager.setTimeoutProvider(globalThis)
    vi.restoreAllMocks()
  })

  describe('gcTime', () => {
    it('should default to 5 minutes when the options contain no gcTime', () => {
      const removable = new RemovableTest()

      removable.setGcTime(undefined)

      expect(removable.gcTime).toBe(5 * 60 * 1000)
    })

    it('should use the provided gcTime when it is larger than the default', () => {
      const removable = new RemovableTest()

      removable.setGcTime(10 * 60 * 1000)

      expect(removable.gcTime).toBe(10 * 60 * 1000)
    })

    it('should use an explicit gcTime even when it is smaller than the default', () => {
      const removable = new RemovableTest()

      removable.setGcTime(1000)

      expect(removable.gcTime).toBe(1000)
    })

    it('should replace a larger gcTime with a smaller one', () => {
      const removable = new RemovableTest()

      removable.setGcTime(10 * 60 * 1000)
      removable.setGcTime(1000)

      expect(removable.gcTime).toBe(1000)
    })

    it('should go back to the default when later options contain no gcTime', () => {
      const removable = new RemovableTest()

      removable.setGcTime(10 * 60 * 1000)
      removable.setGcTime(undefined)

      expect(removable.gcTime).toBe(5 * 60 * 1000)
    })
  })

  describe('scheduleGc', () => {
    it('should schedule optionalRemove after a valid gcTime', () => {
      const removable = new RemovableTest()
      removable.setGcTime(1000)

      removable.callScheduleGc()

      expect(provider.setTimeout).toHaveBeenCalledTimes(1)
      expect(provider.setTimeout).toHaveBeenCalledWith(
        expect.any(Function),
        1000,
      )

      // The scheduled callback should invoke optionalRemove.
      const [scheduledCallback] = provider.setTimeout.mock.lastCall ?? []
      expect(removable.optionalRemoveSpy).toHaveBeenCalledTimes(0)
      scheduledCallback?.()
      expect(removable.optionalRemoveSpy).toHaveBeenCalledTimes(1)
    })

    it('should not schedule when gcTime is not a valid timeout', () => {
      const removable = new RemovableTest()
      removable.setGcTime(Infinity)

      removable.callScheduleGc()

      expect(provider.setTimeout).not.toHaveBeenCalled()
    })

    it('should clear a previously scheduled timeout before scheduling a new one', () => {
      const removable = new RemovableTest()
      removable.setGcTime(1000)

      removable.callScheduleGc()
      removable.callScheduleGc()

      // The second schedule clears the first timer before setting a new one.
      expect(provider.clearTimeout).toHaveBeenCalledWith(123)
      expect(provider.setTimeout).toHaveBeenCalledTimes(2)
    })
  })

  describe('destroy', () => {
    it('should clear the scheduled gc timeout', () => {
      const removable = new RemovableTest()
      removable.setGcTime(1000)
      removable.callScheduleGc()

      removable.destroy()

      expect(provider.clearTimeout).toHaveBeenCalledWith(123)
    })
  })
})
