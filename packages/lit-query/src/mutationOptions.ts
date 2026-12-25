import type { DefaultError, WithRequired } from '@tanstack/query-core'
import type { CreateMutationOptions } from './createMutationController.js'

/**
 * You can generally pass everything to `mutationOptions` that you can also pass to
 * `createMutationController`. A `mutationKey` is required on this overload so the
 * mutation can be looked up later, e.g. with `useMutationState`.
 * @param options - The mutation options to use, identical to what you'd pass to
 * `createMutationController`, with a required `mutationKey`.
 * @returns The same options object, unchanged.
 * @see {@link createMutationController} to run the mutation these options describe.
 * @example
 * Looking the mutation up elsewhere via its `mutationKey`, e.g. for a global "saving…" indicator:
 * ```ts
 * import { LitElement, html } from 'lit'
 * import { mutationOptions, useMutationState } from '@tanstack/lit-query'
 *
 * const createPostOptions = mutationOptions({
 *   mutationKey: ['posts', 'create'],
 *   mutationFn: createPost,
 * })
 *
 * class SavingIndicator extends LitElement {
 *   private readonly pendingCreates = useMutationState(this, {
 *     filters: { mutationKey: createPostOptions.mutationKey, status: 'pending' },
 *   })
 *
 *   render() {
 *     return this.pendingCreates().length > 0 ? html`<span>Saving…</span>` : null
 *   }
 * }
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
 * You can generally pass everything to `mutationOptions` that you can also pass to
 * `createMutationController`. No `mutationKey` is required on this overload — use
 * this when you don't need to target the mutation via a `mutationKey` filter later
 * (e.g. with `useMutationState`); it can still be observed through other filters,
 * such as `status`.
 * @param options - The mutation options to use, identical to what you'd pass to
 * `createMutationController`, without a `mutationKey`.
 * @returns The same options object, unchanged.
 * @remarks See the other overload's example for looking a mutation up via `useMutationState`.
 * @see {@link createMutationController} to run the mutation these options describe.
 * @example
 * ```ts
 * import { LitElement, html } from 'lit'
 * import { createMutationController, mutationOptions } from '@tanstack/lit-query'
 *
 * export const createPostOptions = mutationOptions({
 *   mutationFn: createPost,
 * })
 *
 * class CreatePost extends LitElement {
 *   private readonly createPost = createMutationController(this, createPostOptions)
 *
 *   render() {
 *     return html`
 *       <button @click=${() => this.createPost.mutate({ title: 'Hello' })}>Create</button>
 *     `
 *   }
 * }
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
