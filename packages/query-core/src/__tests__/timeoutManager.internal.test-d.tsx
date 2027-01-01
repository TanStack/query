import { describe, expectTypeOf, it } from 'vitest'
import { timeoutManager } from '..'
import { defaultTimeoutProvider, systemSetTimeoutZero } from '../timeoutManager'
import type { ManagedTimerId, TimeoutCallback, TimeoutProvider } from '..'

describe('timeoutManager', () => {
  describe('defaultTimeoutProvider', () => {
    it('should be a timeout provider of the default timer id', () => {
      expectTypeOf(defaultTimeoutProvider).toEqualTypeOf<TimeoutProvider>()
    })

    it('should not narrow its timer id to the platform one', () => {
      // The provider is declared as `TimeoutProvider`, not
      // `TimeoutProvider<ReturnType<typeof setTimeout>>`, so swapping it for a
      // custom provider stays type safe across environments.
      expectTypeOf(
        defaultTimeoutProvider.setTimeout,
      ).returns.toEqualTypeOf<ManagedTimerId>()
      expectTypeOf(
        defaultTimeoutProvider.setInterval,
      ).returns.toEqualTypeOf<ManagedTimerId>()
    })

    it('should be accepted by setTimeoutProvider', () => {
      expectTypeOf(
        timeoutManager.setTimeoutProvider(defaultTimeoutProvider),
      ).toEqualTypeOf<void>()
    })
  })

  describe('systemSetTimeoutZero', () => {
    it('should take a callback and return void', () => {
      expectTypeOf(systemSetTimeoutZero).toEqualTypeOf<
        (callback: TimeoutCallback) => void
      >()
    })

    it('should require the callback', () => {
      // @ts-expect-error the callback is required
      systemSetTimeoutZero()

      expectTypeOf(systemSetTimeoutZero(() => {})).toEqualTypeOf<void>()
    })

    it('should reject a callback that requires a value argument', () => {
      // @ts-expect-error a timeout callback cannot require a value argument
      systemSetTimeoutZero((_: number) => {})

      expectTypeOf(systemSetTimeoutZero(() => {})).toEqualTypeOf<void>()
    })
  })
})
