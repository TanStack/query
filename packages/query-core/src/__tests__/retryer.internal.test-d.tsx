import { describe, expectTypeOf, it } from 'vitest'
import { createRetryer } from '../retryer'
import type { DefaultError, NetworkMode } from '..'
import type {
  CancelledError,
  RetryDelayValue,
  RetryValue,
  Retryer,
} from '../retryer'

class CustomError extends Error {
  override name = 'CustomError' as const
}

describe('retryer', () => {
  describe('createRetryer', () => {
    const onFail = () => {}
    const onPause = () => {}
    const canRun = () => true

    it('should infer TData from the function', () => {
      expectTypeOf(
        createRetryer({}, () => ({ value: 'data' }), onFail, onPause, canRun),
      ).toEqualTypeOf<Retryer<{ value: string }>>()
    })

    it('should infer TData from a promise returned by the function', () => {
      expectTypeOf(
        createRetryer(
          {},
          () => Promise.resolve({ value: 'data' }),
          onFail,
          onPause,
          canRun,
        ),
      ).toEqualTypeOf<Retryer<{ value: string }>>()
    })

    it('should default TData to unknown', () => {
      expectTypeOf(
        createRetryer(
          {},
          // oxlint-disable-next-line typescript/no-unnecessary-type-assertion -- the assertion makes 'fn' return 'unknown', which is what this test checks
          () => ({}) as unknown,
          onFail,
          onPause,
          canRun,
        ),
      ).toEqualTypeOf<Retryer<unknown>>()
    })

    it('should default TError to DefaultError', () => {
      createRetryer(
        {
          retry: (failureCount, error) => {
            expectTypeOf(failureCount).toEqualTypeOf<number>()
            expectTypeOf(error).toEqualTypeOf<DefaultError>()
            return false
          },
          retryDelay: (failureCount, error) => {
            expectTypeOf(failureCount).toEqualTypeOf<number>()
            expectTypeOf(error).toEqualTypeOf<DefaultError>()
            return 0
          },
        },
        () => 'data',
        (failureCount, error) => {
          expectTypeOf(failureCount).toEqualTypeOf<number>()
          expectTypeOf(error).toEqualTypeOf<DefaultError>()
        },
        (isPaused) => {
          expectTypeOf(isPaused).toEqualTypeOf<boolean>()
        },
        canRun,
      )
    })

    it('should take TError from an explicit type argument', () => {
      createRetryer<string, CustomError>(
        {
          retry: (_failureCount, error) => {
            expectTypeOf(error).toEqualTypeOf<CustomError>()
            return true
          },
          retryDelay: (_failureCount, error) => {
            expectTypeOf(error).toEqualTypeOf<CustomError>()
            return 1000
          },
        },
        () => 'data',
        (_failureCount, error) => {
          expectTypeOf(error).toEqualTypeOf<CustomError>()
        },
        onPause,
        canRun,
      )
    })

    it('should not carry TError into the returned Retryer', () => {
      expectTypeOf(
        createRetryer<{ value: string }, CustomError>(
          {},
          () => ({ value: 'data' }),
          onFail,
          onPause,
          canRun,
        ),
      ).toEqualTypeOf<Retryer<{ value: string }>>()
    })

    it('should only read the retry options and the network mode', () => {
      expectTypeOf<
        Parameters<typeof createRetryer<string, CustomError>>[0]
      >().toEqualTypeOf<{
        retry?: RetryValue<CustomError>
        retryDelay?: RetryDelayValue<CustomError>
        networkMode?: NetworkMode
      }>()
    })

    it('should reject options of the wrong type', () => {
      const create = createRetryer<string, CustomError>
      const fn = () => 'data'

      // @ts-expect-error 'sometimes' is not a network mode
      create({ networkMode: 'sometimes' }, fn, onFail, onPause, canRun)
      // @ts-expect-error a should-retry function must return a boolean
      create({ retry: () => 'yes' }, fn, onFail, onPause, canRun)
      // @ts-expect-error a retry value cannot be a string
      create({ retry: 'three' }, fn, onFail, onPause, canRun)
      // @ts-expect-error a retry delay cannot be a boolean
      create({ retryDelay: true }, fn, onFail, onPause, canRun)
      // @ts-expect-error a retry delay function must return a number
      create({ retryDelay: () => '1000' }, fn, onFail, onPause, canRun)

      expectTypeOf(
        create({ networkMode: undefined }, fn, onFail, onPause, canRun),
      ).toEqualTypeOf<Retryer<string>>()
    })
  })

  describe('Retryer', () => {
    it('should default TData to unknown', () => {
      expectTypeOf<Retryer>().toEqualTypeOf<Retryer<unknown>>()
    })

    it('should only expose its documented members', () => {
      expectTypeOf<Retryer<{ value: string }>>().toEqualTypeOf<{
        promise: Promise<{ value: string }>
        abortController?: AbortController
        cancelled?: CancelledError | null
        cancel: () => void
        continue: () => Promise<unknown>
        canStart: () => boolean
        start: (isPaused?: boolean) => Promise<{ value: string }>
      }>()
    })
  })

  describe('RetryValue', () => {
    it('should be a boolean, a number or a should-retry function', () => {
      expectTypeOf<RetryValue<CustomError>>().toEqualTypeOf<
        | boolean
        | number
        | ((failureCount: number, error: CustomError) => boolean)
      >()
    })

    it('should require an error type argument', () => {
      // @ts-expect-error an error type must be provided
      expectTypeOf<RetryValue>().toBeUnknown()

      expectTypeOf<RetryValue<Error>>().toEqualTypeOf<
        boolean | number | ((failureCount: number, error: Error) => boolean)
      >()
    })

    it('should accept a boolean or a number without a function', () => {
      expectTypeOf<
        Exclude<RetryValue<CustomError>, (...args: never) => unknown>
      >().toEqualTypeOf<boolean | number>()
    })
  })

  describe('RetryDelayValue', () => {
    it('should be a number or a retry delay function', () => {
      expectTypeOf<RetryDelayValue<CustomError>>().toEqualTypeOf<
        number | ((failureCount: number, error: CustomError) => number)
      >()
    })
  })
})
