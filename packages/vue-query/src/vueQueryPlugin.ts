import { environmentManager } from '@tanstack/query-core'
import { setupDevtools } from './devtools/devtools'
import { QueryClient } from './queryClient'
import { getClientKey } from './utils'
import type { QueryClientConfig } from './types'

type ClientPersister<TClient> = (client: TClient) => [() => void, Promise<void>]

interface CommonOptions<TClient> {
  /** Enables the legacy Vue Devtools v6 plugin panel. Prefer `@tanstack/vue-query-devtools` for Vue 3 apps. */
  enableDevtoolsV6Plugin?: boolean
  /**
   * Distinguishes multiple `QueryClient`s provided in the same app — pass the same key to `useQueryClient` to
   * pick this one. Only needed when installing more than one client.
   */
  queryClientKey?: string
  /**
   * Restores a persisted cache before the app mounts. While it runs, `queryClient.isRestoring` is `true`, which
   * suppresses fetches — see `usePersistQueryClient` in `@tanstack/query-persist-client-core` for building one.
   */
  clientPersister?: ClientPersister<TClient>
  /** Called once `clientPersister`'s returned promise resolves and the cache has finished restoring. */
  clientPersisterOnSuccess?: (client: TClient) => void
}

interface ConfigOptions<TClient> extends CommonOptions<TClient> {
  /** Options for the `QueryClient` the plugin constructs. Ignored if `queryClient` is also set. */
  queryClientConfig?: QueryClientConfig
}

interface ClientOptions<TClient> extends CommonOptions<TClient> {
  /** Use your own `QueryClient` instance instead of having the plugin construct one from `queryClientConfig`. */
  queryClient?: TClient
}

/**
 * The options accepted by `VueQueryPlugin`: either a `queryClient` to install, or a `queryClientConfig` for the
 * client the plugin creates, plus the shared options.
 */
export type VueQueryPluginOptions<TClient extends QueryClient = QueryClient> =
  | ConfigOptions<TClient>
  | ClientOptions<TClient>

/**
 * Installs a `QueryClient` on the Vue app, making it available to every descendant component through
 * `useQueryClient` — the Vue equivalent of React's `QueryClientProvider`, but wired up as an app-level plugin
 * instead of a wrapping component.
 * @example
 * ```ts
 * import { createApp } from 'vue'
 * import { VueQueryPlugin } from '@tanstack/vue-query'
 *
 * const app = createApp(App)
 * app.use(VueQueryPlugin)
 * ```
 * @example
 * Pass a `queryClient` you constructed yourself — useful for SSR, where you need a fresh `QueryClient` per
 * request, or when the same instance also needs to be used outside of Vue components:
 * ```ts
 * import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
 *
 * const queryClient = new QueryClient()
 * app.use(VueQueryPlugin, { queryClient })
 * ```
 * @example
 * Or pass `queryClientConfig` to let the plugin construct the `QueryClient` for you, with your own defaults:
 * ```ts
 * app.use(VueQueryPlugin, {
 *   queryClientConfig: {
 *     defaultOptions: { queries: { staleTime: 5 * 1000 } },
 *   },
 * })
 * ```
 */
export const VueQueryPlugin = /* @__PURE__ */ createVueQueryPlugin(QueryClient)

/**
 * Builds the plugin for the selected client constructor.
 * @internal
 * @param Client - The constructor for the selected entry point.
 * @returns The plugin for this client.
 */
export function createVueQueryPlugin<TClient extends QueryClient>(
  Client: new (config?: QueryClientConfig) => TClient,
) {
  return {
    install: (app: any, options: VueQueryPluginOptions<TClient> = {}) => {
      const clientKey = getClientKey(options.queryClientKey)
      let client: TClient

      if ('queryClient' in options && options.queryClient) {
        client = options.queryClient
      } else {
        const clientConfig =
          'queryClientConfig' in options ? options.queryClientConfig : undefined
        client = new Client(clientConfig)
      }

      if (!environmentManager.isServer()) {
        client.mount()
      }

      let persisterUnmount = () => {
        // noop
      }

      if (options.clientPersister) {
        if (client.isRestoring) {
          client.isRestoring.value = true
        }
        const [unmount, promise] = options.clientPersister(client)
        persisterUnmount = unmount
        promise.then(
          () => {
            if (client.isRestoring) {
              client.isRestoring.value = false
            }
            options.clientPersisterOnSuccess?.(client)
          },
          () => {
            if (client.isRestoring) {
              client.isRestoring.value = false
            }
          },
        )
      }

      const cleanup = () => {
        client.unmount()
        persisterUnmount()
      }

      if (app.onUnmount) {
        app.onUnmount(cleanup)
      } else {
        const originalUnmount = app.unmount
        app.unmount = function vueQueryUnmount() {
          cleanup()
          originalUnmount()
        }
      }

      app.provide(clientKey, client)

      if (
        process.env.NODE_ENV === 'development' &&
        options.enableDevtoolsV6Plugin
      ) {
        setupDevtools(app, client)
      }
    },
  }
}
