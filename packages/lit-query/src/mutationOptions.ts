import type { DefaultError, WithRequired } from '@tanstack/query-core'
import type { CreateMutationOptions } from './createMutationController.js'

/**
 * Preserves and types mutation options for reuse across Lit Query APIs. A
 * `mutationKey` is required on this overload so the options can also be passed
 * as filters, e.g. to `useIsMutating` or `useMutationState`.
 * @param options - Mutation options to preserve, with a required `mutationKey`.
 * @returns The same options object.
 * @example
 * ```ts
 * import { mutationOptions } from '@tanstack/lit-query'
 *
 * const addTodoOptions = mutationOptions({
 *   mutationKey: ['add-todo'],
 *   mutationFn: (title: string) => addTodo(title),
 * })
 * ```
 */
export function mutationOptions<
  TData = unknown,
  TError = DefaultError,
  TVariables = void,
  TOnMutateResult = unknown,
>(
  options: WithRequired<
    CreateMutationOptions<TData, TError, TVariables, TOnMutateResult>,
    'mutationKey'
  >,
): WithRequired<
  CreateMutationOptions<TData, TError, TVariables, TOnMutateResult>,
  'mutationKey'
>

/**
 * Preserves and types mutation options for reuse across Lit Query APIs. Options
 * without a `mutationKey` can't be passed as filters, e.g. to `useIsMutating` or
 * `useMutationState`.
 * @param options - Mutation options to preserve.
 * @returns The same options object.
 * @example
 * ```ts
 * import { mutationOptions } from '@tanstack/lit-query'
 *
 * const addTodoOptions = mutationOptions({
 *   mutationFn: (title: string) => addTodo(title),
 * })
 * ```
 */
export function mutationOptions<
  TData = unknown,
  TError = DefaultError,
  TVariables = void,
  TOnMutateResult = unknown,
>(
  options: Omit<
    CreateMutationOptions<TData, TError, TVariables, TOnMutateResult>,
    'mutationKey'
  >,
): Omit<
  CreateMutationOptions<TData, TError, TVariables, TOnMutateResult>,
  'mutationKey'
>

export function mutationOptions<
  TData = unknown,
  TError = DefaultError,
  TVariables = void,
  TOnMutateResult = unknown,
>(
  options: CreateMutationOptions<TData, TError, TVariables, TOnMutateResult>,
): CreateMutationOptions<TData, TError, TVariables, TOnMutateResult> {
  return options
}
