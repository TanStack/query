import { queryOptions } from '@tanstack/vue-query'
import { toValue } from 'vue'
import type { MaybeRefOrGetter } from 'vue'

/** @public */
export const undefinedInitialDataOptions = queryOptions({
  queryKey: ['undefined-initial-data'],
  queryFn: async () => ({ value: 'data' }),
})

/** @public */
export const definedInitialDataOptions = queryOptions({
  queryKey: ['defined-initial-data'],
  queryFn: async () => ({ value: 'data' }),
  initialData: { value: 'initial data' },
})

/** @public */
export function getThingQueryOptions({
  id,
}: {
  id: MaybeRefOrGetter<string | undefined>
}) {
  const queryKey = ['thing', { id: toValue(id) }] as const
  return queryOptions<
    { value: number },
    Error,
    { value: number },
    typeof queryKey
  >({
    enabled: () => !!toValue(id),
    queryKey,
    queryFn: async () => ({ value: 1 }),
  })
}

/** @public */
export function getThingGetterQueryOptions({
  id,
}: {
  id: MaybeRefOrGetter<string | undefined>
}) {
  return queryOptions(() => ({
    enabled: () => !!toValue(id),
    queryKey: ['thing-getter', { id: toValue(id) }] as const,
    queryFn: async () => ({ value: 1 }),
  }))
}
