import { assertType, describe, expectTypeOf, it } from 'vitest'
import { defaultScheduler, notifyManager } from '../notifyManager'

describe('notifyManager', () => {
  it('should expose every method as readonly', () => {
    type Manager = typeof notifyManager

    expectTypeOf<Manager>().toEqualTypeOf<{
      readonly [K in keyof Manager]: Manager[K]
    }>()
  })

  it('should only expose its documented members', () => {
    expectTypeOf<keyof typeof notifyManager>().toEqualTypeOf<
      | 'batch'
      | 'batchCalls'
      | 'setNotifyFunction'
      | 'setBatchNotifyFunction'
      | 'setScheduler'
    >()
  })

  describe('batch', () => {
    it('should pass the return type of the callback through', () => {
      expectTypeOf(notifyManager.batch(() => 5)).toEqualTypeOf<number>()
      expectTypeOf(
        notifyManager.batch(() => 'im happy' as const),
      ).toEqualTypeOf<'im happy'>()
      expectTypeOf(notifyManager.batch(() => ({ a: 1 }))).toEqualTypeOf<{
        a: number
      }>()
    })

    it('should be void when the callback returns nothing', () => {
      expectTypeOf(notifyManager.batch(() => {})).toEqualTypeOf<void>()
    })

    it('should only accept a callback taking no arguments', () => {
      expectTypeOf(notifyManager.batch).parameters.toEqualTypeOf<
        [callback: () => unknown]
      >()
    })
  })

  describe('batchCalls', () => {
    it('should catch improper signatures of the wrapped function', () => {
      // we define some fn with its signature:
      const fn: (a: string, b: number) => string = (a, b) => a + b

      // now someFn expect to be called with args [a: string, b: number]
      const someFn = notifyManager.batchCalls(fn)

      expectTypeOf(someFn).parameters.toEqualTypeOf<Parameters<typeof fn>>()
      assertType<Parameters<typeof someFn>>(['im happy', 4])
      assertType<Parameters<typeof someFn>>([
        'im not happy',
        // @ts-expect-error
        false,
      ])
    })

    it('should discard the return type of the wrapped function', () => {
      const fn: (a: string) => string = (a) => a
      const someFn = notifyManager.batchCalls(fn)

      expectTypeOf(someFn).returns.toEqualTypeOf<void>()
    })

    it('should accept a callback without parameters', () => {
      const someFn = notifyManager.batchCalls(() => {})

      expectTypeOf(someFn).parameters.toEqualTypeOf<[]>()
    })

    it('should preserve optional parameters', () => {
      const someFn = notifyManager.batchCalls((_a: string, _b?: number) => {})

      expectTypeOf(someFn).parameters.toEqualTypeOf<[_a: string, _b?: number]>()
    })

    it('should preserve rest parameters', () => {
      const someFn = notifyManager.batchCalls((..._args: Array<number>) => {})

      expectTypeOf(someFn).parameters.toEqualTypeOf<Array<number>>()
    })

    it('should constrain its type argument to an argument tuple', () => {
      expectTypeOf(
        notifyManager.batchCalls<[a: string, b: number]>((_a, _b) => {}),
      ).parameters.toEqualTypeOf<[a: string, b: number]>()

      // @ts-expect-error a non-array type does not satisfy Array<unknown>
      notifyManager.batchCalls<string>(() => {})
    })
  })

  describe('setNotifyFunction', () => {
    it('should only accept a function taking a callback', () => {
      expectTypeOf(notifyManager.setNotifyFunction).parameters.toEqualTypeOf<
        [fn: (callback: () => void) => void]
      >()
    })

    it('should return void', () => {
      expectTypeOf(
        notifyManager.setNotifyFunction,
      ).returns.toEqualTypeOf<void>()
    })
  })

  describe('setBatchNotifyFunction', () => {
    it('should only accept a function taking a callback', () => {
      expectTypeOf(
        notifyManager.setBatchNotifyFunction,
      ).parameters.toEqualTypeOf<[fn: (callback: () => void) => void]>()
    })

    it('should return void', () => {
      expectTypeOf(
        notifyManager.setBatchNotifyFunction,
      ).returns.toEqualTypeOf<void>()
    })
  })

  describe('setScheduler', () => {
    it('should only accept a function taking a callback', () => {
      expectTypeOf(notifyManager.setScheduler).parameters.toEqualTypeOf<
        [fn: (callback: () => void) => void]
      >()
    })

    it('should accept the exported defaultScheduler', () => {
      expectTypeOf(defaultScheduler).toEqualTypeOf<
        Parameters<typeof notifyManager.setScheduler>[0]
      >()
    })

    it('should return void', () => {
      expectTypeOf(notifyManager.setScheduler).returns.toEqualTypeOf<void>()
    })
  })
})
