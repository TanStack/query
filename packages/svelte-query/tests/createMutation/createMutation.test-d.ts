import { QueryClient } from '@tanstack/query-core/full'
import { createMutation } from '@tanstack/svelte-query'
import { describe, expectTypeOf, it } from 'vitest'
import type {
  QueryClient as CoreQueryClient,
  DefaultError,
  MutationFunctionContext,
  MutationKey,
} from '@tanstack/query-core'
import type { CreateMutationResult } from '@tanstack/svelte-query'

describe('createMutation', () => {
  it('should infer TData from mutationFn return type', () => {
    const mutation = createMutation(() => ({
      mutationFn: () => Promise.resolve('data'),
    }))

    expectTypeOf(mutation.data).toEqualTypeOf<string | undefined>()
    expectTypeOf(mutation.error).toEqualTypeOf<DefaultError | null>()
  })

  it('should infer TVariables from mutationFn parameter', () => {
    const mutation = createMutation(() => ({
      mutationFn: (vars: { id: string }) => Promise.resolve(vars.id),
    }))

    expectTypeOf(mutation.mutate).toBeCallableWith({ id: '1' })
    expectTypeOf(mutation.data).toEqualTypeOf<string | undefined>()
  })

  it('should infer TOnMutateResult from onMutate return type', () => {
    createMutation(() => ({
      mutationFn: () => Promise.resolve('data'),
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

  it('should allow explicit generic types', () => {
    const mutation = createMutation<string, Error, { id: number }>(() => ({
      mutationFn: (vars) => {
        expectTypeOf(vars).toEqualTypeOf<{ id: number }>()
        return Promise.resolve('result')
      },
    }))

    expectTypeOf(mutation.data).toEqualTypeOf<string | undefined>()
    expectTypeOf(mutation.error).toEqualTypeOf<Error | null>()
  })

  it('should return correct CreateMutationResult type', () => {
    const mutation = createMutation(() => ({
      mutationFn: () => Promise.resolve(42),
    }))

    expectTypeOf(mutation).toEqualTypeOf<
      CreateMutationResult<number, DefaultError, void, unknown>
    >()
  })

  it('should type mutateAsync with correct return type', () => {
    const mutation = createMutation(() => ({
      mutationFn: (id: string) => Promise.resolve(id.length),
    }))

    expectTypeOf(mutation.mutateAsync).toBeCallableWith('test')
    expectTypeOf(mutation.mutateAsync('test')).toEqualTypeOf<Promise<number>>()
  })

  it('should default TVariables to void when mutationFn has no parameters', () => {
    const mutation = createMutation(() => ({
      mutationFn: () => Promise.resolve('data'),
    }))

    expectTypeOf(mutation.mutate).toBeCallableWith()
  })

  it('should allow calling mutate with no arguments when TVariables is optional undefinable', () => {
    const mutation = createMutation(() => ({
      mutationFn: (_variables: number | undefined) => Promise.resolve(1),
    }))

    expectTypeOf(mutation.mutate).toBeCallableWith()
    expectTypeOf(mutation.mutateAsync).toBeCallableWith()
  })

  it('should infer custom TError type', () => {
    class CustomError extends Error {
      code: number
      constructor(code: number) {
        super()
        this.code = code
      }
    }

    const mutation = createMutation<string, CustomError>(() => ({
      mutationFn: () => Promise.resolve('data'),
    }))

    expectTypeOf(mutation.error).toEqualTypeOf<CustomError | null>()
    expectTypeOf(mutation.data).toEqualTypeOf<string | undefined>()
  })

  it('should infer types for onSettled callback', () => {
    createMutation(() => ({
      mutationFn: () => Promise.resolve(42),
      onSettled: (data, error, _variables, _onMutateResult) => {
        expectTypeOf(data).toEqualTypeOf<number | undefined>()
        expectTypeOf(error).toEqualTypeOf<DefaultError | null>()
      },
    }))
  })

  it('should infer custom TError in onError callback', () => {
    class CustomError extends Error {
      code: number
      constructor(code: number) {
        super()
        this.code = code
      }
    }

    createMutation<string, CustomError>(() => ({
      mutationFn: () => Promise.resolve('data'),
      onError: (error) => {
        expectTypeOf(error).toEqualTypeOf<CustomError>()
      },
    }))
  })

  it('should accept queryClient as second argument', () => {
    const queryClient = new QueryClient()

    const mutation = createMutation(
      () => ({
        mutationFn: () => Promise.resolve('data'),
      }),
      () => queryClient,
    )

    expectTypeOf(mutation.data).toEqualTypeOf<string | undefined>()
  })

  it('should type context as the last argument for mutationFn and every hook-level callback', () => {
    createMutation(() => ({
      mutationFn: (_variables, context) => {
        expectTypeOf(context).toEqualTypeOf<MutationFunctionContext>()
        expectTypeOf(context.client).toEqualTypeOf<CoreQueryClient>()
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
    const mutation = createMutation(() => ({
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
    createMutation(() => ({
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
