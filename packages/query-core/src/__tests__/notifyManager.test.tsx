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

  it('should use default notifyFn', async () => {
    const notifyManagerTest = createNotifyManager()
    const callbackSpy = vi.fn<() => void>()
    notifyManagerTest.schedule(callbackSpy)
    await vi.advanceTimersByTimeAsync(0)
    expect(callbackSpy).toHaveBeenCalledWith()
  })

  it('should use default batchNotifyFn', async () => {
    const notifyManagerTest = createNotifyManager()
    const callbackScheduleSpy = vi.fn<() => Promise<void>>(() => sleep(20))
    const callbackBatchLevel2Spy = vi
      .fn<() => void>()
      .mockImplementation(() => {
        notifyManagerTest.schedule(callbackScheduleSpy)
      })
    const callbackBatchLevel1Spy = vi
      .fn<() => void>()
      .mockImplementation(() => {
        notifyManagerTest.batch(callbackBatchLevel2Spy)
      })
    notifyManagerTest.batch(callbackBatchLevel1Spy)

    await vi.advanceTimersByTimeAsync(0)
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

    notifyManagerTest.batch(() => notifyManagerTest.schedule(vi.fn))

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
        notifyManagerTest.schedule(vi.fn)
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
      notifyManagerTest.schedule(callbackSpy1)
      notifyManagerTest.schedule(callbackSpy2)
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
