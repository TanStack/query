import { sleep } from '@tanstack/query-test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defaultScheduler, notifyManager, schedule } from '../notifyManager'

// The notify manager keeps its state in the module, so a fresh one needs a fresh module.
async function createNotifyManager() {
  vi.resetModules()
  return (await import('../notifyManager')).notifyManager
}

describe('notifyManager', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('should notify in a microtask by default', async () => {
    const notifyManagerTest = await createNotifyManager()
    const callbackSpy = vi.fn<() => void>()
    notifyManagerTest.batchCalls(callbackSpy)()
    expect(callbackSpy).not.toHaveBeenCalled()
    await Promise.resolve()
    expect(callbackSpy).toHaveBeenCalledWith()
  })

  it('should flush nested batches in a microtask by default', async () => {
    const notifyManagerTest = await createNotifyManager()
    const callbackScheduleSpy = vi.fn<() => Promise<void>>(() => sleep(20))
    const callbackBatchLevel2Spy = vi
      .fn<() => void>()
      .mockImplementation(() => {
        notifyManagerTest.batchCalls(callbackScheduleSpy)()
      })
    const callbackBatchLevel1Spy = vi
      .fn<() => void>()
      .mockImplementation(() => {
        notifyManagerTest.batch(callbackBatchLevel2Spy)
      })
    notifyManagerTest.batch(callbackBatchLevel1Spy)

    expect(callbackScheduleSpy).not.toHaveBeenCalled()
    await Promise.resolve()
    expect(callbackBatchLevel1Spy).toHaveBeenCalledTimes(1)
    expect(callbackBatchLevel2Spy).toHaveBeenCalledTimes(1)
    expect(callbackScheduleSpy).toHaveBeenCalledTimes(1)
  })

  it('should use a custom scheduler when configured', async () => {
    const customCallback = vi.fn<(callback: () => void) => void>((cb) =>
      queueMicrotask(cb),
    )

    const notifyManagerTest = await createNotifyManager()
    const notifySpy = vi.fn<(callback: () => void) => void>()
    notifyManagerTest.setScheduler(customCallback)
    notifyManagerTest.setNotifyFunction(notifySpy)

    notifyManagerTest.batch(notifyManagerTest.batchCalls(vi.fn))

    expect(customCallback).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(0)
    expect(notifySpy).toHaveBeenCalledTimes(1)
  })

  it('should notify if error is thrown', async () => {
    const notifyManagerTest = await createNotifyManager()
    const notifySpy = vi.fn<(callback: () => void) => void>()

    notifyManagerTest.setNotifyFunction(notifySpy)

    try {
      notifyManagerTest.batch(() => {
        notifyManagerTest.batchCalls(vi.fn)()
        throw new Error('Foo')
      })
    } catch {}

    await vi.advanceTimersByTimeAsync(0)
    expect(notifySpy).toHaveBeenCalledTimes(1)
  })

  it('should use custom batch notify function', async () => {
    const notifyManagerTest = await createNotifyManager()
    const batchNotifySpy = vi.fn<(callback: () => void) => void>((cb) => cb())
    const callbackSpy1 = vi.fn<() => void>()
    const callbackSpy2 = vi.fn<() => void>()

    notifyManagerTest.setBatchNotifyFunction(batchNotifySpy)

    notifyManagerTest.batch(() => {
      notifyManagerTest.batchCalls(callbackSpy1)()
      notifyManagerTest.batchCalls(callbackSpy2)()
    })

    await vi.advanceTimersByTimeAsync(0)
    expect(batchNotifySpy).toHaveBeenCalledWith(expect.any(Function))
    expect(callbackSpy1).toHaveBeenCalledWith()
    expect(callbackSpy2).toHaveBeenCalledWith()
  })

  it('should flush all calls of a tick together, with or without a batch', async () => {
    const notifyManagerTest = await createNotifyManager()
    const batchNotifySpy = vi.fn<(callback: () => void) => void>((cb) => cb())
    const callbackSpy = vi.fn<(value: number) => void>()
    const notify = notifyManagerTest.batchCalls(callbackSpy)

    notifyManagerTest.setBatchNotifyFunction(batchNotifySpy)

    notify(1)
    notifyManagerTest.batch(() => notify(2))
    notify(3)

    await vi.advanceTimersByTimeAsync(0)
    expect(batchNotifySpy).toHaveBeenCalledTimes(1)
    expect(callbackSpy.mock.calls).toStrictEqual([[1], [2], [3]])
  })

  it('should call a callback that was scheduled several times once per flush', async () => {
    const callbackSpy = vi.fn<() => void>()

    schedule(callbackSpy)
    schedule(callbackSpy)
    expect(callbackSpy).not.toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(0)
    expect(callbackSpy).toHaveBeenCalledTimes(1)

    schedule(callbackSpy)
    await vi.advanceTimersByTimeAsync(0)
    expect(callbackSpy).toHaveBeenCalledTimes(2)
  })

  it('should call the remaining callbacks in the next flush when one throws', async () => {
    const notifyManagerTest = await createNotifyManager()
    const flushes: Array<() => void> = []
    const callbackSpy = vi.fn<() => void>()

    notifyManagerTest.setScheduler((flush) => {
      flushes.push(flush)
    })
    notifyManagerTest.batchCalls(() => {
      throw new Error('failed')
    })()
    notifyManagerTest.batchCalls(callbackSpy)()

    expect(flushes.shift()).toThrow('failed')
    expect(callbackSpy).not.toHaveBeenCalled()

    flushes.shift()!()
    expect(callbackSpy).toHaveBeenCalledTimes(1)
  })

  it('should still notify after the scheduler dropped a flush', async () => {
    const notifyManagerTest = await createNotifyManager()
    const callbackSpy = vi.fn<(value: number) => void>()
    const notify = notifyManagerTest.batchCalls(callbackSpy)

    // Fake timers that are removed before they ran drop their callbacks.
    notifyManagerTest.setScheduler(() => {})
    notify(1)
    await vi.advanceTimersByTimeAsync(0)

    notifyManagerTest.setScheduler(defaultScheduler)
    notify(2)
    await vi.advanceTimersByTimeAsync(0)
    expect(callbackSpy.mock.calls).toStrictEqual([[1], [2]])
  })

  it('should notify right away with a synchronous scheduler', async () => {
    const notifyManagerTest = await createNotifyManager()
    const callbackSpy = vi.fn<(value: number) => void>()
    const notify = notifyManagerTest.batchCalls(callbackSpy)

    notifyManagerTest.setScheduler((callback) => callback())

    notify(1)
    expect(callbackSpy.mock.calls).toStrictEqual([[1]])
    notify(2)
    expect(callbackSpy.mock.calls).toStrictEqual([[1], [2]])
  })

  it('should batch calls correctly', async () => {
    const notifyManagerTest = await createNotifyManager()
    const callbackSpy = vi.fn<(a: number, b: string) => void>()

    const batchedFn = notifyManagerTest.batchCalls((a: number, b: string) => {
      callbackSpy(a, b)
    })

    batchedFn(1, 'test')
    await vi.advanceTimersByTimeAsync(0)
    expect(callbackSpy).toHaveBeenCalledWith(1, 'test')
  })

  it('should allow invoking defaultScheduler as a method without Illegal invocation', async () => {
    const originalQueueMicrotask = globalThis.queueMicrotask
    vi.spyOn(globalThis, 'queueMicrotask').mockImplementation(function (
      this: unknown,
      callback: () => void,
    ) {
      if (this !== undefined && this !== globalThis) {
        throw new TypeError('Illegal invocation')
      }
      originalQueueMicrotask(callback)
    })

    vi.resetModules()
    const notifyManagerModule = await import('../notifyManager')
    const callbackSpy = vi.fn<() => void>()

    notifyManagerModule.defaultScheduler(callbackSpy)

    expect(callbackSpy).not.toHaveBeenCalled()
    await Promise.resolve()
    expect(callbackSpy).toHaveBeenCalledTimes(1)
    expect(callbackSpy).toHaveBeenCalledWith()
  })

  it('should delegate defaultScheduler and notifyManager to globalThis.queueMicrotask', async () => {
    const queueMicrotaskSpy = vi.spyOn(globalThis, 'queueMicrotask')
    const defaultSchedulerCallbackSpy = vi.fn<() => void>()
    const notifyManagerCallbackSpy = vi.fn<() => void>()

    defaultScheduler(defaultSchedulerCallbackSpy)
    notifyManager.batchCalls(notifyManagerCallbackSpy)()

    expect(queueMicrotaskSpy).toHaveBeenCalledTimes(2)
    expect(queueMicrotaskSpy).toHaveBeenNthCalledWith(
      1,
      defaultSchedulerCallbackSpy,
    )
    expect(queueMicrotaskSpy).toHaveBeenNthCalledWith(2, expect.any(Function))

    await Promise.resolve()
    expect(defaultSchedulerCallbackSpy).toHaveBeenCalledTimes(1)
    expect(defaultSchedulerCallbackSpy).toHaveBeenCalledWith()
    expect(notifyManagerCallbackSpy).toHaveBeenCalledTimes(1)
    expect(notifyManagerCallbackSpy).toHaveBeenCalledWith()
  })
})
