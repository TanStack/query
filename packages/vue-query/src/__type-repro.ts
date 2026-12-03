import { computed, ref, toValue } from 'vue-demi'
import {
  infiniteQueryOptions,
  queryOptions,
  useInfiniteQuery,
  useQuery,
} from './index'
import type { MaybeRefOrGetter } from 'vue-demi'

export const fooQueryOptions = (id: MaybeRefOrGetter<string | null>) =>
  queryOptions({
    queryKey: computed(() => ['foo', toValue(id)] as const),
    queryFn: async () => {
      const value = toValue(id)
      return value ? { id: value } : null
    },
    staleTime: 5000,
  })

export const direct = useQuery(fooQueryOptions('1'))

export const spreadGetterEnabled = useQuery({
  ...fooQueryOptions('1'),
  enabled: () => true,
})

export const spreadBooleanEnabled = useQuery({
  ...fooQueryOptions('1'),
  enabled: false,
})

export const spreadComputedEnabled = useQuery({
  ...fooQueryOptions('1'),
  enabled: computed(() => true),
})

export const spreadRefId = useQuery({
  ...fooQueryOptions(ref('1')),
  enabled: () => true,
})

export const spreadGetterId = useQuery({
  ...fooQueryOptions(() => '1'),
  enabled: () => true,
})

export const spreadSelect = useQuery({
  ...fooQueryOptions('1'),
  select: (data) => data?.id ?? null,
})

export const spreadStaleTime = useQuery({
  ...fooQueryOptions('1'),
  staleTime: (query) => query.state.dataUpdatedAt,
})

export const definedInitialDataOptions = (id: MaybeRefOrGetter<string | null>) =>
  queryOptions({
    queryKey: computed(() => ['foo', toValue(id)] as const),
    queryFn: async () => {
      const value = toValue(id)
      return value ? { id: value } : null
    },
    initialData: { id: 'initial' },
  })

export const spreadDefinedInitialData = useQuery({
  ...definedInitialDataOptions('1'),
  enabled: () => true,
})

export const getterOptions = (id: MaybeRefOrGetter<string | null>) =>
  queryOptions(() => ({
    queryKey: ['foo', toValue(id)] as const,
    queryFn: async () => {
      const value = toValue(id)
      return value ? { id: value } : null
    },
  }))

export const spreadGetterResult = useQuery({
  ...getterOptions('1')(),
  enabled: () => true,
})

export const infiniteQueryOptionsFactory = (
  id: MaybeRefOrGetter<string | null>,
) =>
  infiniteQueryOptions({
    queryKey: computed(() => ['foo', toValue(id)] as const),
    queryFn: async ({ pageParam }) => {
      const value = toValue(id)
      return { id: value, pageParam }
    },
    initialPageParam: 0,
    getNextPageParam: () => undefined,
  })

export const infiniteSpread = useInfiniteQuery({
  ...infiniteQueryOptionsFactory('1'),
  enabled: () => true,
})

export function genericFooQueryOptions<T extends string | null>(
  id: MaybeRefOrGetter<T>,
) {
  return queryOptions({
    queryKey: computed(() => ['foo', toValue(id)] as const),
    queryFn: async () => {
      const value = toValue(id)
      return value ? { id: value } : null
    },
  })
}

export const spreadGeneric = useQuery({
  ...genericFooQueryOptions('1'),
  enabled: () => true,
})

export const nullableFooQueryOptions = (
  id: MaybeRefOrGetter<string | null | undefined>,
) =>
  queryOptions({
    queryKey: computed(() => ['foo', toValue(id)] as const),
    queryFn: async () => {
      const value = toValue(id)
      return value ? { id: value } : null
    },
  })

export const spreadNullable = useQuery({
  ...nullableFooQueryOptions('1'),
  enabled: () => true,
})

export const spreadMultipleOverrides = useQuery({
  ...fooQueryOptions('1'),
  enabled: computed(() => true),
  staleTime: 1000,
  gcTime: 2000,
})
