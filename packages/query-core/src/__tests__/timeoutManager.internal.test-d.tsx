import { describe, expectTypeOf, it } from 'vitest'
import { timeoutManager } from '..'
import { defaultTimeoutProvider } from '../timeoutManager'
import type { ManagedTimerId, TimeoutProvider } from '..'

describe('timeoutManager', () => {
  describe('defaultTimeoutProvider', () => {
    it('should be a timeout provider of the default timer id', () => {
      expectTypeOf(defaultTimeoutProvider).toEqualTypeOf<TimeoutProvider>()
    })

    it('should not narrow its timer id to the platform one', () => {
      // The provider is declared as `TimeoutProvider`, not
      // `TimeoutProvider<ReturnType<typeof setTimeout>>`, so swapping it for a
      // custom provider stays type safe across environments.
      expectTypeOf(defaultTimeoutProvider.setTimeout).returns.toEqualTypeOf<
        ManagedTimerId | undefined
      >()
      expectTypeOf(defaultTimeoutProvider.setInterval).returns.toEqualTypeOf<
        ManagedTimerId | undefined
      >()
    })

    it('should be accepted by setTimeoutProvider', () => {
      expectTypeOf(
        timeoutManager.setTimeoutProvider(defaultTimeoutProvider),
      ).toEqualTypeOf<void>()
    })
  })
})
