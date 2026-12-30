import { afterEach, beforeEach, describe, expectTypeOf, it } from 'vitest'
import { MutationObserver, QueryClient, clear } from '..'
import type { Action } from '../mutation'

class CustomError extends Error {
  override name = 'CustomError' as const
}

type Variables = { title: string }
type Data = { id: number }
type OnMutateResult = { previous: string }

describe('mutationObserver', () => {
  let queryClient: QueryClient

  beforeEach(() => {
    queryClient = new QueryClient()
    queryClient.mount()
  })

  afterEach(() => {
    clear(queryClient)
  })

  describe('onMutationUpdate', () => {
    it('should take the action of the mutation it observes', () => {
      const observer = new MutationObserver<
        Data,
        CustomError,
        Variables,
        OnMutateResult
      >(queryClient, {})

      expectTypeOf(observer.onMutationUpdate)
        .parameter(0)
        .toEqualTypeOf<Action<Data, CustomError, Variables, OnMutateResult>>()
    })
  })
})
