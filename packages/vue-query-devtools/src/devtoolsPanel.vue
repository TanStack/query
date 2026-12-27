<script setup lang="ts">
import { TanstackQueryDevtoolsPanel } from '@tanstack/query-devtools'
import {
  VUE_QUERY_CLIENT,
  onlineManager,
  useQueryClient,
} from '@tanstack/vue-query'
import {
  computed,
  inject,
  onMounted,
  onScopeDispose,
  ref,
  watchEffect,
} from 'vue'
import type { QueryClient } from '@tanstack/vue-query'
import type { DevtoolsPanelOptions } from './types'

const props = defineProps<DevtoolsPanelOptions>()
const style = computed<any>(() => {
  return {
    height: '100%',
    display: 'flex',
    flexDirection: 'column',
    ...props.style,
  }
})

const div = ref<HTMLElement>()
const contextClient = inject<QueryClient | undefined>(
  VUE_QUERY_CLIENT,
  undefined,
)
const client = props.client || contextClient || useQueryClient()
const devtools = new TanstackQueryDevtoolsPanel({
  client,
  queryFlavor: 'Vue Query',
  version: '5',
  onlineManager,
  buttonPosition: 'bottom-left',
  position: 'bottom',
  initialIsOpen: true,
  errorTypes: props.errorTypes,
  shadowDOMTarget: props.shadowDOMTarget,
  trustedTypesPolicy: props.trustedTypesPolicy,
  hideDisabledQueries: props.hideDisabledQueries,
  onClose: props.onClose,
  theme: props.theme,
})

watchEffect(() => {
  devtools.setClient(props.client || contextClient || client)
  devtools.setOnClose(props.onClose ?? (() => {}))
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
  <div :style="style" class="tsqd-parent-container" ref="div"></div>
</template>
