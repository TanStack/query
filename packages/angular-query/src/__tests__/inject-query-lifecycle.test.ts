import {
  DestroyRef,
  NgZone,
  PendingTasks,
  runInInjectionContext,
} from '@angular/core'
import { describe, expect, it, vi } from 'vitest'
import { injectPendingTasksLifecycle } from '../utils/inject-pending-tasks-lifecycle'

function setupLifecycle() {
  const destroyCallbacks: Array<() => void> = []
  const taskCleanups: Array<ReturnType<typeof vi.fn>> = []
  const pendingTasks = {
    add: vi.fn<() => () => void>(() => {
      const cleanup = vi.fn<() => void>()
      taskCleanups.push(cleanup)
      return cleanup
    }),
  }
  const destroyRef: {
    destroyed: boolean
    onDestroy: ReturnType<typeof vi.fn>
  } = {
    destroyed: false,
    onDestroy: vi.fn<(callback: () => void) => () => void>(
      (callback: () => void) => {
        destroyCallbacks.push(callback)
        return () => {
          const index = destroyCallbacks.indexOf(callback)
          if (index !== -1) destroyCallbacks.splice(index, 1)
        }
      },
    ),
  }
  const injector = {
    get(token: unknown) {
      if (token === NgZone) return { run: (callback: () => void) => callback() }
      if (token === PendingTasks) return pendingTasks
      if (token === DestroyRef) return destroyRef
      throw new Error(`Unexpected token: ${String(token)}`)
    },
  }

  return {
    lifecycle: runInInjectionContext(injector, () =>
      injectPendingTasksLifecycle(),
    ),
    pendingTasks,
    taskCleanups,
    destroy: () => {
      destroyRef.destroyed = true
      for (const callback of [...destroyCallbacks]) callback()
    },
  }
}

describe('QueryLifecycle', () => {
  it('should track pending state without registering duplicate tasks', () => {
    const { lifecycle, pendingTasks, taskCleanups } = setupLifecycle()

    lifecycle.setPending(true)
    lifecycle.setPending(true)

    expect(pendingTasks.add).toHaveBeenCalledTimes(1)

    lifecycle.setPending(false)
    expect(taskCleanups[0]).toHaveBeenCalledTimes(1)

    lifecycle.setPending(true)
    expect(pendingTasks.add).toHaveBeenCalledTimes(2)
  })

  it('should track destruction, release its task, and not restart', () => {
    const { lifecycle, pendingTasks, taskCleanups, destroy } = setupLifecycle()

    lifecycle.setPending(true)
    destroy()

    expect(lifecycle.destroyed).toBe(true)
    expect(taskCleanups[0]).toHaveBeenCalledTimes(1)

    lifecycle.setPending(true)
    expect(pendingTasks.add).toHaveBeenCalledTimes(1)
  })
})
