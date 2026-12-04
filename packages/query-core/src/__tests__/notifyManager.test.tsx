import { sleep } from '@tanstack/query-test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createNotifyManager } from '../notifyManager'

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

  it('should coalesce multiple top-level batch calls in the same synchronous tick', async () => {
    const notifyManagerTest = createNotifyManager()
    const scheduleSpy = vi.fn<(cb: () => void) => void>((cb) => {
      setTimeout(cb, 0)
    })
    const batchNotifySpy = vi.fn<(cb: () => void) => void>((cb) => cb())
    const order: Array<string> = []

    notifyManagerTest.setScheduler(scheduleSpy)
    notifyManagerTest.setBatchNotifyFunction(batchNotifySpy)

    notifyManagerTest.batch(() => {
      notifyManagerTest.schedule(() => order.push('batch1-a'))
      notifyManagerTest.schedule(() => order.push('batch1-b'))
    })
    notifyManagerTest.batch(() => {
      notifyManagerTest.schedule(() => order.push('batch2-a'))
    })
    notifyManagerTest.batch(() => {
      notifyManagerTest.schedule(() => order.push('batch3-a'))
    })

    expect(scheduleSpy).toHaveBeenCalledTimes(1)
    expect(batchNotifySpy).toHaveBeenCalledTimes(0)

    await vi.advanceTimersByTimeAsync(0)

    expect(scheduleSpy).toHaveBeenCalledTimes(1)
    expect(batchNotifySpy).toHaveBeenCalledTimes(1)
    expect(order).toStrictEqual([
      'batch1-a',
      'batch1-b',
      'batch2-a',
      'batch3-a',
    ])
  })

  it('should coalesce unbatched schedule and batchCalls calls in the same synchronous tick', async () => {
    const notifyManagerTest = createNotifyManager()
    const scheduleSpy = vi.fn<(cb: () => void) => void>((cb) => {
      setTimeout(cb, 0)
    })
    const batchNotifySpy = vi.fn<(cb: () => void) => void>((cb) => cb())
    const order: Array<string> = []

    notifyManagerTest.setScheduler(scheduleSpy)
    notifyManagerTest.setBatchNotifyFunction(batchNotifySpy)

    const batchedPush = notifyManagerTest.batchCalls((label: string) => {
      order.push(label)
    })

    notifyManagerTest.schedule(() => order.push('schedule-1'))
    batchedPush('batchCalls-1')
    notifyManagerTest.schedule(() => order.push('schedule-2'))
    batchedPush('batchCalls-2')

    expect(scheduleSpy).toHaveBeenCalledTimes(1)

    await vi.advanceTimersByTimeAsync(0)

    expect(scheduleSpy).toHaveBeenCalledTimes(1)
    expect(batchNotifySpy).toHaveBeenCalledTimes(1)
    expect(order).toStrictEqual([
      'schedule-1',
      'batchCalls-1',
      'schedule-2',
      'batchCalls-2',
    ])
  })

  it('should coalesce mixed batch, schedule, and batchCalls calls in FIFO order', async () => {
    const notifyManagerTest = createNotifyManager()
    const scheduleSpy = vi.fn<(cb: () => void) => void>((cb) => {
      setTimeout(cb, 0)
    })
    const batchNotifySpy = vi.fn<(cb: () => void) => void>((cb) => cb())
    const order: Array<string> = []

    notifyManagerTest.setScheduler(scheduleSpy)
    notifyManagerTest.setBatchNotifyFunction(batchNotifySpy)

    const batchedPush = notifyManagerTest.batchCalls((label: string) => {
      order.push(label)
    })

    notifyManagerTest.schedule(() => order.push('schedule-1'))
    notifyManagerTest.batch(() => {
      notifyManagerTest.schedule(() => order.push('batch1-a'))
      batchedPush('batch1-b')
    })
    batchedPush('batchCalls-1')
    notifyManagerTest.batch(() => {
      notifyManagerTest.schedule(() => order.push('batch2-a'))
    })

    expect(scheduleSpy).toHaveBeenCalledTimes(1)

    await vi.advanceTimersByTimeAsync(0)

    expect(scheduleSpy).toHaveBeenCalledTimes(1)
    expect(batchNotifySpy).toHaveBeenCalledTimes(1)
    expect(order).toStrictEqual([
      'schedule-1',
      'batch1-a',
      'batch1-b',
      'batchCalls-1',
      'batch2-a',
    ])
  })

  it('should not wedge when fake timers drop a pending flush without running it', async () => {
    const notifyManagerTest = createNotifyManager()
    const droppedCallback = vi.fn<() => void>()
    const nextCallback = vi.fn<() => void>()

    notifyManagerTest.batch(() => {
      notifyManagerTest.schedule(droppedCallback)
    })

    // Simulate a test ending with fake timers active and never flushing them
    vi.clearAllTimers()
    vi.useRealTimers()
    await Promise.resolve()

    vi.useFakeTimers()
    notifyManagerTest.batch(() => {
      notifyManagerTest.schedule(nextCallback)
    })

    await vi.advanceTimersByTimeAsync(0)

    expect(droppedCallback).not.toHaveBeenCalled()
    expect(nextCallback).toHaveBeenCalledTimes(1)
  })

  it('should support synchronous custom schedulers without double-running or flushing early', () => {
    const notifyManagerTest = createNotifyManager()
    const scheduleSpy = vi.fn<(cb: () => void) => void>((cb) => cb())
    const batchNotifySpy = vi.fn<(cb: () => void) => void>((cb) => cb())
    const order: Array<string> = []

    notifyManagerTest.setScheduler(scheduleSpy)
    notifyManagerTest.setBatchNotifyFunction(batchNotifySpy)

    notifyManagerTest.batch(() => {
      notifyManagerTest.schedule(() => order.push('first-a'))
      notifyManagerTest.batch(() => {
        notifyManagerTest.schedule(() => order.push('first-b'))
      })
      expect(order).toStrictEqual([])
      expect(scheduleSpy).toHaveBeenCalledTimes(0)
    })

    expect(scheduleSpy).toHaveBeenCalledTimes(1)
    expect(batchNotifySpy).toHaveBeenCalledTimes(1)
    expect(order).toStrictEqual(['first-a', 'first-b'])

    notifyManagerTest.batch(() => {
      notifyManagerTest.schedule(() => order.push('second-a'))
    })

    expect(scheduleSpy).toHaveBeenCalledTimes(2)
    expect(batchNotifySpy).toHaveBeenCalledTimes(2)
    expect(order).toStrictEqual(['first-a', 'first-b', 'second-a'])
  })

  it('should handle re-entrant scheduling during a synchronous custom scheduler flush', () => {
    const notifyManagerTest = createNotifyManager()
    const scheduleSpy = vi.fn<(cb: () => void) => void>((cb) => cb())
    const order: Array<string> = []

    notifyManagerTest.setScheduler(scheduleSpy)

    notifyManagerTest.batch(() => {
      notifyManagerTest.schedule(() => {
        order.push('first-a')
        notifyManagerTest.schedule(() => order.push('reentrant'))
      })
      notifyManagerTest.schedule(() => order.push('first-b'))
    })

    expect(scheduleSpy).toHaveBeenCalledTimes(2)
    expect(order).toStrictEqual(['first-a', 'reentrant', 'first-b'])
  })

  it('should queue re-entrant schedule and batch calls during flush for the next tick', async () => {
    const notifyManagerTest = createNotifyManager()
    const scheduleSpy = vi.fn<(cb: () => void) => void>((cb) => {
      setTimeout(cb, 0)
    })
    const batchNotifySpy = vi.fn<(cb: () => void) => void>((cb) => cb())
    const order: Array<string> = []

    notifyManagerTest.setScheduler(scheduleSpy)
    notifyManagerTest.setBatchNotifyFunction(batchNotifySpy)

    notifyManagerTest.batch(() => {
      notifyManagerTest.schedule(() => {
        order.push('tick1-a')
        notifyManagerTest.schedule(() => order.push('tick2-a'))
      })
      notifyManagerTest.schedule(() => {
        order.push('tick1-b')
        notifyManagerTest.batch(() => {
          notifyManagerTest.schedule(() => order.push('tick2-b'))
        })
      })
    })

    expect(scheduleSpy).toHaveBeenCalledTimes(1)

    await vi.runOnlyPendingTimersAsync()

    expect(order).toStrictEqual(['tick1-a', 'tick1-b'])
    expect(scheduleSpy).toHaveBeenCalledTimes(2)
    expect(batchNotifySpy).toHaveBeenCalledTimes(1)

    await vi.runOnlyPendingTimersAsync()

    expect(order).toStrictEqual(['tick1-a', 'tick1-b', 'tick2-a', 'tick2-b'])
    expect(scheduleSpy).toHaveBeenCalledTimes(2)
    expect(batchNotifySpy).toHaveBeenCalledTimes(2)
  })

  it('should recover cleanly when a callback throws during batchNotifyFn', async () => {
    const notifyManagerTest = createNotifyManager()
    const batchNotifySpy = vi.fn<(cb: () => void) => void>((cb) => cb())
    const afterErrorCallback = vi.fn<() => void>()

    notifyManagerTest.setBatchNotifyFunction(batchNotifySpy)

    notifyManagerTest.batch(() => {
      notifyManagerTest.schedule(() => {
        throw new Error('flush failure')
      })
    })

    expect(() => vi.advanceTimersByTime(0)).toThrow('flush failure')

    notifyManagerTest.batch(() => {
      notifyManagerTest.schedule(afterErrorCallback)
    })

    await vi.advanceTimersByTimeAsync(0)

    expect(afterErrorCallback).toHaveBeenCalledTimes(1)
    expect(batchNotifySpy).toHaveBeenCalledTimes(2)
  })

  it('should still coalesce and flush callbacks when a subsequent batch in the same tick throws', async () => {
    const notifyManagerTest = createNotifyManager()
    const scheduleSpy = vi.fn<(cb: () => void) => void>((cb) => {
      setTimeout(cb, 0)
    })
    const batchNotifySpy = vi.fn<(cb: () => void) => void>((cb) => cb())
    const order: Array<string> = []

    notifyManagerTest.setScheduler(scheduleSpy)
    notifyManagerTest.setBatchNotifyFunction(batchNotifySpy)

    notifyManagerTest.batch(() => {
      notifyManagerTest.schedule(() => order.push('batch1'))
    })

    expect(() => {
      notifyManagerTest.batch(() => {
        notifyManagerTest.schedule(() => order.push('batch2-before-throw'))
        throw new Error('batch failure')
      })
    }).toThrow('batch failure')

    await vi.advanceTimersByTimeAsync(0)

    expect(scheduleSpy).toHaveBeenCalledTimes(1)
    expect(batchNotifySpy).toHaveBeenCalledTimes(1)
    expect(order).toStrictEqual(['batch1', 'batch2-before-throw'])
  })

  it('should recover cleanly when a custom scheduler throws synchronously', async () => {
    const notifyManagerTest = createNotifyManager()
    let shouldThrow = true
    const scheduleSpy = vi.fn<(cb: () => void) => void>((cb) => {
      if (shouldThrow) {
        throw new Error('scheduler failure')
      }
      setTimeout(cb, 0)
    })
    const callbackSpy = vi.fn<() => void>()

    notifyManagerTest.setScheduler(scheduleSpy)

    expect(() => {
      notifyManagerTest.batch(() => {
        notifyManagerTest.schedule(vi.fn())
      })
    }).toThrow('scheduler failure')

    shouldThrow = false

    notifyManagerTest.batch(() => {
      notifyManagerTest.schedule(callbackSpy)
    })

    await vi.advanceTimersByTimeAsync(0)

    expect(scheduleSpy).toHaveBeenCalledTimes(2)
    expect(callbackSpy).toHaveBeenCalledTimes(1)
  })

  it('should schedule a new flush across separate ticks', async () => {
    const notifyManagerTest = createNotifyManager()
    const scheduleSpy = vi.fn<(cb: () => void) => void>((cb) => {
      setTimeout(cb, 0)
    })
    const batchNotifySpy = vi.fn<(cb: () => void) => void>((cb) => cb())
    const order: Array<string> = []

    notifyManagerTest.setScheduler(scheduleSpy)
    notifyManagerTest.setBatchNotifyFunction(batchNotifySpy)

    notifyManagerTest.batch(() => {
      notifyManagerTest.schedule(() => order.push('tick1'))
    })

    // Cross the microtask boundary before the first timer fires
    await Promise.resolve()

    notifyManagerTest.batch(() => {
      notifyManagerTest.schedule(() => order.push('tick2'))
    })

    expect(scheduleSpy).toHaveBeenCalledTimes(2)

    await vi.advanceTimersByTimeAsync(0)

    expect(batchNotifySpy).toHaveBeenCalledTimes(2)
    expect(order).toStrictEqual(['tick1', 'tick2'])

    // Also verify scheduling after a completed flush
    notifyManagerTest.schedule(() => order.push('tick3'))
    await vi.advanceTimersByTimeAsync(0)

    expect(scheduleSpy).toHaveBeenCalledTimes(3)
    expect(batchNotifySpy).toHaveBeenCalledTimes(3)
    expect(order).toStrictEqual(['tick1', 'tick2', 'tick3'])
  })

  it('should coalesce same-tick batches when using queueMicrotask as scheduler', async () => {
    const notifyManagerTest = createNotifyManager()
    const scheduleSpy = vi.fn<(cb: () => void) => void>((cb) =>
      queueMicrotask(cb),
    )
    const batchNotifySpy = vi.fn<(cb: () => void) => void>((cb) => cb())
    const order: Array<string> = []

    notifyManagerTest.setScheduler(scheduleSpy)
    notifyManagerTest.setBatchNotifyFunction(batchNotifySpy)

    notifyManagerTest.batch(() => {
      notifyManagerTest.schedule(() => {
        order.push('first-a')
        notifyManagerTest.schedule(() => order.push('second-a'))
      })
    })
    notifyManagerTest.batch(() => {
      notifyManagerTest.schedule(() => order.push('first-b'))
    })

    expect(scheduleSpy).toHaveBeenCalledTimes(1)

    await Promise.resolve()
    expect(order).toStrictEqual(['first-a', 'first-b'])
    expect(scheduleSpy).toHaveBeenCalledTimes(2)
    expect(batchNotifySpy).toHaveBeenCalledTimes(1)

    await Promise.resolve()
    expect(order).toStrictEqual(['first-a', 'first-b', 'second-a'])
    expect(scheduleSpy).toHaveBeenCalledTimes(2)
    expect(batchNotifySpy).toHaveBeenCalledTimes(2)
  })

  it('should not coalesce into a previous scheduler after setScheduler is called', async () => {
    const notifyManagerTest = createNotifyManager()
    const firstScheduler = vi.fn<(cb: () => void) => void>((cb) => {
      setTimeout(cb, 0)
    })
    const secondScheduler = vi.fn<(cb: () => void) => void>((cb) => {
      setTimeout(cb, 0)
    })
    const order: Array<string> = []

    notifyManagerTest.setScheduler(firstScheduler)
    notifyManagerTest.batch(() => {
      notifyManagerTest.schedule(() => order.push('first'))
    })

    notifyManagerTest.setScheduler(secondScheduler)
    notifyManagerTest.batch(() => {
      notifyManagerTest.schedule(() => order.push('second'))
    })

    expect(firstScheduler).toHaveBeenCalledTimes(1)
    expect(secondScheduler).toHaveBeenCalledTimes(1)

    await vi.advanceTimersByTimeAsync(0)
    expect(order).toStrictEqual(['first', 'second'])
  })
})
