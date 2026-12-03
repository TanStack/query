import { sleep } from '@tanstack/query-test-utils'
import { describe, expectTypeOf, it } from 'vitest'
import { injectMutation } from '..'
import type { Signal } from '@angular/core'
import type {
  MutationFunctionContext,
  MutationKey,
  QueryClient,
} from '@tanstack/query-core'
import type { CreateMutationOptions, CreateMutationResult } from '..'

describe('injectMutation', () => {
  it('should support reading data from a generic result type', () => {
    const readId = <T extends { id: number }>(
      mutation: CreateMutationResult<T>,
    ) => mutation.data()?.id

    expectTypeOf(readId).toBeCallableWith(
      {} as CreateMutationResult<{ id: number }>,
    )
  })

  describe('Discriminated union return type', () => {
    it('should have possibly undefined data by default', () => {
      const mutation = injectMutation(() => ({
        mutationFn: () => sleep(0).then(() => 'string'),
      }))

      expectTypeOf(mutation.data).toEqualTypeOf<Signal<string | undefined>>()
    })

    it('should have defined data when mutation is success', () => {
      const mutation = injectMutation(() => ({
        mutationFn: () => sleep(0).then(() => 'string'),
      }))

      if (mutation.isSuccess()) {
        expectTypeOf(mutation.data).toEqualTypeOf<Signal<string>>()
      }
    })

    it('should have null error when mutation is success', () => {
      const mutation = injectMutation(() => ({
        mutationFn: () => sleep(0).then(() => 'string'),
      }))

      if (mutation.isSuccess()) {
        expectTypeOf(mutation.error).toEqualTypeOf<Signal<null>>()
      }
    })

    it('should have undefined data when mutation is pending', () => {
      const mutation = injectMutation(() => ({
        mutationFn: () => sleep(0).then(() => 'string'),
      }))

      if (mutation.isPending()) {
        expectTypeOf(mutation.data).toEqualTypeOf<Signal<undefined>>()
      }
    })

    it('should have defined error when mutation is error', () => {
      const mutation = injectMutation(() => ({
        mutationFn: () => sleep(0).then(() => 'string'),
      }))

      if (mutation.isError()) {
        expectTypeOf(mutation.error).toEqualTypeOf<Signal<Error>>()
      }
    })

    it('should narrow variables', () => {
      const mutation = injectMutation(() => ({
        mutationFn: (_variables: string) => sleep(0).then(() => 'string'),
      }))

      if (mutation.isIdle()) {
        expectTypeOf(mutation.variables).toEqualTypeOf<Signal<undefined>>()
      }
      if (mutation.isPending()) {
        expectTypeOf(mutation.variables).toEqualTypeOf<Signal<string>>()
      }
      if (mutation.isSuccess()) {
        expectTypeOf(mutation.variables).toEqualTypeOf<Signal<string>>()
      }
      expectTypeOf(mutation.variables).toEqualTypeOf<
        Signal<string | undefined>
      >()
    })
  })

  it('should infer TOnMutateResult from onMutate return type', () => {
    injectMutation(() => ({
      mutationFn: () => sleep(0).then(() => 'string'),
      onMutate: () => {
        return { token: 'abc' }
      },
      onSuccess: (_data, _variables, onMutateResult) => {
        expectTypeOf(onMutateResult).toEqualTypeOf<{ token: string }>()
      },
      onError: (_error, _variables, onMutateResult) => {
        expectTypeOf(onMutateResult).toEqualTypeOf<
          { token: string } | undefined
        >()
      },
    }))
  })

  it('should allow calling mutate with no arguments when TVariables is optional undefinable', () => {
    const mutation = injectMutation(() => ({
      mutationFn: (_variables: number | undefined) => sleep(0).then(() => 1),
    }))

    expectTypeOf(mutation.mutate).toBeCallableWith()
    expectTypeOf(mutation.mutateAsync).toBeCallableWith()
  })

  it('should type context as the last argument for mutationFn and every hook-level callback', () => {
    injectMutation(() => ({
      mutationFn: (_variables, context) => {
        expectTypeOf(context).toEqualTypeOf<MutationFunctionContext>()
        expectTypeOf(context.client).toEqualTypeOf<QueryClient>()
        return Promise.resolve('data')
      },
      onMutate: (_variables, context) => {
        expectTypeOf(context).toEqualTypeOf<MutationFunctionContext>()
      },
      onSuccess: (_data, _variables, _onMutateResult, context) => {
        expectTypeOf(context).toEqualTypeOf<MutationFunctionContext>()
      },
      onError: (_error, _variables, _onMutateResult, context) => {
        expectTypeOf(context).toEqualTypeOf<MutationFunctionContext>()
      },
      onSettled: (_data, _error, _variables, _onMutateResult, context) => {
        expectTypeOf(context).toEqualTypeOf<MutationFunctionContext>()
      },
    }))
  })

  it('should type context as the last argument for every per-call mutate option', () => {
    const mutation = injectMutation(() => ({
      mutationFn: () => Promise.resolve('data'),
    }))

    mutation.mutate(undefined, {
      onSuccess: (_data, _variables, _onMutateResult, context) => {
        expectTypeOf(context).toEqualTypeOf<MutationFunctionContext>()
      },
      onError: (_error, _variables, _onMutateResult, context) => {
        expectTypeOf(context).toEqualTypeOf<MutationFunctionContext>()
      },
      onSettled: (_data, _error, _variables, _onMutateResult, context) => {
        expectTypeOf(context).toEqualTypeOf<MutationFunctionContext>()
      },
    })
  })

  it('should type context.mutationKey as MutationKey', () => {
    injectMutation(() => ({
      mutationKey: ['todos', 'add'] as const,
      mutationFn: () => Promise.resolve('data'),
      onSuccess: (_data, _variables, _onMutateResult, context) => {
        expectTypeOf(context.mutationKey).toEqualTypeOf<
          MutationKey | undefined
        >()
      },
    }))
  })
})

describe('injectMutation options', () => {
  it('should omit observer error reporting options', () => {
    expectTypeOf<CreateMutationOptions>().not.toHaveProperty('throwOnError')
  })
})
