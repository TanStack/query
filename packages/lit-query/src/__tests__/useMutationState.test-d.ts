import { useMutationState } from '@tanstack/lit-query'
import { LitElement } from 'lit'
import { describe, expectTypeOf, it } from 'vitest'
import type { MutationStateOptions } from '@tanstack/lit-query'
import type {
  Mutation,
  MutationState,
  MutationStatus,
} from '@tanstack/query-core'

class Host extends LitElement {}

describe('useMutationState', () => {
  it('should default to MutationState', () => {
    const result = useMutationState(new Host(), {
      filters: { status: 'pending' },
    })

    expectTypeOf(result()).toEqualTypeOf<
      Array<MutationState<unknown, Error, unknown, unknown>>
    >()
  })

  it('should infer with select', () => {
    const result = useMutationState(new Host(), {
      filters: { status: 'pending' },
      select: (mutation) => mutation.state.status,
    })

    expectTypeOf(result()).toEqualTypeOf<Array<MutationStatus>>()
  })

  it('should type the error as Error in select by default', () => {
    const result = useMutationState(new Host(), {
      select: (mutation) => mutation.state.error?.message,
    })

    expectTypeOf(result()).toEqualTypeOf<Array<string | undefined>>()
  })

  it('should propagate generics to select callback when TResult is typed MutationState', () => {
    type MyData = { data: Array<string> }
    type MyError = { code: number; message: string }
    type MyVars = { id: number }

    useMutationState<MutationState<MyData, MyError, MyVars>>(new Host(), {
      filters: { mutationKey: ['key'] },
      select: (mutation) => {
        expectTypeOf(mutation).toEqualTypeOf<
          Mutation<MyData, MyError, MyVars, unknown>
        >()
        return mutation.state
      },
    })
  })

  it('should default MutationStateOptions to MutationState', () => {
    expectTypeOf<MutationStateOptions>().toEqualTypeOf<
      MutationStateOptions<MutationState>
    >()
  })
})
