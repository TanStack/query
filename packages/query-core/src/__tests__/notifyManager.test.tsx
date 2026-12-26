import { sleep } from '@tanstack/query-test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createNotifyManager,
  defaultScheduler,
  notifyManager,
  subscribeToSnapshot,
} from '../notifyManager'

describe('notifyManager', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('should notify in a microtask by default', async () => {
    const notifyManagerTest = createNotifyManager()
    const callbackSpy = vi.fn<() => void>()
    notifyManagerTest.batchCalls(callbackSpy)()
    expect(callbackSpy).not.toHaveBeenCalled()
    await Promise.resolve()
    expect(callbackSpy).toHaveBeenCalledWith()
  })

  it('should flush nested batches in a microtask by default', async () => {
    const notifyManagerTest = createNotifyManager()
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

    const notifyManagerTest = createNotifyManager()
    const notifySpy = vi.fn<(callback: () => void) => void>()
    notifyManagerTest.setScheduler(customCallback)
    notifyManagerTest.setNotifyFunction(notifySpy)

    notifyManagerTest.batch(notifyManagerTest.batchCalls(vi.fn))

    expect(customCallback).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(0)
    expect(notifySpy).toHaveBeenCalledTimes(1)
  })

  it('should notify if error is thrown', async () => {
    const notifyManagerTest = createNotifyManager()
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
    const notifyManagerTest = createNotifyManager()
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

  it('should batch calls correctly', async () => {
    const notifyManagerTest = createNotifyManager()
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

describe('subscribeToSnapshot', () => {
  const scheduled: Array<() => void> = []

  beforeEach(() => {
    vi.useFakeTimers()
    notifyManager.setScheduler((callback) => {
      scheduled.push(callback)
    })
  })

  afterEach(() => {
    notifyManager.setScheduler(defaultScheduler)
    scheduled.length = 0
    vi.useRealTimers()
  })

  it('should notify once per notify manager flush and follow the configured scheduler', async () => {
    let emit = () => {}
    const onStoreChange = vi.fn<() => void>()
    const unsubscribe = subscribeToSnapshot((listener) => {
      emit = listener
      return () => {}
    }, onStoreChange)

    emit()
    emit()
    emit()
    await vi.advanceTimersByTimeAsync(0)

    expect(onStoreChange).not.toHaveBeenCalled()
    expect(scheduled).toHaveLength(1)

    scheduled.shift()!()
    expect(onStoreChange).toHaveBeenCalledTimes(1)

    emit()
    unsubscribe()
    scheduled.shift()!()
    expect(onStoreChange).toHaveBeenCalledTimes(1)
  })

  it('should notify in the same batch as earlier notify manager callbacks, in order', async () => {
    const calls: Array<string> = []
    let emit = () => {}
    subscribeToSnapshot(
      (listener) => {
        emit = listener
        return () => {}
      },
      () => calls.push('snapshot'),
    )
    const notifyQueryObserver = notifyManager.batchCalls(() =>
      calls.push('query observer'),
    )

    notifyManager.batch(() => {
      notifyQueryObserver()
      emit()
    })
    await vi.advanceTimersByTimeAsync(0)
    expect(scheduled).toHaveLength(1)

    scheduled.shift()!()
    expect(calls).toStrictEqual(['query observer', 'snapshot'])
  })
})
