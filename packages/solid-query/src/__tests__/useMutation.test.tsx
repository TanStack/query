import { fireEvent, render } from '@solidjs/testing-library'
import { createKey, sleep } from '@tanstack/query-test-utils'
import {
  MutationCache,
  QueryCache,
  QueryClient,
  useMutation,
} from '@tanstack/solid-query'
import {
  ErrorBoundary,
  createEffect,
  createRenderEffect,
  createSignal,
} from 'solid-js'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  mockOnlineManagerIsOnline,
  renderWithClient,
  setActTimeout,
} from './utils'
import type {
  MutationFunctionContext,
  UseMutationResult,
} from '@tanstack/solid-query'

describe('useMutation', () => {
  let queryCache: QueryCache
  let mutationCache: MutationCache
  let queryClient: QueryClient

  beforeEach(() => {
    vi.useFakeTimers()
    queryCache = new QueryCache()
    mutationCache = new MutationCache()
    queryClient = new QueryClient({ queryCache, mutationCache })
  })

  afterEach(() => {
    queryClient.clear()
    vi.useRealTimers()
  })

  it('should be able to reset `data`', async () => {
    function Page() {
      const mutation = useMutation(() => ({
        mutationFn: () => Promise.resolve('mutation'),
      }))

      return (
        <div>
          <h1>{mutation.data ?? 'empty'}</h1>
          <button onClick={() => mutation.reset()}>reset</button>
          <button onClick={() => mutation.mutate()}>mutate</button>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, () => <Page />)

    expect(rendered.getByRole('heading').textContent).toBe('empty')

    fireEvent.click(rendered.getByRole('button', { name: /mutate/i }))
    await vi.advanceTimersByTimeAsync(0)
    expect(rendered.getByRole('heading').textContent).toBe('mutation')

    fireEvent.click(rendered.getByRole('button', { name: /reset/i }))
    expect(rendered.getByRole('heading').textContent).toBe('empty')
  })

  it('should be able to reset `error`', async () => {
    vi.spyOn(console, 'error').mockReturnValue(undefined)

    function Page() {
      const mutation = useMutation<string, Error>(() => ({
        mutationFn: () => {
          const err = new Error('Expected mock error. All is well!')
          err.stack = ''
          return Promise.reject(err)
        },
      }))

      return (
        <div>
          {mutation.error && <h1>{mutation.error.message}</h1>}
          <button onClick={() => mutation.reset()}>reset</button>
          <button onClick={() => mutation.mutate()}>mutate</button>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, () => <Page />)

    expect(rendered.queryByRole('heading')).not.toBeInTheDocument()

    fireEvent.click(rendered.getByRole('button', { name: /mutate/i }))
    await vi.advanceTimersByTimeAsync(0)
    expect(rendered.getByRole('heading').textContent).toBe(
      'Expected mock error. All is well!',
    )

    fireEvent.click(rendered.getByRole('button', { name: /reset/i }))
    expect(rendered.queryByRole('heading')).not.toBeInTheDocument()
  })

  it('should call mutate callbacks when useMutation has no callbacks', async () => {
    const callbacks: Array<string> = []

    function Page() {
      const mutation = useMutation(() => ({
        mutationFn: (text: string) => sleep(10).then(() => text),
      }))

      return (
        <button
          onClick={() =>
            mutation.mutate('todo', {
              onSuccess: () => {
                callbacks.push('mutate.onSuccess')
              },
              onSettled: () => {
                callbacks.push('mutate.onSettled')
              },
            })
          }
        >
          mutate
        </button>
      )
    }

    const rendered = renderWithClient(queryClient, () => <Page />)

    fireEvent.click(rendered.getByRole('button', { name: /mutate/i }))
    await vi.advanceTimersByTimeAsync(10)
    expect(callbacks).toStrictEqual(['mutate.onSuccess', 'mutate.onSettled'])
  })

  it('should call mutate error callbacks when useMutation has no callbacks', async () => {
    const callbacks: Array<string> = []

    function Page() {
      const mutation = useMutation(() => ({
        mutationFn: (_text: string) =>
          sleep(10).then(() => {
            throw new Error('oops')
          }),
      }))

      return (
        <button
          onClick={() =>
            mutation.mutate('todo', {
              onError: () => {
                callbacks.push('mutate.onError')
              },
              onSettled: () => {
                callbacks.push('mutate.onSettled')
              },
            })
          }
        >
          mutate
        </button>
      )
    }

    const rendered = renderWithClient(queryClient, () => <Page />)

    fireEvent.click(rendered.getByRole('button', { name: /mutate/i }))
    await vi.advanceTimersByTimeAsync(10)
    expect(callbacks).toStrictEqual(['mutate.onError', 'mutate.onSettled'])
  })

  it('should call only mutate onSuccess when useMutation has no callbacks', async () => {
    const callbacks: Array<string> = []

    function Page() {
      const mutation = useMutation(() => ({
        mutationFn: (text: string) => sleep(10).then(() => text),
      }))

      return (
        <button
          onClick={() =>
            mutation.mutate('todo', {
              onSuccess: () => {
                callbacks.push('mutate.onSuccess')
              },
            })
          }
        >
          mutate
        </button>
      )
    }

    const rendered = renderWithClient(queryClient, () => <Page />)

    fireEvent.click(rendered.getByRole('button', { name: /mutate/i }))
    await vi.advanceTimersByTimeAsync(10)
    expect(callbacks).toStrictEqual(['mutate.onSuccess'])
  })

  it('should call only mutate onError when useMutation has no callbacks', async () => {
    const callbacks: Array<string> = []

    function Page() {
      const mutation = useMutation(() => ({
        mutationFn: (_text: string) =>
          sleep(10).then(() => {
            throw new Error('oops')
          }),
      }))

      return (
        <button
          onClick={() =>
            mutation.mutate('todo', {
              onError: () => {
                callbacks.push('mutate.onError')
              },
            })
          }
        >
          mutate
        </button>
      )
    }

    const rendered = renderWithClient(queryClient, () => <Page />)

    fireEvent.click(rendered.getByRole('button', { name: /mutate/i }))
    await vi.advanceTimersByTimeAsync(10)
    expect(callbacks).toStrictEqual(['mutate.onError'])
  })

  it('should call only mutate onSettled when useMutation has no callbacks', async () => {
    const callbacks: Array<string> = []

    function Page() {
      const mutation = useMutation(() => ({
        mutationFn: (text: string) => sleep(10).then(() => text),
      }))

      return (
        <button
          onClick={() =>
            mutation.mutate('todo', {
              onSettled: () => {
                callbacks.push('mutate.onSettled')
              },
            })
          }
        >
          mutate
        </button>
      )
    }

    const rendered = renderWithClient(queryClient, () => <Page />)

    fireEvent.click(rendered.getByRole('button', { name: /mutate/i }))
    await vi.advanceTimersByTimeAsync(10)
    expect(callbacks).toStrictEqual(['mutate.onSettled'])
  })

  it('should call mutateAsync callbacks when useMutation has no callbacks', async () => {
    const callbacks: Array<string> = []

    function Page() {
      const mutation = useMutation(() => ({
        mutationFn: (text: string) => sleep(10).then(() => text),
      }))

      createEffect(() => {
        setActTimeout(async () => {
          await mutation.mutateAsync('todo', {
            onSuccess: () => {
              callbacks.push('mutateAsync.onSuccess')
            },
            onSettled: () => {
              callbacks.push('mutateAsync.onSettled')
            },
          })
        }, 0)
      })

      return null
    }

    renderWithClient(queryClient, () => <Page />)

    await vi.advanceTimersByTimeAsync(10)
    expect(callbacks).toStrictEqual([
      'mutateAsync.onSuccess',
      'mutateAsync.onSettled',
    ])
  })

  it('should call mutateAsync error callbacks when useMutation has no callbacks', async () => {
    const callbacks: Array<string> = []

    function Page() {
      const mutation = useMutation(() => ({
        mutationFn: (_text: string) =>
          sleep(10).then(() => {
            throw new Error('oops')
          }),
      }))

      createEffect(() => {
        setActTimeout(async () => {
          try {
            await mutation.mutateAsync('todo', {
              onError: () => {
                callbacks.push('mutateAsync.onError')
              },
              onSettled: () => {
                callbacks.push('mutateAsync.onSettled')
              },
            })
          } catch {}
        }, 0)
      })

      return null
    }

    renderWithClient(queryClient, () => <Page />)

    await vi.advanceTimersByTimeAsync(10)
    expect(callbacks).toStrictEqual([
      'mutateAsync.onError',
      'mutateAsync.onSettled',
    ])
  })

  it('should call only mutateAsync onSuccess when useMutation has no callbacks', async () => {
    const callbacks: Array<string> = []

    function Page() {
      const mutation = useMutation(() => ({
        mutationFn: (text: string) => sleep(10).then(() => text),
      }))

      createEffect(() => {
        setActTimeout(async () => {
          await mutation.mutateAsync('todo', {
            onSuccess: () => {
              callbacks.push('mutateAsync.onSuccess')
            },
          })
        }, 0)
      })

      return null
    }

    renderWithClient(queryClient, () => <Page />)

    await vi.advanceTimersByTimeAsync(10)
    expect(callbacks).toStrictEqual(['mutateAsync.onSuccess'])
  })

  it('should call only mutateAsync onError when useMutation has no callbacks', async () => {
    const callbacks: Array<string> = []

    function Page() {
      const mutation = useMutation(() => ({
        mutationFn: (_text: string) =>
          sleep(10).then(() => {
            throw new Error('oops')
          }),
      }))

      createEffect(() => {
        setActTimeout(async () => {
          try {
            await mutation.mutateAsync('todo', {
              onError: () => {
                callbacks.push('mutateAsync.onError')
              },
            })
          } catch {}
        }, 0)
      })

      return null
    }

    renderWithClient(queryClient, () => <Page />)

    await vi.advanceTimersByTimeAsync(10)
    expect(callbacks).toStrictEqual(['mutateAsync.onError'])
  })

  it('should call only mutateAsync onSettled when useMutation has no callbacks', async () => {
    const callbacks: Array<string> = []

    function Page() {
      const mutation = useMutation(() => ({
        mutationFn: (text: string) => sleep(10).then(() => text),
      }))

      createEffect(() => {
        setActTimeout(async () => {
          await mutation.mutateAsync('todo', {
            onSettled: () => {
              callbacks.push('mutateAsync.onSettled')
            },
          })
        }, 0)
      })

      return null
    }

    renderWithClient(queryClient, () => <Page />)

    await vi.advanceTimersByTimeAsync(10)
    expect(callbacks).toStrictEqual(['mutateAsync.onSettled'])
  })

  it('should be able to call `onSuccess` and `onSettled` after each successful mutate', async () => {
    const [count, setCount] = createSignal(0)
    const onSuccessMock = vi.fn<(data: number) => void>()
    const onSettledMock = vi.fn<(data: number | undefined) => void>()

    function Page() {
      const mutation = useMutation(() => ({
        mutationFn: (vars: { count: number }) => Promise.resolve(vars.count),
        onSuccess: (data) => {
          onSuccessMock(data)
        },
        onSettled: (data) => {
          onSettledMock(data)
        },
      }))

      return (
        <div>
          <h1>{count()}</h1>
          <button
            onClick={() => {
              setCount((c) => c + 1)
              return mutation.mutate({ count: count() })
            }}
          >
            mutate
          </button>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, () => <Page />)

    expect(rendered.getByRole('heading').textContent).toBe('0')

    fireEvent.click(rendered.getByRole('button', { name: /mutate/i }))
    fireEvent.click(rendered.getByRole('button', { name: /mutate/i }))
    fireEvent.click(rendered.getByRole('button', { name: /mutate/i }))
    await vi.advanceTimersByTimeAsync(0)
    expect(rendered.getByRole('heading').textContent).toBe('3')

    expect(onSuccessMock).toHaveBeenCalledTimes(3)

    expect(onSuccessMock).toHaveBeenNthCalledWith(1, 1)
    expect(onSuccessMock).toHaveBeenNthCalledWith(2, 2)
    expect(onSuccessMock).toHaveBeenNthCalledWith(3, 3)

    expect(onSettledMock).toHaveBeenCalledTimes(3)

    expect(onSettledMock).toHaveBeenNthCalledWith(1, 1)
    expect(onSettledMock).toHaveBeenNthCalledWith(2, 2)
    expect(onSettledMock).toHaveBeenNthCalledWith(3, 3)
  })

  it('should set correct values for `failureReason` and `failureCount` on multiple mutate calls', async () => {
    const [count, setCount] = createSignal(0)
    type Value = { count: number }

    const mutateFn = vi.fn<(value: Value) => Promise<Value>>()

    mutateFn.mockRejectedValueOnce(new Error('Error test Jonas'))

    mutateFn.mockImplementation((value) => sleep(10).then(() => value))

    function Page() {
      const mutation = useMutation(() => ({
        mutationFn: mutateFn,
      }))

      return (
        <div>
          <h1>Data {mutation.data?.count}</h1>
          <h2>Status {mutation.status}</h2>
          <h2>Failed {mutation.failureCount} times</h2>
          <h2>Failed because {mutation.failureReason?.message ?? 'null'}</h2>
          <button
            onClick={() => {
              setCount((c) => c + 1)
              return mutation.mutate({ count: count() })
            }}
          >
            mutate
          </button>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, () => <Page />)

    expect(rendered.getByText('Data')).toBeInTheDocument()

    fireEvent.click(rendered.getByRole('button', { name: /mutate/i }))
    expect(rendered.getByText('Data')).toBeInTheDocument()
    await vi.advanceTimersByTimeAsync(0)
    expect(rendered.getByText('Status error')).toBeInTheDocument()
    expect(rendered.getByText('Failed 1 times')).toBeInTheDocument()
    expect(
      rendered.getByText('Failed because Error test Jonas'),
    ).toBeInTheDocument()

    fireEvent.click(rendered.getByRole('button', { name: /mutate/i }))
    await vi.advanceTimersByTimeAsync(0)
    expect(rendered.getByText('Status pending')).toBeInTheDocument()
    await vi.advanceTimersByTimeAsync(10)
    expect(rendered.getByText('Status success')).toBeInTheDocument()
    expect(rendered.getByText('Data 2')).toBeInTheDocument()
    expect(rendered.getByText('Failed 0 times')).toBeInTheDocument()
    expect(rendered.getByText('Failed because null')).toBeInTheDocument()
  })

  it('should be able to call `onError` and `onSettled` after each failed mutate', async () => {
    const onErrorMock = vi.fn<(message: string) => void>()
    const onSettledMock = vi.fn<(message: string | undefined) => void>()
    const [count, setCount] = createSignal(0)

    function Page() {
      const mutation = useMutation(() => ({
        mutationFn: (vars: { count: number }) => {
          const error = new Error(
            `Expected mock error. All is well! ${vars.count}`,
          )
          error.stack = ''
          return Promise.reject(error)
        },
        onError: (error: Error) => {
          onErrorMock(error.message)
        },
        onSettled: (_data, error) => {
          onSettledMock(error?.message)
        },
      }))

      return (
        <div>
          <h1>{count()}</h1>
          <button
            onClick={() => {
              setCount((c) => c + 1)
              return mutation.mutate({ count: count() })
            }}
          >
            mutate
          </button>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, () => <Page />)

    expect(rendered.getByRole('heading').textContent).toBe('0')

    fireEvent.click(rendered.getByRole('button', { name: /mutate/i }))
    fireEvent.click(rendered.getByRole('button', { name: /mutate/i }))
    fireEvent.click(rendered.getByRole('button', { name: /mutate/i }))
    await vi.advanceTimersByTimeAsync(0)
    expect(rendered.getByRole('heading').textContent).toBe('3')

    expect(onErrorMock).toHaveBeenCalledTimes(3)
    expect(onErrorMock).toHaveBeenNthCalledWith(
      1,
      'Expected mock error. All is well! 1',
    )
    expect(onErrorMock).toHaveBeenNthCalledWith(
      2,
      'Expected mock error. All is well! 2',
    )
    expect(onErrorMock).toHaveBeenNthCalledWith(
      3,
      'Expected mock error. All is well! 3',
    )

    expect(onSettledMock).toHaveBeenCalledTimes(3)
    expect(onSettledMock).toHaveBeenNthCalledWith(
      1,
      'Expected mock error. All is well! 1',
    )
    expect(onSettledMock).toHaveBeenNthCalledWith(
      2,
      'Expected mock error. All is well! 2',
    )
    expect(onSettledMock).toHaveBeenNthCalledWith(
      3,
      'Expected mock error. All is well! 3',
    )
  })

  it('should be able to override the useMutation success callbacks', async () => {
    const callbacks: Array<string> = []

    function Page() {
      const mutation = useMutation(() => ({
        mutationFn: (text: string) => Promise.resolve(text),
        onSuccess: () => {
          callbacks.push('useMutation.onSuccess')
        },
        onSettled: () => {
          callbacks.push('useMutation.onSettled')
        },
      }))

      createEffect(() => {
        setActTimeout(async () => {
          try {
            const result = await mutation.mutateAsync('todo', {
              onSuccess: () => {
                callbacks.push('mutateAsync.onSuccess')
              },
              onSettled: () => {
                callbacks.push('mutateAsync.onSettled')
              },
            })
            callbacks.push(`mutateAsync.result:${result}`)
          } catch {}
        }, 10)
      })

      return null
    }

    renderWithClient(queryClient, () => <Page />)

    await vi.advanceTimersByTimeAsync(10)
    expect(callbacks).toStrictEqual([
      'useMutation.onSuccess',
      'useMutation.onSettled',
      'mutateAsync.onSuccess',
      'mutateAsync.onSettled',
      'mutateAsync.result:todo',
    ])
  })

  it('should be able to override the error callbacks when using mutateAsync', async () => {
    const callbacks: Array<string> = []

    function Page() {
      const mutation = useMutation(() => ({
        mutationFn: (_text: string) => Promise.reject(new Error('oops')),

        onError: () => {
          callbacks.push('useMutation.onError')
        },
        onSettled: () => {
          callbacks.push('useMutation.onSettled')
        },
      }))

      createEffect(() => {
        setActTimeout(async () => {
          try {
            await mutation.mutateAsync('todo', {
              onError: () => {
                callbacks.push('mutateAsync.onError')
              },
              onSettled: () => {
                callbacks.push('mutateAsync.onSettled')
              },
            })
          } catch (error) {
            callbacks.push(`mutateAsync.error:${(error as Error).message}`)
          }
        }, 10)
      })

      return null
    }

    renderWithClient(queryClient, () => <Page />)

    await vi.advanceTimersByTimeAsync(10)
    expect(callbacks).toStrictEqual([
      'useMutation.onError',
      'useMutation.onSettled',
      'mutateAsync.onError',
      'mutateAsync.onSettled',
      'mutateAsync.error:oops',
    ])
  })

  it('should be able to use mutation defaults', async () => {
    const key = createKey()

    queryClient.setMutationDefaults(key, {
      mutationFn: (text: string) => sleep(10).then(() => text),
    })

    const states: Array<UseMutationResult<any, any, any, any>> = []

    function Page() {
      const mutation = useMutation<string, unknown, string>(() => ({
        mutationKey: key,
      }))

      createRenderEffect(() => {
        states.push({ ...mutation })
      })

      createEffect(() => {
        setActTimeout(() => {
          mutation.mutate('todo')
        }, 10)
      })

      return null
    }

    renderWithClient(queryClient, () => <Page />)

    await vi.advanceTimersByTimeAsync(20)
    expect(states).toHaveLength(3)
    expect(states[0]).toMatchObject({ data: undefined, isPending: false })
    expect(states[1]).toMatchObject({ data: undefined, isPending: true })
    expect(states[2]).toMatchObject({ data: 'todo', isPending: false })
  })

  it('should be able to retry a failed mutation', async () => {
    let count = 0

    function Page() {
      const mutation = useMutation(() => ({
        mutationFn: (_text: string) => {
          count++
          return Promise.reject(new Error('oops'))
        },
        retry: 1,
        retryDelay: 5,
      }))

      createEffect(() => {
        setActTimeout(() => {
          mutation.mutate('todo')
        }, 10)
      })

      return null
    }

    renderWithClient(queryClient, () => <Page />)

    await vi.advanceTimersByTimeAsync(20)
    expect(count).toBe(2)
  })

  it('should not retry mutations while offline', async () => {
    const onlineMock = mockOnlineManagerIsOnline(false)

    let count = 0

    function Page() {
      const mutation = useMutation(() => ({
        mutationFn: (_text: string) => {
          count++
          return Promise.reject(new Error('oops'))
        },
        retry: 1,
        retryDelay: 5,
      }))

      return (
        <div>
          <button onClick={() => mutation.mutate('todo')}>mutate</button>
          <div>
            {`error: ${
              mutation.error instanceof Error ? mutation.error.message : 'null'
            }, status: ${mutation.status}, isPaused: ${String(
              mutation.isPaused,
            )}`}
          </div>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, () => <Page />)

    expect(
      rendered.getByText('error: null, status: idle, isPaused: false'),
    ).toBeInTheDocument()

    window.dispatchEvent(new Event('offline'))

    fireEvent.click(rendered.getByRole('button', { name: /mutate/i }))
    expect(
      rendered.getByText('error: null, status: pending, isPaused: true'),
    ).toBeInTheDocument()

    expect(count).toBe(0)

    onlineMock.mockRestore()
    window.dispatchEvent(new Event('online'))

    await vi.advanceTimersByTimeAsync(5)
    expect(
      rendered.getByText('error: oops, status: error, isPaused: false'),
    ).toBeInTheDocument()

    expect(count).toBe(2)
  })

  it('should call onMutate even if paused', async () => {
    const onlineMock = mockOnlineManagerIsOnline(false)
    const onMutate =
      vi.fn<(variables: string, context: MutationFunctionContext) => void>()
    let count = 0

    function Page() {
      const mutation = useMutation(() => ({
        mutationFn: async (_text: string) => {
          count++
          await sleep(10)
          return count
        },
        onMutate,
      }))

      return (
        <div>
          <button onClick={() => mutation.mutate('todo')}>mutate</button>
          <div>
            data: {mutation.data ?? 'null'}, status: {mutation.status},
            isPaused: {String(mutation.isPaused)}
          </div>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, () => <Page />)

    expect(
      rendered.getByText('data: null, status: idle, isPaused: false'),
    ).toBeInTheDocument()

    window.dispatchEvent(new Event('offline'))

    fireEvent.click(rendered.getByRole('button', { name: /mutate/i }))
    await vi.advanceTimersByTimeAsync(0)
    expect(
      rendered.getByText('data: null, status: pending, isPaused: true'),
    ).toBeInTheDocument()

    expect(onMutate).toHaveBeenCalledTimes(1)
    expect(onMutate).toHaveBeenCalledWith('todo', {
      client: expect.toSatisfy((client) => client === queryClient),
      meta: undefined,
      mutationKey: undefined,
    })

    onlineMock.mockRestore()
    window.dispatchEvent(new Event('online'))

    await vi.advanceTimersByTimeAsync(10)
    expect(
      rendered.getByText('data: 1, status: success, isPaused: false'),
    ).toBeInTheDocument()

    expect(onMutate).toHaveBeenCalledTimes(1)
    expect(count).toBe(1)
  })

  it('should optimistically go to paused state if offline', async () => {
    const onlineMock = mockOnlineManagerIsOnline(false)
    let count = 0
    const states: Array<string> = []

    function Page() {
      const mutation = useMutation(() => ({
        mutationFn: async (_text: string) => {
          count++
          await sleep(10)
          return count
        },
      }))

      createRenderEffect(() => {
        states.push(`${mutation.status}, ${mutation.isPaused}`)
      })

      return (
        <div>
          <button onClick={() => mutation.mutate('todo')}>mutate</button>
          <div>
            data: {mutation.data ?? 'null'}, status: {mutation.status},
            isPaused: {String(mutation.isPaused)}
          </div>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, () => <Page />)

    rendered.getByText('data: null, status: idle, isPaused: false')

    fireEvent.click(rendered.getByRole('button', { name: /mutate/i }))
    expect(
      rendered.getByText('data: null, status: pending, isPaused: true'),
    ).toBeInTheDocument()

    // no intermediate 'pending, false' state is expected because we don't start mutating!
    expect(states[0]).toBe('idle, false')
    expect(states[1]).toBe('pending, true')

    onlineMock.mockReturnValue(true)
    window.dispatchEvent(new Event('online'))

    await vi.advanceTimersByTimeAsync(10)
    expect(
      rendered.getByText('data: 1, status: success, isPaused: false'),
    ).toBeInTheDocument()
  })

  it('should be able to retry a mutation when online', async () => {
    const onlineMock = mockOnlineManagerIsOnline(false)

    let count = 0
    const states: Array<UseMutationResult<any, any, any, any>> = []

    function Page() {
      const mutation = useMutation(() => ({
        mutationFn: (_text: string) =>
          sleep(1).then(() => {
            count++
            return count > 1
              ? Promise.resolve('data')
              : Promise.reject(new Error('oops'))
          }),
        retry: 1,
        retryDelay: 5,
        networkMode: 'offlineFirst',
      }))

      createRenderEffect(() => {
        states.push({ ...mutation })
      })

      createEffect(() => {
        setActTimeout(() => {
          window.dispatchEvent(new Event('offline'))
          mutation.mutate('todo')
        }, 10)
      })

      return null
    }

    renderWithClient(queryClient, () => <Page />)

    await vi.advanceTimersByTimeAsync(16)
    expect(states).toHaveLength(4)
    expect(states[0]).toMatchObject({
      isPending: false,
      isPaused: false,
      failureCount: 0,
      failureReason: null,
    })
    expect(states[1]).toMatchObject({
      isPending: true,
      isPaused: false,
      failureCount: 0,
      failureReason: null,
    })
    expect(states[2]).toMatchObject({
      isPending: true,
      isPaused: false,
      failureCount: 1,
      failureReason: new Error('oops'),
    })
    expect(states[3]).toMatchObject({
      isPending: true,
      isPaused: true,
      failureCount: 1,
      failureReason: new Error('oops'),
    })

    onlineMock.mockRestore()
    window.dispatchEvent(new Event('online'))

    await vi.advanceTimersByTimeAsync(1)
    expect(states).toHaveLength(6)
    expect(states[4]).toMatchObject({
      isPending: true,
      isPaused: false,
      failureCount: 1,
      failureReason: new Error('oops'),
    })
    expect(states[5]).toMatchObject({
      isPending: false,
      isPaused: false,
      failureCount: 0,
      failureReason: null,
      data: 'data',
    })
  })

  it('should not change state if unmounted', async () => {
    const states: Array<UseMutationResult['status']> = []
    function Mutates() {
      const mutation = useMutation(() => ({ mutationFn: () => sleep(10) }))
      createRenderEffect(() => {
        states.push(mutation.status)
      })
      return <button onClick={() => mutation.mutate()}>mutate</button>
    }
    function Page() {
      const [mounted, setMounted] = createSignal(true)
      return (
        <div>
          <button onClick={() => setMounted(false)}>unmount</button>
          {mounted() && <Mutates />}
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, () => <Page />)
    fireEvent.click(rendered.getByText('mutate'))
    await vi.advanceTimersByTimeAsync(0)
    expect(states).toStrictEqual(['idle', 'pending'])

    fireEvent.click(rendered.getByText('unmount'))
    expect(queryClient.getMutationCache().getAll()[0]?.state.status).toBe(
      'pending',
    )

    await vi.advanceTimersByTimeAsync(10)
    expect(queryClient.getMutationCache().getAll()[0]?.state.status).toBe(
      'success',
    )
    expect(states).toStrictEqual(['idle', 'pending'])
  })

  it('should be able to throw an error when throwOnError is set to true', async () => {
    vi.spyOn(console, 'error').mockReturnValue(undefined)

    function Page() {
      const mutation = useMutation<string, Error>(() => ({
        mutationFn: () => {
          const err = new Error('Expected mock error. All is well!')
          err.stack = ''
          return Promise.reject(err)
        },
        throwOnError: true,
      }))

      return (
        <div>
          <button onClick={() => mutation.mutate()}>mutate</button>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, () => (
      <ErrorBoundary
        fallback={() => (
          <div>
            <span>error</span>
          </div>
        )}
      >
        <Page />
      </ErrorBoundary>
    ))

    fireEvent.click(rendered.getByText('mutate'))
    await vi.advanceTimersByTimeAsync(0)
    expect(rendered.getByText('error')).toBeInTheDocument()
  })

  it('should be able to throw an error when throwOnError is a function that returns true', async () => {
    vi.spyOn(console, 'error').mockReturnValue(undefined)

    let boundary = false
    function Page() {
      const mutation = useMutation<string, Error>(() => ({
        mutationFn: () => {
          const err = new Error('mock error')
          err.stack = ''
          return Promise.reject(err)
        },
        throwOnError: () => {
          boundary = !boundary
          return !boundary
        },
      }))

      return (
        <div>
          <button onClick={() => mutation.mutate()}>mutate</button>
          {mutation.error && mutation.error.message}
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, () => (
      <ErrorBoundary
        fallback={() => (
          <div>
            <span>error boundary</span>
          </div>
        )}
      >
        <Page />
      </ErrorBoundary>
    ))

    // first error goes to component
    fireEvent.click(rendered.getByText('mutate'))
    await vi.advanceTimersByTimeAsync(0)
    expect(rendered.getByText('mock error')).toBeInTheDocument()

    // second error goes to boundary
    fireEvent.click(rendered.getByText('mutate'))
    await vi.advanceTimersByTimeAsync(0)
    expect(rendered.getByText('error boundary')).toBeInTheDocument()
  })

  it('should pass meta to mutation on success', async () => {
    const successMock = vi.fn<(message: unknown) => void>()

    const queryClientMutationMeta = new QueryClient({
      mutationCache: new MutationCache({
        onSuccess: (_, __, ___, mutation) => {
          successMock(mutation.meta?.metaSuccessMessage)
        },
      }),
    })

    const metaSuccessMessage = 'mutation succeeded'

    function Page() {
      const mutationSucceed = useMutation(() => ({
        mutationFn: () => Promise.resolve(''),
        meta: { metaSuccessMessage },
      }))

      return (
        <div>
          <button onClick={() => mutationSucceed.mutate()}>succeed</button>
          {mutationSucceed.isSuccess && <div>successTest</div>}
        </div>
      )
    }

    const rendered = renderWithClient(queryClientMutationMeta, () => <Page />)

    fireEvent.click(rendered.getByText('succeed'))
    await vi.advanceTimersByTimeAsync(0)
    expect(rendered.getByText('successTest')).toBeInTheDocument()

    expect(successMock).toHaveBeenCalledTimes(1)
    expect(successMock).toHaveBeenCalledWith(metaSuccessMessage)
  })

  it('should pass meta to mutation on error', async () => {
    const errorMock = vi.fn<(message: unknown) => void>()

    const queryClientMutationMeta = new QueryClient({
      mutationCache: new MutationCache({
        onError: (_, __, ___, mutation) => {
          errorMock(mutation.meta?.metaErrorMessage)
        },
      }),
    })

    const metaErrorMessage = 'mutation failed'

    function Page() {
      const mutationError = useMutation(() => ({
        mutationFn: () => {
          throw new Error('')
        },
        meta: { metaErrorMessage },
      }))

      return (
        <div>
          <button onClick={() => mutationError.mutate()}>error</button>
          {mutationError.isError && <div>errorTest</div>}
        </div>
      )
    }

    const rendered = renderWithClient(queryClientMutationMeta, () => <Page />)

    fireEvent.click(rendered.getByText('error'))
    await vi.advanceTimersByTimeAsync(0)
    expect(rendered.getByText('errorTest')).toBeInTheDocument()

    expect(errorMock).toHaveBeenCalledTimes(1)
    expect(errorMock).toHaveBeenCalledWith(metaErrorMessage)
  })

  it('should call cache callbacks when unmounted', async () => {
    const onSuccess =
      vi.fn<
        (
          data: number,
          variables: string,
          onMutateResult: unknown,
          context: MutationFunctionContext,
        ) => void
      >()
    const onSuccessMutate =
      vi.fn<
        (
          data: number,
          variables: string,
          onMutateResult: unknown,
          context: MutationFunctionContext,
        ) => void
      >()
    const onSettled =
      vi.fn<
        (
          data: number | undefined,
          error: Error | null,
          variables: string,
          onMutateResult: unknown,
          context: MutationFunctionContext,
        ) => void
      >()
    const onSettledMutate =
      vi.fn<
        (
          data: number | undefined,
          error: Error | null,
          variables: string,
          onMutateResult: unknown,
          context: MutationFunctionContext,
        ) => void
      >()
    const mutationKey = createKey()
    let count = 0

    function Page() {
      const [show, setShow] = createSignal(true)
      return (
        <div>
          <button onClick={() => setShow(false)}>hide</button>
          {show() && <Component />}
        </div>
      )
    }

    function Component() {
      const mutation = useMutation(() => ({
        mutationFn: async (_text: string) => {
          count++
          await sleep(10)
          return count
        },
        mutationKey: mutationKey,
        gcTime: 0,
        onSuccess,
        onSettled,
      }))

      return (
        <div>
          <button
            onClick={() =>
              mutation.mutate('todo', {
                onSuccess: onSuccessMutate,
                onSettled: onSettledMutate,
              })
            }
          >
            mutate
          </button>
          <div>
            data: {mutation.data ?? 'null'}, status: {mutation.status},
            isPaused: {String(mutation.isPaused)}
          </div>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, () => <Page />)

    await rendered.findByText('data: null, status: idle, isPaused: false')

    fireEvent.click(rendered.getByRole('button', { name: /mutate/i }))
    fireEvent.click(rendered.getByRole('button', { name: /hide/i }))
    await vi.advanceTimersByTimeAsync(10)
    expect(
      queryClient.getMutationCache().findAll({ mutationKey: mutationKey }),
    ).toHaveLength(0)
    expect(count).toBe(1)

    expect(onSuccess).toHaveBeenCalledTimes(1)
    expect(onSettled).toHaveBeenCalledTimes(1)
    expect(onSuccessMutate).toHaveBeenCalledTimes(0)
    expect(onSettledMutate).toHaveBeenCalledTimes(0)
  })

  it('should call mutate callbacks only for the last observer', async () => {
    const onSuccess =
      vi.fn<
        (
          data: string,
          variables: string,
          onMutateResult: unknown,
          context: MutationFunctionContext,
        ) => void
      >()
    const onSuccessMutate =
      vi.fn<
        (
          data: string,
          variables: string,
          onMutateResult: unknown,
          context: MutationFunctionContext,
        ) => void
      >()
    const onSettled =
      vi.fn<
        (
          data: string | undefined,
          error: Error | null,
          variables: string,
          onMutateResult: unknown,
          context: MutationFunctionContext,
        ) => void
      >()
    const onSettledMutate =
      vi.fn<
        (
          data: string | undefined,
          error: Error | null,
          variables: string,
          onMutateResult: unknown,
          context: MutationFunctionContext,
        ) => void
      >()
    let count = 0

    function Page() {
      const mutation = useMutation(() => ({
        mutationFn: async (_text: string) => {
          count++
          await sleep(10)
          return `result${count}`
        },
        onSuccess,
        onSettled,
      }))

      return (
        <div>
          <button
            onClick={() =>
              mutation.mutate('todo', {
                onSuccess: onSuccessMutate,
                onSettled: onSettledMutate,
              })
            }
          >
            mutate
          </button>
          <div>
            data: {mutation.data ?? 'null'}, status: {mutation.status}
          </div>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, () => <Page />)

    await rendered.findByText('data: null, status: idle')

    fireEvent.click(rendered.getByRole('button', { name: /mutate/i }))
    fireEvent.click(rendered.getByRole('button', { name: /mutate/i }))
    await vi.advanceTimersByTimeAsync(10)
    await rendered.findByText('data: result2, status: success')
    expect(count).toBe(2)

    expect(onSuccess).toHaveBeenCalledTimes(2)
    expect(onSettled).toHaveBeenCalledTimes(2)
    expect(onSuccessMutate).toHaveBeenCalledTimes(1)
    expect(onSuccessMutate).toHaveBeenCalledWith('result2', 'todo', undefined, {
      client: expect.toSatisfy((client) => client === queryClient),
      meta: undefined,
      mutationKey: undefined,
    })
    expect(onSettledMutate).toHaveBeenCalledTimes(1)
    expect(onSettledMutate).toHaveBeenCalledWith(
      'result2',
      null,
      'todo',
      undefined,
      {
        client: expect.toSatisfy((client) => client === queryClient),
        meta: undefined,
        mutationKey: undefined,
      },
    )
  })

  it('should go to error state if onSuccess callback errors', async () => {
    const error = new Error('error from onSuccess')
    const onError =
      vi.fn<
        (
          error: Error,
          variables: string,
          onMutateResult: unknown,
          context: MutationFunctionContext,
        ) => void
      >()

    function Page() {
      const mutation = useMutation(() => ({
        mutationFn: (_text: string) => sleep(10).then(() => 'result'),
        onSuccess: () => Promise.reject(error),
        onError,
      }))

      return (
        <div>
          <button onClick={() => mutation.mutate('todo')}>mutate</button>
          <div>status: {mutation.status}</div>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, () => <Page />)

    await rendered.findByText('status: idle')

    rendered.getByRole('button', { name: /mutate/i }).click()
    await vi.advanceTimersByTimeAsync(10)
    await rendered.findByText('status: error')
    expect(onError).toHaveBeenCalledWith(error, 'todo', undefined, {
      client: expect.toSatisfy((client) => client === queryClient),
      meta: undefined,
      mutationKey: undefined,
    })
  })

  it('should go to error state if onError callback errors', async ({
    onTestFinished,
  }) => {
    const unhandledRejectionFn = vi.fn<NodeJS.UnhandledRejectionListener>()
    process.on('unhandledRejection', unhandledRejectionFn)
    onTestFinished(() => {
      process.off('unhandledRejection', unhandledRejectionFn)
    })

    const error = new Error('error from onError')
    const mutateFnError = new Error('mutateFnError')

    function Page() {
      const mutation = useMutation(() => ({
        mutationFn: (_text: string) =>
          sleep(10).then(() => {
            throw mutateFnError
          }),
        onError: () => Promise.reject(error),
      }))

      return (
        <div>
          <button onClick={() => mutation.mutate('todo')}>mutate</button>
          <div>
            error:{' '}
            {mutation.error instanceof Error ? mutation.error.message : 'null'},
            status: {mutation.status}
          </div>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, () => <Page />)

    await vi.advanceTimersByTimeAsync(10)
    expect(rendered.getByText('error: null, status: idle')).toBeInTheDocument()

    rendered.getByRole('button', { name: /mutate/i }).click()
    await vi.advanceTimersByTimeAsync(10)
    expect(
      rendered.getByText('error: mutateFnError, status: error'),
    ).toBeInTheDocument()
  })

  it('should go to error state if onSettled callback errors', async ({
    onTestFinished,
  }) => {
    const unhandledRejectionFn = vi.fn<NodeJS.UnhandledRejectionListener>()
    process.on('unhandledRejection', unhandledRejectionFn)
    onTestFinished(() => {
      process.off('unhandledRejection', unhandledRejectionFn)
    })

    const error = new Error('error from onSettled')
    const mutateFnError = new Error('mutateFnError')
    const onError =
      vi.fn<
        (
          error: Error,
          variables: string,
          onMutateResult: unknown,
          context: MutationFunctionContext,
        ) => void
      >()

    function Page() {
      const mutation = useMutation(() => ({
        mutationFn: (_text: string) =>
          sleep(10).then(() => {
            throw mutateFnError
          }),
        onSettled: () => Promise.reject(error),
        onError,
      }))

      return (
        <div>
          <button onClick={() => mutation.mutate('todo')}>mutate</button>
          <div>
            error:{' '}
            {mutation.error instanceof Error ? mutation.error.message : 'null'},
            status: {mutation.status}
          </div>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, () => <Page />)

    expect(rendered.getByText('error: null, status: idle')).toBeInTheDocument()

    rendered.getByRole('button', { name: /mutate/i }).click()
    await vi.advanceTimersByTimeAsync(10)
    expect(
      rendered.getByText('error: mutateFnError, status: error'),
    ).toBeInTheDocument()

    expect(onError).toHaveBeenCalledWith(mutateFnError, 'todo', undefined, {
      client: expect.toSatisfy((client) => client === queryClient),
      meta: undefined,
      mutationKey: undefined,
    })
  })

  it('should use provided custom queryClient', async () => {
    function Page() {
      const mutation = useMutation(
        () => ({
          mutationFn: (text: string) => {
            return Promise.resolve(text)
          },
        }),
        () => queryClient,
      )

      return (
        <div>
          <button onClick={() => mutation.mutate('custom client')}>
            mutate
          </button>
          <div>
            data: {mutation.data ?? 'null'}, status: {mutation.status}
          </div>
        </div>
      )
    }

    const rendered = render(() => <Page />)

    expect(rendered.getByText('data: null, status: idle')).toBeInTheDocument()

    fireEvent.click(rendered.getByRole('button', { name: /mutate/i }))
    await vi.advanceTimersByTimeAsync(0)
    expect(
      rendered.getByText('data: custom client, status: success'),
    ).toBeInTheDocument()
  })

  it('should run mutations in the new queryClient when queryClient changes', async () => {
    const key = createKey()

    const queryClient1 = new QueryClient()
    const queryClient2 = new QueryClient()

    function Page(props: { client: () => QueryClient }) {
      const mutation = useMutation(
        () => ({
          mutationKey: key,
          mutationFn: (text: string) => sleep(10).then(() => text),
        }),
        props.client,
      )

      return (
        <div>
          <button onClick={() => mutation.mutate('data')}>mutate</button>
          <div>status: {mutation.status}</div>
        </div>
      )
    }

    const [client, setClient] = createSignal(queryClient1)

    const rendered = render(() => <Page client={client} />)

    fireEvent.click(rendered.getByRole('button', { name: /mutate/i }))
    await vi.advanceTimersByTimeAsync(0)
    expect(rendered.getByText('status: pending')).toBeInTheDocument()

    setClient(queryClient2)
    expect(rendered.getByText('status: idle')).toBeInTheDocument()

    await vi.advanceTimersByTimeAsync(10)
    expect(rendered.getByText('status: idle')).toBeInTheDocument()
    expect(
      queryClient1.getMutationCache().find({ mutationKey: key })?.state.status,
    ).toBe('success')

    fireEvent.click(rendered.getByRole('button', { name: /mutate/i }))
    await vi.advanceTimersByTimeAsync(10)
    expect(rendered.getByText('status: success')).toBeInTheDocument()
    expect(
      queryClient2.getMutationCache().findAll({ mutationKey: key }),
    ).toHaveLength(1)
    expect(
      queryClient1.getMutationCache().findAll({ mutationKey: key }),
    ).toHaveLength(1)

    queryClient1.clear()
    queryClient2.clear()
  })

  it('should run a captured mutateAsync in the new queryClient when queryClient changes', async () => {
    const key = createKey()

    const queryClient1 = new QueryClient()
    const queryClient2 = new QueryClient()

    function Page(props: { client: () => QueryClient }) {
      const mutation = useMutation(
        () => ({
          mutationKey: key,
          mutationFn: (text: string) => sleep(10).then(() => text),
        }),
        props.client,
      )
      const mutateAsync = mutation.mutateAsync

      return (
        <div>
          <button onClick={() => mutateAsync('data')}>mutate</button>
          <div>status: {mutation.status}</div>
        </div>
      )
    }

    const [client, setClient] = createSignal(queryClient1)

    const rendered = render(() => <Page client={client} />)

    setClient(queryClient2)

    fireEvent.click(rendered.getByRole('button', { name: /mutate/i }))
    await vi.advanceTimersByTimeAsync(10)
    expect(rendered.getByText('status: success')).toBeInTheDocument()
    expect(
      queryClient2.getMutationCache().findAll({ mutationKey: key }),
    ).toHaveLength(1)
    expect(
      queryClient1.getMutationCache().findAll({ mutationKey: key }),
    ).toHaveLength(0)

    queryClient1.clear()
    queryClient2.clear()
  })

  it('should update the cache in onMutate and roll back via onMutateResult in onError', async () => {
    const key = createKey()
    queryClient.setQueryData<Array<string>>(key, ['Todo 1'])

    function Page() {
      const mutation = useMutation(() => ({
        mutationFn: () =>
          sleep(10).then(() => Promise.reject(new Error('Some error'))),
        onMutate: async (newTodo: string) => {
          await queryClient.cancelQueries({ queryKey: key })
          const previousTodos = queryClient.getQueryData<Array<string>>(key)

          queryClient.setQueryData<Array<string>>(key, (old) => [
            ...(old ?? []),
            newTodo,
          ])

          return { previousTodos }
        },
        onError: (_err, _newTodo, onMutateResult) => {
          queryClient.setQueryData(key, onMutateResult?.previousTodos)
        },
      }))

      return <button onClick={() => mutation.mutate('Todo 2')}>add</button>
    }

    const rendered = renderWithClient(queryClient, () => <Page />)

    fireEvent.click(rendered.getByRole('button', { name: /add/i }))
    // The optimistic value lands after onMutate's first await, so flush
    // microtasks before asserting.
    await vi.advanceTimersByTimeAsync(0)
    expect(queryClient.getQueryData(key)).toStrictEqual(['Todo 1', 'Todo 2'])
    await vi.advanceTimersByTimeAsync(11)
    expect(queryClient.getQueryData(key)).toStrictEqual(['Todo 1'])
  })

  it('should keep the optimistic update in place when the mutation succeeds', async () => {
    const key = createKey()
    queryClient.setQueryData<Array<string>>(key, ['Todo 1'])

    function Page() {
      const mutation = useMutation(() => ({
        mutationFn: (newTodo: string) => sleep(10).then(() => newTodo),
        onMutate: async (newTodo: string) => {
          await queryClient.cancelQueries({ queryKey: key })
          const previousTodos = queryClient.getQueryData<Array<string>>(key)

          queryClient.setQueryData<Array<string>>(key, (old) => [
            ...(old ?? []),
            newTodo,
          ])

          return { previousTodos }
        },
      }))

      return <button onClick={() => mutation.mutate('Todo 2')}>add</button>
    }

    const rendered = renderWithClient(queryClient, () => <Page />)

    fireEvent.click(rendered.getByRole('button', { name: /add/i }))
    await vi.advanceTimersByTimeAsync(11)
    expect(queryClient.getQueryData(key)).toStrictEqual(['Todo 1', 'Todo 2'])
  })

  it('should be able to run multiple mutateAsync calls in parallel with Promise.all', async () => {
    function Page() {
      const [result, setResult] = createSignal<string>('idle')

      const mutation = useMutation(() => ({
        mutationFn: (file: string) => sleep(10).then(() => `uploaded: ${file}`),
      }))

      return (
        <div>
          <button
            onClick={async () => {
              const results = await Promise.all([
                mutation.mutateAsync('file1'),
                mutation.mutateAsync('file2'),
                mutation.mutateAsync('file3'),
              ])
              setResult(results.join(', '))
            }}
          >
            upload all
          </button>
          <div>result: {result()}</div>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, () => <Page />)

    fireEvent.click(rendered.getByRole('button', { name: /upload all/i }))
    await vi.advanceTimersByTimeAsync(11)
    expect(
      rendered.getByText(
        'result: uploaded: file1, uploaded: file2, uploaded: file3',
      ),
    ).toBeInTheDocument()
  })

  it('should handle Promise.all rejection when one parallel mutateAsync call fails', async () => {
    function Page() {
      const [result, setResult] = createSignal<string>('idle')

      const mutation = useMutation(() => ({
        mutationFn: async (file: string) => {
          await sleep(10)
          if (file === 'file2') {
            throw new Error('upload failed')
          }
          return `uploaded: ${file}`
        },
        retry: false,
      }))

      return (
        <div>
          <button
            onClick={async () => {
              try {
                const results = await Promise.all([
                  mutation.mutateAsync('file1'),
                  mutation.mutateAsync('file2'),
                  mutation.mutateAsync('file3'),
                ])
                setResult(results.join(', '))
              } catch (error) {
                setResult(`error: ${(error as Error).message}`)
              }
            }}
          >
            upload all
          </button>
          <div>result: {result()}</div>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, () => <Page />)

    fireEvent.click(rendered.getByRole('button', { name: /upload all/i }))
    await vi.advanceTimersByTimeAsync(11)
    expect(
      rendered.getByText('result: error: upload failed'),
    ).toBeInTheDocument()
  })

  it('should handle partial failure in parallel mutateAsync calls with Promise.allSettled', async () => {
    function Page() {
      const [result, setResult] = createSignal<string>('idle')

      const mutation = useMutation(() => ({
        mutationFn: async (file: string) => {
          await sleep(10)
          if (file === 'file2') {
            throw new Error('upload failed')
          }
          return `uploaded: ${file}`
        },
        retry: false,
      }))

      return (
        <div>
          <button
            onClick={async () => {
              const results = await Promise.allSettled([
                mutation.mutateAsync('file1'),
                mutation.mutateAsync('file2'),
                mutation.mutateAsync('file3'),
              ])
              const summary = results
                .map((r) =>
                  r.status === 'fulfilled'
                    ? r.value
                    : `error: ${r.reason.message}`,
                )
                .join(', ')
              setResult(summary)
            }}
          >
            upload all
          </button>
          <div>result: {result()}</div>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, () => <Page />)

    fireEvent.click(rendered.getByRole('button', { name: /upload all/i }))
    await vi.advanceTimersByTimeAsync(11)
    expect(
      rendered.getByText(
        'result: uploaded: file1, error: upload failed, uploaded: file3',
      ),
    ).toBeInTheDocument()
  })

  it('should pass a non-undefined onMutateResult alongside context to onSuccess', async () => {
    const onSuccess =
      vi.fn<
        (
          data: string,
          variables: string,
          onMutateResult: { startedWith: string },
          context: MutationFunctionContext,
        ) => void
      >()

    function Page() {
      const mutation = useMutation(() => ({
        mutationFn: (text: string) => sleep(10).then(() => text.toUpperCase()),
        onMutate: (text: string) => ({ startedWith: text }),
        onSuccess,
      }))

      return <button onClick={() => mutation.mutate('todo')}>mutate</button>
    }

    const rendered = renderWithClient(queryClient, () => <Page />)

    fireEvent.click(rendered.getByRole('button', { name: /mutate/i }))
    await vi.advanceTimersByTimeAsync(10)
    expect(onSuccess).toHaveBeenCalledTimes(1)
    const [data, variables, onMutateResult, context] = onSuccess.mock.calls[0]!
    expect(data).toBe('TODO')
    expect(variables).toBe('todo')
    expect(onMutateResult).toStrictEqual({ startedWith: 'todo' })
    expect(context.client).toBe(queryClient)
    expect(context.meta).toBeUndefined()
    expect(context.mutationKey).toBeUndefined()
  })

  it('should give mutationFn the same QueryClient instance via context', async () => {
    const key = createKey()
    queryClient.setQueryData(key, 'tag-from-this-client')

    function Page() {
      const mutation = useMutation(() => ({
        mutationFn: (_text: string, context) =>
          sleep(10).then(() => context.client.getQueryData(key)),
      }))

      return (
        <div>
          <div>data: {String(mutation.data)}</div>
          <button onClick={() => mutation.mutate('todo')}>mutate</button>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, () => <Page />)

    fireEvent.click(rendered.getByRole('button', { name: /mutate/i }))
    await vi.advanceTimersByTimeAsync(11)
    expect(rendered.getByText('data: tag-from-this-client')).toBeInTheDocument()
  })

  it('should include mutationKey in the context passed to hook-level callbacks', async () => {
    const onSuccess =
      vi.fn<
        (
          data: string,
          variables: string,
          onMutateResult: unknown,
          context: MutationFunctionContext,
        ) => void
      >()

    function Page() {
      const mutation = useMutation(() => ({
        mutationKey: ['todos', 'add'],
        mutationFn: (text: string) => sleep(10).then(() => text),
        onSuccess,
      }))

      return <button onClick={() => mutation.mutate('todo')}>mutate</button>
    }

    const rendered = renderWithClient(queryClient, () => <Page />)

    fireEvent.click(rendered.getByRole('button', { name: /mutate/i }))
    await vi.advanceTimersByTimeAsync(10)
    expect(onSuccess).toHaveBeenCalledTimes(1)
    expect(onSuccess.mock.calls[0]?.[3].mutationKey).toStrictEqual([
      'todos',
      'add',
    ])
  })

  it('should let onSuccess invalidate queries via context.client without a useQueryClient() closure', async () => {
    const key = createKey()
    queryClient.setQueryData(key, 'data')

    function Page() {
      const mutation = useMutation(() => ({
        mutationFn: () => sleep(10).then(() => 'mutated'),
        onSuccess: (_data, _variables, _onMutateResult, context) => {
          context.client.invalidateQueries({ queryKey: key })
        },
      }))

      return <button onClick={() => mutation.mutate()}>mutate</button>
    }

    const rendered = renderWithClient(queryClient, () => <Page />)

    expect(queryClient.getQueryState(key)?.isInvalidated).toBe(false)

    fireEvent.click(rendered.getByRole('button', { name: /mutate/i }))
    await vi.advanceTimersByTimeAsync(10)
    expect(queryClient.getQueryState(key)?.isInvalidated).toBe(true)
  })
})
