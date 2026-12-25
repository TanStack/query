import { createContext } from 'preact'
import { useContext, useState } from 'preact/hooks'
import type { ComponentChildren } from 'preact'

// CONTEXT

/**
 * Resets any query errors within the boundary, so queries know they can try again.
 */
export type QueryErrorResetFunction = () => void

/**
 * Returns whether the boundary has been reset and not yet cleared.
 */
export type QueryErrorIsResetFunction = () => boolean

/**
 * Clears the reset state, so queries know not to try again until the boundary is reset again.
 */
export type QueryErrorClearResetFunction = () => void

/**
 * The value a `QueryErrorResetBoundary` shares through context, used to reset query errors within
 * it and to check whether a reset was requested.
 */
export interface QueryErrorResetBoundaryValue {
  /**
   * Clears the reset state, so queries know not to try again until the boundary is reset again.
   */
  clearReset: QueryErrorClearResetFunction
  /**
   * Returns whether the boundary has been reset and not yet cleared.
   */
  isReset: QueryErrorIsResetFunction
  /**
   * Resets any query errors within the boundary, so queries know they can try again.
   */
  reset: QueryErrorResetFunction
}

/**
 * What a `QueryErrorResetBoundary` shares through context. The query hooks only need the flag, so apps
 * that don't use the boundary don't ship its functions.
 */
export interface QueryErrorResetBoundaryState {
  /**
   * Whether the boundary has been reset and not yet cleared.
   */
  isReset?: boolean
  /**
   * The functions of the boundary, created on first use.
   */
  value?: QueryErrorResetBoundaryValue
}

/**
 * Returns the functions of a boundary. They are created on first use and stay the same after that.
 * @param state - The state of the boundary.
 * @returns The `clearReset`, `isReset`, and `reset` functions of the boundary.
 */
const getValue = (
  state: QueryErrorResetBoundaryState,
): QueryErrorResetBoundaryValue =>
  (state.value ??= {
    /**
     * Clears the reset state, so queries know not to try again until the boundary is reset again.
     */
    clearReset: () => {
      state.isReset = false
    },
    /**
     * Resets any query errors within the boundary, so queries know they can try again.
     */
    reset: () => {
      state.isReset = true
    },
    /**
     * Returns whether the boundary has been reset and not yet cleared.
     * @returns `true` if the boundary has been reset and not yet cleared.
     */
    isReset: () => !!state.isReset,
  })

/**
 * The state of the nearest `QueryErrorResetBoundary`, or the global one.
 */
export const QueryErrorResetBoundaryContext =
  createContext<QueryErrorResetBoundaryState>({})

// HOOK

/**
 * This hook will reset any query errors within the closest `QueryErrorResetBoundary`. If there is no boundary
 * defined it will reset them globally.
 * @returns The boundary's {@link QueryErrorResetBoundaryValue}.
 * @example
 * ```tsx
 * import { useErrorBoundary } from 'preact/hooks'
 * import type { ComponentChildren } from 'preact'
 * import { useQueryErrorResetBoundary } from '@tanstack/preact-query'
 *
 * function App({ children }: { children: ComponentChildren }) {
 *   const { reset } = useQueryErrorResetBoundary()
 *   const [error, resetError] = useErrorBoundary(() => reset())
 *
 *   if (error) {
 *     return (
 *       <div>
 *         There was an error!
 *         <button onClick={() => resetError()}>Try again</button>
 *       </div>
 *     )
 *   }
 *
 *   return children
 * }
 * ```
 */
export const useQueryErrorResetBoundary = () =>
  getValue(useContext(QueryErrorResetBoundaryContext))

// COMPONENT

/**
 * A render-prop function usable as `children` on `QueryErrorResetBoundary`.
 * @param value - The boundary's {@link QueryErrorResetBoundaryValue}.
 * @returns The children to render.
 */
export type QueryErrorResetBoundaryFunction = (
  value: QueryErrorResetBoundaryValue,
) => ComponentChildren

/**
 * The props accepted by `QueryErrorResetBoundary`.
 */
export interface QueryErrorResetBoundaryProps {
  /**
   * Either a plain node, or a function that receives the boundary's {@link QueryErrorResetBoundaryValue} and
   * returns a node.
   */
  children: QueryErrorResetBoundaryFunction | ComponentChildren
}

/**
 * When using `suspense` or `throwOnError` in your queries, you need a way to let queries know that you want to
 * try again when re-rendering after some error occurred. With the `QueryErrorResetBoundary` component you can
 * reset any query errors within the boundaries of the component.
 * @param props - The `children` to render.
 * @returns The `children`, rendered as-is, or called with the boundary's {@link QueryErrorResetBoundaryValue}
 * if `children` is a function.
 * @example
 * ```tsx
 * import { useErrorBoundary } from 'preact/hooks'
 * import type { ComponentChildren } from 'preact'
 * import { QueryErrorResetBoundary } from '@tanstack/preact-query'
 *
 * function App() {
 *   return (
 *     <QueryErrorResetBoundary>
 *       {({ reset }) => (
 *         <ErrorBoundary reset={reset}>
 *           <Page />
 *         </ErrorBoundary>
 *       )}
 *     </QueryErrorResetBoundary>
 *   )
 * }
 *
 * function ErrorBoundary({
 *   children,
 *   reset,
 * }: {
 *   children: ComponentChildren
 *   reset: () => void
 * }) {
 *   const [error, resetError] = useErrorBoundary(() => reset())
 *
 *   if (error) {
 *     return (
 *       <div>
 *         There was an error!
 *         <button onClick={() => resetError()}>Try again</button>
 *       </div>
 *     )
 *   }
 *
 *   return children
 * }
 * ```
 */
export const QueryErrorResetBoundary = ({
  children,
}: QueryErrorResetBoundaryProps) => {
  const [state] = useState<QueryErrorResetBoundaryState>({})
  return (
    <QueryErrorResetBoundaryContext.Provider value={state}>
      {typeof children === 'function' ? children(getValue(state)) : children}
    </QueryErrorResetBoundaryContext.Provider>
  )
}
