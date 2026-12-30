import { QueryClient } from '@tanstack/vue-query'
import { assertType, expectTypeOf } from 'vitest'
import { ref } from 'vue'
import type {
  QueryClient as CoreQueryClient,
  DefaultError,
} from '@tanstack/query-core/full'

const queryClient = new QueryClient()

assertType<CoreQueryClient>(queryClient)

expectTypeOf(
  queryClient.isMutating({ exact: ref(true) }),
).toEqualTypeOf<number>()

queryClient.isMutating({
  predicate(mutation) {
    expectTypeOf(mutation.state.data).toBeUnknown()
    expectTypeOf(mutation.state.error).toEqualTypeOf<DefaultError | null>()
    return true
  },
})
