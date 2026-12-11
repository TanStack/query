<script setup lang="ts">
import { TanstackQueryDevtools } from '@tanstack/query-devtools'
import {
  VUE_QUERY_CLIENT,
  onlineManager,
  useQueryClient,
} from '@tanstack/vue-query'
import { inject, onMounted, onScopeDispose, ref, watchEffect } from 'vue'
import type { QueryClient } from '@tanstack/vue-query'
import type { DevtoolsOptions } from './types'

const props = defineProps<DevtoolsOptions>()

const div = ref<HTMLElement>()
const contextClient = inject<QueryClient | undefined>(
  VUE_QUERY_CLIENT,
  undefined,
)
const client = props.client || contextClient || useQueryClient()
const devtools = new TanstackQueryDevtools({
  client,
  queryFlavor: 'Vue Query',
  version: '5',
  onlineManager,
  buttonPosition: props.buttonPosition,
  position: props.position,
  initialIsOpen: props.initialIsOpen,
  errorTypes: props.errorTypes,
  shadowDOMTarget: props.shadowDOMTarget,
  trustedTypesPolicy: props.trustedTypesPolicy,
  hideDisabledQueries: props.hideDisabledQueries,
  theme: props.theme,
})

watchEffect(() => {
  devtools.setClient(props.client || contextClient || client)
  devtools.setButtonPosition(props.buttonPosition || 'bottom-right')
  devtools.setPosition(props.position || 'bottom')
  devtools.setInitialIsOpen(props.initialIsOpen)
  devtools.setErrorTypes(props.errorTypes || [])
  devtools.setTheme(props.theme)
})

onMounted(() => {
  devtools.mount(div.value as HTMLElement)
  onScopeDispose(() => {
    devtools.unmount()
  })
})
</script>

<template>
  <div class="tsqd-parent-container" ref="div"></div>
</template>
