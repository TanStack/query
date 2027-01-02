import {
  QueryClientProvider,
  createMutationController,
} from '@tanstack/lit-query'
import { QueryClient, noop } from '@tanstack/query-core'
import { createKey, sleep } from '@tanstack/query-test-utils'
import { LitElement, html } from 'lit'
import { repeat } from 'lit/directives/repeat.js'
import { html as staticHtml, unsafeStatic } from 'lit/static-html.js'
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'
import { generateElementName } from './utils.js'
import type { MutationResultAccessor } from '@tanstack/lit-query'

const providerTagName = generateElementName()

describe('createMutationController', () => {
  let queryClient: QueryClient
  let container: HTMLElement

  beforeAll(() => {
    customElements.define(providerTagName, QueryClientProvider)
  })

  beforeEach(() => {
    vi.useFakeTimers()
    queryClient = new QueryClient()
    container = document.createElement('div')
    document.body.append(container)
  })

  afterEach(() => {
    container.remove()
    queryClient.clear()
    vi.useRealTimers()
  })

  it('should resolve from the pre-connect placeholder state on the first provider connection', async () => {
    const key = createKey()

    class Consumer extends LitElement {
      readonly mutationKey = key

      readonly mutation = createMutationController(this, {
        mutationKey: this.mutationKey,
        mutationFn: (value: number) => sleep(10).then(() => value + 1),
      })

      override render() {
        return html`status: ${this.mutation().status}`
      }
    }

    customElements.define(generateElementName(), Consumer)
    const consumer = new Consumer()

    expect(consumer.mutation().isIdle).toBe(true)
    expect(() => consumer.mutation.mutate(1)).toThrow(
      /No QueryClient available/,
    )
    await expect(consumer.mutation.mutateAsync(1)).rejects.toThrow(
      /No QueryClient available/,
    )

    const provider = document.createElement(
      providerTagName,
    ) as QueryClientProvider
    provider.client = queryClient
    provider.append(consumer)
    container.append(provider)
    await provider.updateComplete
    await consumer.updateComplete

    expect(consumer.shadowRoot).toHaveTextContent('status: idle')

    const mutatePromise = consumer.mutation.mutateAsync(1)
    await vi.advanceTimersByTimeAsync(10)
    await expect(mutatePromise).resolves.toBe(2)
    expect(consumer.mutation().isSuccess).toBe(true)
    expect(consumer.shadowRoot).toHaveTextContent('status: success')

    consumer.mutation.destroy()
    provider.remove()
  })

  it('should prefer an explicit client over the provider context', async () => {
    const key = createKey()
    const providerClient = new QueryClient()

    const provider = document.createElement(
      providerTagName,
    ) as QueryClientProvider
    provider.client = providerClient

    class Consumer extends LitElement {
      readonly mutationKey = key

      readonly mutation = createMutationController(
        this,
        {
          mutationKey: this.mutationKey,
          mutationFn: (value: number) => sleep(10).then(() => value + 1),
        },
        queryClient,
      )
    }

    customElements.define(generateElementName(), Consumer)
    const consumer = new Consumer()
    provider.append(consumer)
    container.append(provider)
    await provider.updateComplete

    const mutatePromise = consumer.mutation.mutateAsync(2)
    await vi.advanceTimersByTimeAsync(10)
    await expect(mutatePromise).resolves.toBe(3)
    expect(
      queryClient
        .getMutationCache()
        .findAll({ mutationKey: consumer.mutationKey }),
    ).toHaveLength(1)
    expect(
      providerClient
        .getMutationCache()
        .findAll({ mutationKey: consumer.mutationKey }),
    ).toHaveLength(0)

    consumer.mutation.destroy()
    provider.remove()
  })

  it('should resolve mutateAsync with the mutation data', async () => {
    class Host extends LitElement {
      readonly mutation = createMutationController(
        this,
        {
          mutationFn: (value: number) => sleep(10).then(() => value + 1),
        },
        queryClient,
      )

      override render() {
        return html`data: ${this.mutation().data ?? 'none'}`
      }
    }

    customElements.define(generateElementName(), Host)
    const host = new Host()
    container.append(host)
    const mutation = host.mutation
    await host.updateComplete

    expect(host.shadowRoot).toHaveTextContent('data: none')

    const resultPromise = mutation.mutateAsync(1)
    await vi.advanceTimersByTimeAsync(10)
    await expect(resultPromise).resolves.toBe(2)
    expect(mutation().isSuccess).toBe(true)
    expect(mutation().data).toBe(2)
    expect(host.shadowRoot).toHaveTextContent('data: 2')
  })

  it('should update the result when mutate succeeds', async () => {
    class Host extends LitElement {
      readonly mutation = createMutationController(
        this,
        {
          mutationFn: (value: number) => sleep(10).then(() => value + 1),
        },
        queryClient,
      )

      override render() {
        return html`data: ${this.mutation().data ?? 'none'}`
      }
    }

    customElements.define(generateElementName(), Host)
    const host = new Host()
    container.append(host)
    const mutation = host.mutation
    await host.updateComplete

    mutation.mutate(2)
    await vi.advanceTimersByTimeAsync(10)
    expect(mutation().data).toBe(3)
    expect(mutation().isSuccess).toBe(true)
    expect(host.shadowRoot).toHaveTextContent('data: 3')
  })

  it('should be able to use mutation defaults', async () => {
    const key = createKey()

    queryClient.setMutationDefaults(key, {
      mutationFn: (text: string) => sleep(10).then(() => text),
    })

    class Host extends LitElement {
      readonly mutation = createMutationController<string, unknown, string>(
        this,
        { mutationKey: key },
        queryClient,
      )

      override render() {
        const { status, data } = this.mutation()
        return html`status: ${status}, data: ${data ?? 'none'}`
      }
    }

    customElements.define(generateElementName(), Host)
    const host = new Host()
    container.append(host)
    await host.updateComplete

    expect(host.shadowRoot).toHaveTextContent('status: idle, data: none')

    host.mutation.mutate('todo')
    await vi.advanceTimersByTimeAsync(0)
    expect(host.shadowRoot).toHaveTextContent('status: pending, data: none')
    await vi.advanceTimersByTimeAsync(10)
    expect(host.mutation().data).toBe('todo')
    expect(host.shadowRoot).toHaveTextContent('status: success, data: todo')
  })

  it('should transition from idle to pending to success', async () => {
    class Host extends LitElement {
      readonly mutation = createMutationController(
        this,
        {
          mutationFn: (value: number) =>
            sleep(10).then(() => {
              if (value < 0) {
                throw new Error('negative-not-allowed')
              }
              return value + 1
            }),
        },
        queryClient,
      )

      override render() {
        const { status, data } = this.mutation()
        return html`status: ${status}, data: ${data ?? 'none'}`
      }
    }

    customElements.define(generateElementName(), Host)
    const host = new Host()
    container.append(host)
    const mutation = host.mutation
    await host.updateComplete

    expect(mutation().isIdle).toBe(true)
    expect(host.shadowRoot).toHaveTextContent('status: idle, data: none')

    const successPromise = mutation.mutateAsync(10)
    await vi.advanceTimersByTimeAsync(0)
    expect(mutation().isPending).toBe(true)
    expect(host.shadowRoot).toHaveTextContent('status: pending, data: none')
    await vi.advanceTimersByTimeAsync(10)
    await expect(successPromise).resolves.toBe(11)
    expect(mutation().isSuccess).toBe(true)
    expect(mutation().data).toBe(11)
    expect(host.shadowRoot).toHaveTextContent('status: success, data: 11')
  })

  it('should transition from pending to error when the mutation fails', async () => {
    class Host extends LitElement {
      readonly mutation = createMutationController(
        this,
        {
          mutationFn: (value: number) =>
            sleep(10).then(() => {
              if (value < 0) {
                throw new Error('negative-not-allowed')
              }
              return value + 1
            }),
        },
        queryClient,
      )

      override render() {
        const { status, error } = this.mutation()
        return html`status: ${status}, error: ${error?.message ?? 'none'}`
      }
    }

    customElements.define(generateElementName(), Host)
    const host = new Host()
    container.append(host)
    const mutation = host.mutation

    const errorPromise = mutation
      .mutateAsync(-1)
      .catch((error: unknown) => error)
    await vi.advanceTimersByTimeAsync(0)
    expect(mutation().isPending).toBe(true)
    expect(host.shadowRoot).toHaveTextContent('status: pending, error: none')
    await vi.advanceTimersByTimeAsync(10)
    await expect(errorPromise).resolves.toStrictEqual(
      new Error('negative-not-allowed'),
    )
    expect(mutation().isError).toBe(true)
    expect(mutation().error).toStrictEqual(new Error('negative-not-allowed'))
    expect(host.shadowRoot).toHaveTextContent(
      'status: error, error: negative-not-allowed',
    )
  })

  it('should reset mutation state back to the idle baseline', async () => {
    class Host extends LitElement {
      readonly mutation = createMutationController(
        this,
        {
          mutationFn: () =>
            sleep(10).then(() => Promise.reject(new Error('reset-target'))),
        },
        queryClient,
      )

      override render() {
        const { status, error } = this.mutation()
        return html`status: ${status}, error: ${error?.message ?? 'none'}`
      }
    }

    customElements.define(generateElementName(), Host)
    const host = new Host()
    container.append(host)
    const mutation = host.mutation

    await Promise.all([
      expect(mutation.mutateAsync(undefined)).rejects.toThrow('reset-target'),
      vi.advanceTimersByTimeAsync(10),
    ])
    expect(mutation().isError).toBe(true)
    expect(mutation().error).toStrictEqual(new Error('reset-target'))
    expect(host.shadowRoot).toHaveTextContent(
      'status: error, error: reset-target',
    )

    mutation.reset()
    await vi.advanceTimersByTimeAsync(0)
    expect(mutation().isIdle).toBe(true)
    expect(mutation().isPaused).toBe(false)
    expect(mutation().isError).toBe(false)
    expect(mutation().error).toBeNull()
    expect(mutation().data).toBeUndefined()
    expect(host.shadowRoot).toHaveTextContent('status: idle, error: none')
  })

  it('should call mutate callbacks when createMutationController has no callbacks', async () => {
    const callbacks: Array<string> = []

    class Host extends LitElement {
      readonly mutation = createMutationController(
        this,
        {
          mutationFn: (text: string) => sleep(10).then(() => text),
        },
        queryClient,
      )
    }

    customElements.define(generateElementName(), Host)
    const host = new Host()
    container.append(host)

    host.mutation.mutate('todo', {
      onSuccess: () => {
        callbacks.push('mutate.onSuccess')
      },
      onSettled: () => {
        callbacks.push('mutate.onSettled')
      },
    })
    await vi.advanceTimersByTimeAsync(10)
    expect(callbacks).toStrictEqual(['mutate.onSuccess', 'mutate.onSettled'])
  })

  it('should call mutateAsync callbacks when createMutationController has no callbacks', async () => {
    const callbacks: Array<string> = []

    class Host extends LitElement {
      readonly mutation = createMutationController(
        this,
        {
          mutationFn: (text: string) => sleep(10).then(() => text),
        },
        queryClient,
      )
    }

    customElements.define(generateElementName(), Host)
    const host = new Host()
    container.append(host)

    host.mutation.mutateAsync('todo', {
      onSuccess: () => {
        callbacks.push('mutateAsync.onSuccess')
      },
      onSettled: () => {
        callbacks.push('mutateAsync.onSettled')
      },
    })
    await vi.advanceTimersByTimeAsync(10)
    expect(callbacks).toStrictEqual([
      'mutateAsync.onSuccess',
      'mutateAsync.onSettled',
    ])
  })

  it('should call mutate error callbacks when createMutationController has no callbacks', async () => {
    const callbacks: Array<string> = []

    class Host extends LitElement {
      readonly mutation = createMutationController(
        this,
        {
          mutationFn: (_text: string) =>
            sleep(10).then(() => {
              throw new Error('oops')
            }),
        },
        queryClient,
      )
    }

    customElements.define(generateElementName(), Host)
    const host = new Host()
    container.append(host)

    host.mutation.mutate('todo', {
      onError: () => {
        callbacks.push('mutate.onError')
      },
      onSettled: () => {
        callbacks.push('mutate.onSettled')
      },
    })
    await vi.advanceTimersByTimeAsync(10)
    expect(callbacks).toStrictEqual(['mutate.onError', 'mutate.onSettled'])
  })

  it('should call mutateAsync error callbacks when createMutationController has no callbacks', async () => {
    const callbacks: Array<string> = []

    class Host extends LitElement {
      readonly mutation = createMutationController(
        this,
        {
          mutationFn: (_text: string) =>
            sleep(10).then(() => {
              throw new Error('oops')
            }),
        },
        queryClient,
      )
    }

    customElements.define(generateElementName(), Host)
    const host = new Host()
    container.append(host)

    host.mutation
      .mutateAsync('todo', {
        onError: () => {
          callbacks.push('mutateAsync.onError')
        },
        onSettled: () => {
          callbacks.push('mutateAsync.onSettled')
        },
      })
      .catch(noop)
    await vi.advanceTimersByTimeAsync(10)
    expect(callbacks).toStrictEqual([
      'mutateAsync.onError',
      'mutateAsync.onSettled',
    ])
  })

  it('should call only mutate onSuccess when createMutationController has no callbacks', async () => {
    const callbacks: Array<string> = []

    class Host extends LitElement {
      readonly mutation = createMutationController(
        this,
        {
          mutationFn: (text: string) => sleep(10).then(() => text),
        },
        queryClient,
      )
    }

    customElements.define(generateElementName(), Host)
    const host = new Host()
    container.append(host)

    host.mutation.mutate('todo', {
      onSuccess: () => {
        callbacks.push('mutate.onSuccess')
      },
    })
    await vi.advanceTimersByTimeAsync(10)
    expect(callbacks).toStrictEqual(['mutate.onSuccess'])
  })

  it('should call only mutate onError when createMutationController has no callbacks', async () => {
    const callbacks: Array<string> = []

    class Host extends LitElement {
      readonly mutation = createMutationController(
        this,
        {
          mutationFn: (_text: string) =>
            sleep(10).then(() => {
              throw new Error('oops')
            }),
        },
        queryClient,
      )
    }

    customElements.define(generateElementName(), Host)
    const host = new Host()
    container.append(host)

    host.mutation.mutate('todo', {
      onError: () => {
        callbacks.push('mutate.onError')
      },
    })
    await vi.advanceTimersByTimeAsync(10)
    expect(callbacks).toStrictEqual(['mutate.onError'])
  })

  it('should call only mutate onSettled when createMutationController has no callbacks', async () => {
    const callbacks: Array<string> = []

    class Host extends LitElement {
      readonly mutation = createMutationController(
        this,
        {
          mutationFn: (text: string) => sleep(10).then(() => text),
        },
        queryClient,
      )
    }

    customElements.define(generateElementName(), Host)
    const host = new Host()
    container.append(host)

    host.mutation.mutate('todo', {
      onSettled: () => {
        callbacks.push('mutate.onSettled')
      },
    })
    await vi.advanceTimersByTimeAsync(10)
    expect(callbacks).toStrictEqual(['mutate.onSettled'])
  })

  it('should call only mutateAsync onSuccess when createMutationController has no callbacks', async () => {
    const callbacks: Array<string> = []

    class Host extends LitElement {
      readonly mutation = createMutationController(
        this,
        {
          mutationFn: (text: string) => sleep(10).then(() => text),
        },
        queryClient,
      )
    }

    customElements.define(generateElementName(), Host)
    const host = new Host()
    container.append(host)

    host.mutation.mutateAsync('todo', {
      onSuccess: () => {
        callbacks.push('mutateAsync.onSuccess')
      },
    })
    await vi.advanceTimersByTimeAsync(10)
    expect(callbacks).toStrictEqual(['mutateAsync.onSuccess'])
  })

  it('should call only mutateAsync onError when createMutationController has no callbacks', async () => {
    const callbacks: Array<string> = []

    class Host extends LitElement {
      readonly mutation = createMutationController(
        this,
        {
          mutationFn: (_text: string) =>
            sleep(10).then(() => {
              throw new Error('oops')
            }),
        },
        queryClient,
      )
    }

    customElements.define(generateElementName(), Host)
    const host = new Host()
    container.append(host)

    host.mutation
      .mutateAsync('todo', {
        onError: () => {
          callbacks.push('mutateAsync.onError')
        },
      })
      .catch(noop)
    await vi.advanceTimersByTimeAsync(10)
    expect(callbacks).toStrictEqual(['mutateAsync.onError'])
  })

  it('should call only mutateAsync onSettled when createMutationController has no callbacks', async () => {
    const callbacks: Array<string> = []

    class Host extends LitElement {
      readonly mutation = createMutationController(
        this,
        {
          mutationFn: (text: string) => sleep(10).then(() => text),
        },
        queryClient,
      )
    }

    customElements.define(generateElementName(), Host)
    const host = new Host()
    container.append(host)

    host.mutation.mutateAsync('todo', {
      onSettled: () => {
        callbacks.push('mutateAsync.onSettled')
      },
    })
    await vi.advanceTimersByTimeAsync(10)
    expect(callbacks).toStrictEqual(['mutateAsync.onSettled'])
  })

  it('should not throw from mutate while mutateAsync rejects on error', async () => {
    class Host extends LitElement {
      readonly mutation = createMutationController(
        this,
        {
          mutationFn: (value: number) =>
            sleep(10).then(() => {
              if (value < 0) {
                throw new Error('negative-not-allowed')
              }

              return value + 1
            }),
        },
        queryClient,
      )
    }

    customElements.define(generateElementName(), Host)
    const host = new Host()
    container.append(host)
    const mutation = host.mutation

    expect(() => mutation.mutate(-1)).not.toThrow()
    await vi.advanceTimersByTimeAsync(10)
    expect(mutation().isError).toBe(true)
    expect(mutation().error).toStrictEqual(new Error('negative-not-allowed'))

    await Promise.all([
      expect(mutation.mutateAsync(-1)).rejects.toThrow('negative-not-allowed'),
      vi.advanceTimersByTimeAsync(10),
    ])
  })

  it('should call mutation callbacks in a deterministic order and count', async () => {
    const callbackEvents: Array<string> = []
    class Host extends LitElement {
      readonly mutation = createMutationController(
        this,
        {
          mutationFn: (value: number) =>
            sleep(10).then(() => {
              if (value < 0) {
                throw new Error('callback-order-failure')
              }
              return value + 1
            }),
          onSuccess: (_data, value) => {
            callbackEvents.push(`success:${value}`)
          },
          onError: (_error, value) => {
            callbackEvents.push(`error:${value}`)
          },
          onSettled: (_data, _error, value) => {
            callbackEvents.push(`settled:${value}`)
          },
        },
        queryClient,
      )
    }

    customElements.define(generateElementName(), Host)
    const host = new Host()
    container.append(host)
    const mutation = host.mutation

    const successPromise = mutation.mutateAsync(1)
    await vi.advanceTimersByTimeAsync(10)
    await expect(successPromise).resolves.toBe(2)

    await Promise.all([
      expect(mutation.mutateAsync(-1)).rejects.toThrow(
        'callback-order-failure',
      ),
      vi.advanceTimersByTimeAsync(10),
    ])
    expect(callbackEvents).toStrictEqual([
      'success:1',
      'settled:1',
      'error:-1',
      'settled:-1',
    ])
  })

  it('should use the latest closures for refreshed mutation callbacks', async () => {
    const callbackEvents: Array<string> = []
    let version = 'v1'
    class Host extends LitElement {
      readonly mutation = createMutationController(
        this,
        () => {
          const callbackVersion = version

          return {
            mutationFn: (value: number) =>
              sleep(10).then(() => {
                if (value < 0) {
                  throw new Error('freshness-failure')
                }
                return value + 1
              }),
            onSuccess: () => {
              callbackEvents.push(`success:${callbackVersion}`)
            },
            onError: () => {
              callbackEvents.push(`error:${callbackVersion}`)
            },
            onSettled: () => {
              callbackEvents.push(`settled:${callbackVersion}`)
            },
          }
        },
        queryClient,
      )
    }

    customElements.define(generateElementName(), Host)
    const host = new Host()
    container.append(host)
    const mutation = host.mutation

    const successPromise = mutation.mutateAsync(1)
    await vi.advanceTimersByTimeAsync(10)
    await expect(successPromise).resolves.toBe(2)
    expect(callbackEvents.slice(0, 2)).toStrictEqual([
      'success:v1',
      'settled:v1',
    ])

    version = 'v2'
    host.requestUpdate()
    await host.updateComplete

    await Promise.all([
      expect(mutation.mutateAsync(-1)).rejects.toThrow('freshness-failure'),
      vi.advanceTimersByTimeAsync(10),
    ])
    expect(callbackEvents.slice(2)).toStrictEqual(['error:v2', 'settled:v2'])
  })

  it('should not process detached updates when disconnected while in-flight', async () => {
    class Host extends LitElement {
      updatesRequested = 0

      readonly mutation = createMutationController(
        this,
        {
          mutationFn: (value: number) => sleep(10).then(() => value + 10),
        },
        queryClient,
      )

      override requestUpdate(
        ...args: Parameters<LitElement['requestUpdate']>
      ): void {
        this.updatesRequested += 1
        super.requestUpdate(...args)
      }
    }

    customElements.define(generateElementName(), Host)
    const host = new Host()
    const { mutation } = host
    container.append(host)
    await host.updateComplete

    mutation.mutate(1)
    host.remove()
    await host.updateComplete
    const updatesAfterDisconnect = host.updatesRequested
    await vi.advanceTimersByTimeAsync(10)
    expect(host.updatesRequested).toBe(updatesAfterDisconnect)
  })

  it('should become a deterministic missing-client state when the provider is missing', async () => {
    const key = createKey()

    class Consumer extends LitElement {
      readonly mutationKey = key

      readonly mutation = createMutationController(this, {
        mutationKey: this.mutationKey,
        mutationFn: (value: number) => sleep(10).then(() => value + 1),
      })
    }

    customElements.define(generateElementName(), Consumer)
    const consumer = new Consumer()
    const placeholderResult = consumer.mutation()

    expect(placeholderResult.isIdle).toBe(true)
    expect(placeholderResult.isPaused).toBe(false)

    container.append(consumer)
    expect(() => consumer.mutation()).not.toThrow()
    await vi.advanceTimersByTimeAsync(0)
    expect(() => consumer.mutation()).toThrow(/No QueryClient available/)
    expect(() => consumer.mutation.mutate(1)).toThrow(
      /No QueryClient available/,
    )
    await expect(consumer.mutation.mutateAsync(1)).rejects.toThrow(
      /No QueryClient available/,
    )
    await expect(placeholderResult.mutate(1)).rejects.toThrow(
      /No QueryClient available/,
    )

    expect(() => consumer.mutation.reset()).not.toThrow()
    expect(() => placeholderResult.reset()).not.toThrow()

    consumer.mutation.destroy()
    consumer.remove()
  })

  it('should recover without reconstruction when a valid provider is adopted later', async () => {
    const key = createKey()

    class Consumer extends LitElement {
      readonly mutationKey = key

      readonly mutation = createMutationController(this, {
        mutationKey: this.mutationKey,
        mutationFn: (value: number) => sleep(10).then(() => value + 1),
      })
    }

    customElements.define(generateElementName(), Consumer)
    const consumer = new Consumer()
    container.append(consumer)

    await vi.advanceTimersByTimeAsync(0)
    expect(() => consumer.mutation()).toThrow(/No QueryClient available/)

    const provider = document.createElement(
      providerTagName,
    ) as QueryClientProvider
    provider.client = queryClient
    provider.append(consumer)
    container.append(provider)
    await provider.updateComplete

    const mutatePromise = consumer.mutation.mutateAsync(1)
    await vi.advanceTimersByTimeAsync(10)
    await expect(mutatePromise).resolves.toBe(2)
    expect(consumer.mutation().isSuccess).toBe(true)

    consumer.mutation.destroy()
    provider.remove()
  })

  it('should not throw for a mutation controller on an already-connected host with an explicit client', async () => {
    // Regression test for SSR hydration scenario where controller is created
    // during willUpdate on an already-connected host.
    class Host extends LitElement {
      mutation?: MutationResultAccessor<number, Error, number, unknown>
    }

    customElements.define(generateElementName(), Host)
    const host = new Host()
    container.append(host)
    await host.updateComplete

    // Lit calls hostConnected immediately when a controller is added to an
    // already-connected host
    host.mutation = createMutationController(
      host,
      {
        mutationKey: createKey(),
        mutationFn: (value: number) => sleep(10).then(() => value * 2),
      },
      queryClient,
    )
    const mutation = host.mutation

    // Wait for the deferred onConnected to complete
    await vi.advanceTimersByTimeAsync(0)

    // Mutation controller should work correctly
    expect(mutation().isIdle).toBe(true)

    const mutatePromise = mutation.mutateAsync(5)
    await vi.advanceTimersByTimeAsync(10)
    await expect(mutatePromise).resolves.toBe(10)
    expect(mutation().isSuccess).toBe(true)

    mutation.destroy()
  })

  it('should defer explicit-client mutation accessors until host fields are initialized', async () => {
    const key = createKey()

    class DeferredExplicitMutationHost extends LitElement {
      readonly mutation = createMutationController(
        this,
        () => ({
          mutationKey: [...key, this.id],
          mutationFn: (value: number) =>
            sleep(10).then(() => value + this.offset),
        }),
        queryClient,
      )

      readonly firstRead = this.mutation()
      override readonly id = 'alpha'
      readonly offset = 1
    }

    customElements.define(generateElementName(), DeferredExplicitMutationHost)

    expect(() => new DeferredExplicitMutationHost()).not.toThrow()

    const host = new DeferredExplicitMutationHost()
    expect(host.mutation().isIdle).toBe(true)

    container.append(host)

    const mutatePromise = host.mutation.mutateAsync(1)
    await vi.advanceTimersByTimeAsync(10)
    await expect(mutatePromise).resolves.toBe(2)
    expect(
      queryClient
        .getMutationCache()
        .findAll({ mutationKey: key })
        .map((mutation) => mutation.options.mutationKey),
    ).toStrictEqual([[...key, 'alpha']])

    host.mutation.destroy()
  })

  it('should switch mutation controller to new provider client while connected', async () => {
    const key = createKey()
    const clientA = new QueryClient()
    const clientB = new QueryClient()

    const provider = document.createElement(
      providerTagName,
    ) as QueryClientProvider
    provider.client = clientA
    container.append(provider)
    await provider.updateComplete

    class Consumer extends LitElement {
      readonly mutationKey = key

      readonly mutation = createMutationController(this, () => ({
        mutationKey: this.mutationKey,
        mutationFn: (value: number) => sleep(10).then(() => value + 1),
      }))
    }

    customElements.define(generateElementName(), Consumer)
    const consumer = new Consumer()
    provider.append(consumer)

    await vi.advanceTimersByTimeAsync(0)
    const firstMutation = consumer.mutation.mutateAsync(1)
    await vi.advanceTimersByTimeAsync(10)
    await expect(firstMutation).resolves.toBe(2)
    const countAAfterFirst = clientA
      .getMutationCache()
      .findAll({ mutationKey: consumer.mutationKey }).length
    expect(countAAfterFirst).toBe(1)

    provider.client = clientB
    await provider.updateComplete

    const secondMutation = consumer.mutation.mutateAsync(2)
    await vi.advanceTimersByTimeAsync(10)
    await expect(secondMutation).resolves.toBe(3)
    const countAAfterSecond = clientA
      .getMutationCache()
      .findAll({ mutationKey: consumer.mutationKey }).length
    const countBAfterSecond = clientB
      .getMutationCache()
      .findAll({ mutationKey: consumer.mutationKey }).length
    expect(countAAfterSecond).toBe(countAAfterFirst)
    expect(countBAfterSecond).toBe(1)

    consumer.mutation.destroy()
    provider.remove()
  })

  it('should not apply updates from the previous client mutation after switching clients', async () => {
    const clientA = new QueryClient()
    const clientB = new QueryClient()

    const provider = document.createElement(
      providerTagName,
    ) as QueryClientProvider
    provider.client = clientA
    container.append(provider)
    await provider.updateComplete

    class Consumer extends LitElement {
      readonly mutation = createMutationController(this, {
        mutationFn: (value: number) => sleep(10).then(() => value + 1),
      })

      override render() {
        return html`status: ${this.mutation().status}`
      }
    }

    customElements.define(generateElementName(), Consumer)
    const consumer = new Consumer()
    provider.append(consumer)

    await vi.advanceTimersByTimeAsync(0)
    consumer.mutation.mutate(1)
    await vi.advanceTimersByTimeAsync(0)
    expect(consumer.shadowRoot).toHaveTextContent('status: pending')

    provider.client = clientB
    await provider.updateComplete

    await vi.advanceTimersByTimeAsync(0)
    expect(consumer.shadowRoot).toHaveTextContent('status: idle')
    await vi.advanceTimersByTimeAsync(10)
    expect(consumer.shadowRoot).toHaveTextContent('status: idle')

    consumer.mutation.destroy()
    provider.remove()
  })

  it.each([
    { optionsType: 'object', useGetter: false },
    { optionsType: 'getter', useGetter: true },
  ])(
    'should keep following an in-flight mutation when the host is moved by repeat with $optionsType options',
    async ({ useGetter }) => {
      const rowTagName = generateElementName()
      const rowTag = unsafeStatic(rowTagName)
      const onSuccess = vi.fn<(data: string) => void>()

      class Row extends LitElement {
        static override properties = { rowId: { attribute: false } }

        declare rowId: string

        readonly options = {
          mutationFn: (value: string) => sleep(10).then(() => value),
        }

        readonly mutation = createMutationController(
          this,
          useGetter ? () => this.options : this.options,
        )

        override render() {
          return html`status: ${this.mutation().status}`
        }
      }

      class List extends LitElement {
        static override properties = { ids: { attribute: false } }

        declare ids: Array<string>

        constructor() {
          super()
          this.ids = ['1', '2', '3']
        }

        override render() {
          return html`${repeat(
            this.ids,
            (id) => id,
            (id) => staticHtml`<${rowTag} .rowId=${id}></${rowTag}>`,
          )}`
        }
      }

      customElements.define(rowTagName, Row)
      customElements.define(generateElementName(), List)

      const provider = document.createElement(
        providerTagName,
      ) as QueryClientProvider
      provider.client = queryClient
      const list = new List()
      provider.append(list)
      container.append(provider)
      await vi.advanceTimersByTimeAsync(0)

      const getRows = () =>
        Array.from(list.renderRoot.querySelectorAll<Row>(rowTagName))
      const row = getRows()[2]!

      row.mutation.mutate('saved', { onSuccess: (data) => onSuccess(data) })
      await vi.advanceTimersByTimeAsync(0)
      expect(row.shadowRoot).toHaveTextContent('status: pending')

      list.ids = ['3', '1', '2']
      await vi.advanceTimersByTimeAsync(0)
      expect(getRows()[0]).toBe(row)
      expect(row.shadowRoot).toHaveTextContent('status: pending')

      await vi.advanceTimersByTimeAsync(10)
      expect(row.shadowRoot).toHaveTextContent('status: success')
      expect(row.mutation().data).toBe('saved')
      expect(onSuccess).toHaveBeenCalledTimes(1)
      expect(onSuccess).toHaveBeenCalledWith('saved')

      provider.remove()
    },
  )

  it('should show the result of a mutation that settled while the host was detached from its provider', async () => {
    class Consumer extends LitElement {
      readonly mutation = createMutationController(this, {
        mutationFn: (value: number) => sleep(10).then(() => value + 1),
      })

      override render() {
        return html`status: ${this.mutation().status}`
      }
    }

    customElements.define(generateElementName(), Consumer)
    const provider = document.createElement(
      providerTagName,
    ) as QueryClientProvider
    provider.client = queryClient
    const consumer = new Consumer()
    provider.append(consumer)
    container.append(provider)
    await vi.advanceTimersByTimeAsync(0)

    consumer.mutation.mutate(1)
    await vi.advanceTimersByTimeAsync(0)
    expect(consumer.shadowRoot).toHaveTextContent('status: pending')

    consumer.remove()
    await vi.advanceTimersByTimeAsync(10)

    provider.append(consumer)
    await vi.advanceTimersByTimeAsync(0)
    expect(consumer.shadowRoot).toHaveTextContent('status: success')
    expect(consumer.mutation().data).toBe(2)

    provider.remove()
  })

  it('should run a mutation started while the host is removed and show its result after reconnecting', async () => {
    const mutationFn = vi.fn<(value: number) => Promise<number>>((value) =>
      sleep(10).then(() => value + 1),
    )

    class Consumer extends LitElement {
      readonly mutation = createMutationController(this, { mutationFn })

      override render() {
        return html`data: ${this.mutation().data}`
      }
    }

    customElements.define(generateElementName(), Consumer)
    const provider = document.createElement(
      providerTagName,
    ) as QueryClientProvider
    provider.client = queryClient
    const consumer = new Consumer()
    provider.append(consumer)
    container.append(provider)
    await vi.advanceTimersByTimeAsync(0)

    consumer.mutation.mutate(1)
    await vi.advanceTimersByTimeAsync(10)
    expect(consumer.shadowRoot).toHaveTextContent('data: 2')

    consumer.remove()
    await vi.advanceTimersByTimeAsync(0)
    expect(consumer.mutation().data).toBe(2)

    const secondMutation = consumer.mutation.mutateAsync(2)
    await vi.advanceTimersByTimeAsync(10)
    await expect(secondMutation).resolves.toBe(3)
    consumer.mutation.mutate(3)
    await vi.advanceTimersByTimeAsync(10)
    expect(mutationFn).toHaveBeenCalledTimes(3)

    provider.append(consumer)
    await vi.advanceTimersByTimeAsync(0)
    expect(consumer.shadowRoot).toHaveTextContent('data: 4')

    provider.remove()
  })

  it('should reset the mutation when reset is called in connectedCallback after a move', async () => {
    class Consumer extends LitElement {
      readonly mutation = createMutationController(this, {
        mutationFn: (value: number) => sleep(10).then(() => value + 1),
      })

      override connectedCallback() {
        super.connectedCallback()
        this.mutation.reset()
      }

      override render() {
        return html`status: ${this.mutation().status}`
      }
    }

    customElements.define(generateElementName(), Consumer)
    const provider = document.createElement(
      providerTagName,
    ) as QueryClientProvider
    provider.client = queryClient
    const consumer = new Consumer()
    provider.append(consumer)
    container.append(provider)
    await vi.advanceTimersByTimeAsync(0)

    consumer.mutation.mutate(1)
    await vi.advanceTimersByTimeAsync(10)
    expect(consumer.shadowRoot).toHaveTextContent('status: success')

    provider.append(consumer)
    await vi.advanceTimersByTimeAsync(0)
    expect(consumer.shadowRoot).toHaveTextContent('status: idle')

    provider.remove()
  })

  it('should reset the mutation when reset is called while the host is removed', async () => {
    class Consumer extends LitElement {
      readonly mutation = createMutationController(this, {
        mutationFn: (value: number) => sleep(10).then(() => value + 1),
      })

      override render() {
        return html`status: ${this.mutation().status}`
      }
    }

    customElements.define(generateElementName(), Consumer)
    const provider = document.createElement(
      providerTagName,
    ) as QueryClientProvider
    provider.client = queryClient
    const consumer = new Consumer()
    provider.append(consumer)
    container.append(provider)
    await vi.advanceTimersByTimeAsync(0)

    consumer.mutation.mutate(1)
    await vi.advanceTimersByTimeAsync(10)
    expect(consumer.shadowRoot).toHaveTextContent('status: success')

    consumer.remove()
    consumer.mutation.reset()
    expect(consumer.mutation().status).toBe('idle')

    provider.append(consumer)
    await vi.advanceTimersByTimeAsync(0)
    expect(consumer.shadowRoot).toHaveTextContent('status: idle')

    provider.remove()
  })

  it('should use the latest getter options for a mutation started while the host is removed', async () => {
    const save = vi.fn<(id: string) => Promise<string>>((id) =>
      sleep(10).then(() => id),
    )

    class Consumer extends LitElement {
      static override properties = { todoId: { attribute: false } }

      declare todoId: string

      readonly mutation = createMutationController(this, () => {
        const id = this.todoId
        return { mutationFn: () => save(id) }
      })

      override render() {
        return html`status: ${this.mutation().status}`
      }
    }

    customElements.define(generateElementName(), Consumer)
    const provider = document.createElement(
      providerTagName,
    ) as QueryClientProvider
    provider.client = queryClient
    const consumer = new Consumer()
    consumer.todoId = '1'
    provider.append(consumer)
    container.append(provider)
    await vi.advanceTimersByTimeAsync(0)

    consumer.remove()
    consumer.todoId = '2'
    await vi.advanceTimersByTimeAsync(0)

    consumer.mutation.mutate()
    await vi.advanceTimersByTimeAsync(10)
    expect(save).toHaveBeenCalledTimes(1)
    expect(save).toHaveBeenCalledWith('2')

    provider.remove()
  })

  it('should drop an in-flight mutation and reject new ones when destroyed under a provider', async () => {
    const mutationFn = vi.fn<(value: number) => Promise<number>>((value) =>
      sleep(10).then(() => value + 1),
    )

    class Consumer extends LitElement {
      readonly mutation = createMutationController(this, { mutationFn })

      override render() {
        return html`status: ${this.mutation().status}`
      }
    }

    customElements.define(generateElementName(), Consumer)
    const provider = document.createElement(
      providerTagName,
    ) as QueryClientProvider
    provider.client = queryClient
    const consumer = new Consumer()
    provider.append(consumer)
    container.append(provider)
    await vi.advanceTimersByTimeAsync(0)

    consumer.mutation.mutate(1)
    await vi.advanceTimersByTimeAsync(0)
    expect(consumer.mutation().status).toBe('pending')

    consumer.mutation.destroy()
    expect(consumer.mutation().status).toBe('idle')
    expect(() => consumer.mutation.mutate(2)).toThrow(
      /No QueryClient available/,
    )
    await expect(consumer.mutation.mutateAsync(3)).rejects.toThrow(
      /No QueryClient available/,
    )

    await vi.advanceTimersByTimeAsync(10)
    expect(consumer.mutation().status).toBe('idle')
    expect(mutationFn).toHaveBeenCalledTimes(1)

    provider.remove()
  })

  it.each([
    { optionsType: 'object', useGetter: false },
    { optionsType: 'getter', useGetter: true },
  ])(
    'should not render the previous result under a provider with a different client with $optionsType options',
    async ({ useGetter }) => {
      const renderedStatuses: Array<string> = []

      class Consumer extends LitElement {
        static override properties = { label: { attribute: false } }

        declare label: string

        readonly options = {
          mutationFn: (value: number) => sleep(10).then(() => value + 1),
        }

        readonly mutation = createMutationController(
          this,
          useGetter ? () => this.options : this.options,
        )

        override render() {
          renderedStatuses.push(this.mutation().status)
          return html`${this.label}: ${this.mutation().status}`
        }
      }

      customElements.define(generateElementName(), Consumer)
      const providerA = document.createElement(
        providerTagName,
      ) as QueryClientProvider
      providerA.client = queryClient
      const providerB = document.createElement(
        providerTagName,
      ) as QueryClientProvider
      providerB.client = new QueryClient()
      const consumer = new Consumer()
      providerA.append(consumer)
      container.append(providerA, providerB)
      await vi.advanceTimersByTimeAsync(0)

      consumer.mutation.mutate(1)
      await vi.advanceTimersByTimeAsync(10)
      expect(renderedStatuses.at(-1)).toBe('success')
      renderedStatuses.length = 0

      // The property change queues the host update before the move.
      consumer.label = 'moved'
      providerB.append(consumer)
      await vi.advanceTimersByTimeAsync(0)
      expect(consumer.shadowRoot).toHaveTextContent('moved: idle')
      expect(new Set(renderedStatuses)).toStrictEqual(new Set(['idle']))

      providerA.remove()
      providerB.remove()
    },
  )

  it('should reconnect mutation controller under a different provider and bind the new nearest client', async () => {
    const key = createKey()
    const clientA = new QueryClient()
    const clientB = new QueryClient()

    const providerA = document.createElement(
      providerTagName,
    ) as QueryClientProvider
    providerA.client = clientA
    const providerB = document.createElement(
      providerTagName,
    ) as QueryClientProvider
    providerB.client = clientB

    class Consumer extends LitElement {
      readonly mutationKey = key

      readonly mutation = createMutationController(this, () => ({
        mutationKey: this.mutationKey,
        mutationFn: (value: number) => sleep(10).then(() => value + 1),
      }))
    }

    customElements.define(generateElementName(), Consumer)
    const consumer = new Consumer()
    providerA.append(consumer)
    container.append(providerA)
    await providerA.updateComplete

    const firstMutation = consumer.mutation.mutateAsync(1)
    await vi.advanceTimersByTimeAsync(10)
    await expect(firstMutation).resolves.toBe(2)

    consumer.remove()
    providerA.remove()

    providerB.append(consumer)
    container.append(providerB)
    await providerB.updateComplete
    await consumer.updateComplete
    expect(consumer.mutation().status).toBe('idle')

    const secondMutation = consumer.mutation.mutateAsync(2)
    await vi.advanceTimersByTimeAsync(10)
    await expect(secondMutation).resolves.toBe(3)
    expect(
      clientA.getMutationCache().findAll({ mutationKey: consumer.mutationKey }),
    ).toHaveLength(1)
    expect(
      clientB.getMutationCache().findAll({ mutationKey: consumer.mutationKey }),
    ).toHaveLength(1)

    consumer.mutation.destroy()
    providerB.remove()
  })

  it('should render mutation results based on the current status', async () => {
    class Host extends LitElement {
      readonly mutation = createMutationController(
        this,
        { mutationFn: (value: number) => sleep(10).then(() => value + 1) },
        queryClient,
      )

      override render() {
        return html`${this.mutation.render({
          idle: () => 'idle-ui',
          pending: () => 'pending-ui',
          success: (result) => `success-${result.data}`,
          error: () => 'error-ui',
        })}`
      }
    }

    customElements.define(generateElementName(), Host)
    const host = new Host()
    expect(
      host.mutation.render({
        idle: () => 'idle-ui',
        pending: () => 'pending-ui',
        success: () => 'success-ui',
        error: () => 'error-ui',
      }),
    ).toBe('idle-ui')

    container.append(host)
    await host.updateComplete
    const mutationPromise = host.mutation.mutateAsync(1)
    await vi.advanceTimersByTimeAsync(0)
    await host.updateComplete
    expect(host.shadowRoot).toHaveTextContent('pending-ui')
    expect(
      host.mutation.render({
        idle: () => 'idle-ui',
        pending: () => 'pending-ui',
        success: () => 'success-ui',
        error: () => 'error-ui',
      }),
    ).toBe('pending-ui')

    await vi.advanceTimersByTimeAsync(10)
    await expect(mutationPromise).resolves.toBe(2)
    await host.updateComplete
    expect(host.shadowRoot).toHaveTextContent('success-2')

    host.mutation.destroy()
  })

  it('should render the error branch when a mutation fails', async () => {
    class Host extends LitElement {
      readonly mutation = createMutationController(
        this,
        {
          mutationFn: async () => {
            throw new Error('render-mutation-failed')
          },
        },
        queryClient,
      )

      override render() {
        return html`${this.mutation.render({
          idle: () => 'idle-ui',
          pending: () => 'pending-ui',
          success: () => 'success-ui',
          error: (result) => result.error.message,
        })}`
      }
    }

    customElements.define(generateElementName(), Host)
    const host = new Host()
    container.append(host)
    await host.updateComplete

    await expect(host.mutation.mutateAsync(undefined)).rejects.toThrow(
      'render-mutation-failed',
    )
    await host.updateComplete
    expect(host.shadowRoot).toHaveTextContent('render-mutation-failed')

    host.mutation.destroy()
  })

  it('should return undefined when no renderer matches the mutation status', () => {
    class Host extends LitElement {
      readonly mutation = createMutationController(
        this,
        { mutationFn: async (value: number) => value + 1 },
        queryClient,
      )
    }

    customElements.define(generateElementName(), Host)
    const host = new Host()
    expect(
      host.mutation.render({ success: () => 'success-ui' }),
    ).toBeUndefined()

    host.mutation.destroy()
  })
})
