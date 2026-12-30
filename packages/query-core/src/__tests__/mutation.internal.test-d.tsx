import { describe, expectTypeOf, it } from 'vitest'
import type { Action } from '../mutation'

class CustomError extends Error {
  override name = 'CustomError' as const
}

describe('mutation', () => {
  describe('Action', () => {
    type MutationAction = Action<{ value: string }, CustomError, number, string>

    it('should union exactly its six action type literals', () => {
      expectTypeOf<MutationAction['type']>().toEqualTypeOf<
        'continue' | 'error' | 'failed' | 'pending' | 'pause' | 'success'
      >()
    })

    describe('failed', () => {
      it('should carry the failure count and the nullable error', () => {
        type Failed = Extract<MutationAction, { type: 'failed' }>

        expectTypeOf<Failed>().toEqualTypeOf<{
          type: 'failed'
          failureCount: number
          error: CustomError | null
        }>()
      })
    })

    describe('pause', () => {
      it('should carry nothing but its type', () => {
        expectTypeOf<
          Extract<MutationAction, { type: 'pause' }>
        >().toEqualTypeOf<{ type: 'pause' }>()
      })
    })

    describe('continue', () => {
      it('should carry nothing but its type', () => {
        expectTypeOf<
          Extract<MutationAction, { type: 'continue' }>
        >().toEqualTypeOf<{ type: 'continue' }>()
      })
    })

    describe('success', () => {
      it('should carry the data', () => {
        expectTypeOf<
          Extract<MutationAction, { type: 'success' }>
        >().toEqualTypeOf<{ type: 'success'; data: { value: string } }>()
      })
    })

    describe('error', () => {
      it('should carry the error', () => {
        expectTypeOf<
          Extract<MutationAction, { type: 'error' }>
        >().toEqualTypeOf<{ type: 'error'; error: CustomError }>()
      })
    })

    describe('pending', () => {
      it('should carry the paused flag, the variables and the on-mutate result', () => {
        expectTypeOf<
          Extract<MutationAction, { type: 'pending' }>
        >().toEqualTypeOf<{
          type: 'pending'
          isPaused: boolean
          variables?: number
          context?: string
        }>()
      })
    })
  })
})
