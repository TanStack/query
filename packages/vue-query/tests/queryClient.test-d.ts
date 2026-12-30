import { QueryClient, isMutating } from '@tanstack/vue-query'
import { assertType, expectTypeOf } from 'vitest'
import { ref } from 'vue'
import type {
  QueryClient as CoreQueryClient,
  DefaultError,
} from '@tanstack/query-core'

const queryClient = new QueryClient()

assertType<CoreQueryClient>(queryClient)

expectTypeOf(
  isMutating(queryClient, { exact: ref(true) }),
).toEqualTypeOf<number>()

isMutating(queryClient, {
  predicate(mutation) {
    expectTypeOf(mutation.state.data).toBeUnknown()
    expectTypeOf(mutation.state.error).toEqualTypeOf<DefaultError | null>()
    return true
  },
})
