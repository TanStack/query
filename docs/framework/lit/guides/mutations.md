---
id: mutations
title: Mutations
---

Unlike queries, mutations are used to create, update, delete, or otherwise perform server side effects. In Lit, use [`createMutationController`](../reference/functions/createMutationController.md).

```ts
import {
  QueryClient,
  QueryClientProvider,
  createMutationController,
  createQueryController,
} from '@tanstack/lit-query'
import { LitElement, html } from 'lit'

const queryClient = new QueryClient()

class AppQueryProvider extends QueryClientProvider {
  constructor() {
    super()
    this.client = queryClient
  }
}

customElements.define('app-query-provider', AppQueryProvider)

class TodosView extends LitElement {
  private readonly todos = createQueryController(this, {
    queryKey: ['todos'],
    queryFn: fetchTodos,
  })

  private readonly addTodo = createMutationController(this, {
    mutationFn: createTodo,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['todos'] })
    },
  })

  render() {
    const query = this.todos()
    const mutation = this.addTodo()
    const todos = query.data ?? []

    return html`
      ${mutation.isError ? html`<p>${mutation.error.message}</p>` : null}
      ${mutation.isSuccess ? html`<p>Todo added</p>` : null}

      <button
        ?disabled=${mutation.isPending}
        @click=${() => this.addTodo.mutate({ title: 'Write mutation docs' })}
      >
        ${mutation.isPending ? 'Adding...' : 'Add Todo'}
      </button>

      <ul>
        ${todos.map((todo) => html`<li>${todo.title}</li>`)}
      </ul>
    `
  }
}

customElements.define('todos-view', TodosView)
```

Render the element under the provider so the controllers can resolve the same `QueryClient` from Lit context:

```html
<app-query-provider>
  <todos-view></todos-view>
</app-query-provider>
```

## Mutation States

A mutation can be in one of these primary states:

- `isIdle` or `status === 'idle'`: no mutation has run or it has been reset
- `isPending` or `status === 'pending'`: the mutation is running
- `isError` or `status === 'error'`: the mutation failed and `error` is available
- `isSuccess` or `status === 'success'`: the mutation finished and `data` is available

## Variables

Pass variables to the mutation function by calling `mutate`:

```ts
this.addTodo.mutate({
  title: this.nextTitle,
})
```

`mutate` throws synchronously if the controller cannot resolve a `QueryClient`, such as when the element is not under a connected `QueryClientProvider` and no explicit client was passed. `mutateAsync` reports the same setup problem as a rejected promise. An element that was connected before and is now removed from the DOM keeps using its last `QueryClient`, so both still run the mutation.

Use `mutateAsync` when you want a promise:

```ts
try {
  const created = await this.addTodo.mutateAsync({ title: this.nextTitle })
  this.nextTitle = created.title
} catch (error) {
  this.errorMessage = String(error)
}
```

## Resetting Mutation State

The accessor includes `reset`:

```ts
html`
  ${
    mutation.isError
      ? html`<button @click=${() => this.addTodo.reset()}>Clear error</button>`
      : null
  }
`
```

The mutation state is kept when the element is moved, or removed and reconnected with the same `QueryClient`. Call `reset` if you don't want to show the previous result again. The state is reset when the element reconnects with a different `QueryClient`.

## Side Effects

Mutation options support `onMutate`, `onError`, `onSuccess`, and `onSettled`. Each callback receives a context whose `client` is the controller's `QueryClient`. The optimistic updates example uses it to write the new todo to the cache before the mutation finishes, and to roll back on failure. Its `mutationFn` comes from the example's `todosMutations.create()`:

```ts
private readonly addTodoMutation = createMutationController<
  Todo,
  Error,
  string,
  { previousTodos: Array<Todo> | undefined }
>(this, () => ({
  ...todosMutations.create(),
  onMutate: async (text, { client }) => {
    await client.cancelQueries({ queryKey: todosQueries.list().queryKey })

    const previousTodos = client.getQueryData(todosQueries.list().queryKey)

    client.setQueryData(todosQueries.list().queryKey, (old = []) => [
      ...old,
      { id: `optimistic-${Date.now()}`, text, createdAt: Date.now() },
    ])

    return { previousTodos }
  },
  onError: (_error, _text, onMutateResult, { client }) => {
    client.setQueryData(
      todosQueries.list().queryKey,
      onMutateResult?.previousTodos,
    )
  },
  onSettled: (_data, _error, _text, _onMutateResult, { client }) =>
    client.invalidateQueries({ queryKey: todosQueries.list().queryKey }),
}))
```

For the exact runnable flow, see the [Optimistic Updates example](../examples/optimistic-updates).

You can also pass `onSuccess`, `onError`, and `onSettled` to `mutate` or `mutateAsync`. These callbacks don't run if the mutation finishes while the element is removed from the DOM. Use the callbacks in the mutation options for work that must always run.

## Rendering

For convenience, the mutation accessor also includes a `render` method, based on the [Task API](https://lit.dev/docs/data/task/#rendering-tasks). It takes an object of renderers for each status, and returns the output of the matching renderer:

```ts
import { createMutationController } from '@tanstack/lit-query'
import { LitElement, html } from 'lit'

class AddTodo extends LitElement {
  private readonly addTodo = createMutationController(this, {
    mutationFn: createTodo,
  })

  render() {
    return html`
      <button @click=${() => this.addTodo.mutate({ title: 'New todo' })}>
        Add Todo
      </button>
      ${this.addTodo.render({
        idle: () => html`<p>No todo added yet</p>`,
        pending: () => html`<p>Adding...</p>`,
        error: ({ error }) => html`<p>Error: ${error.message}</p>`,
        success: ({ data }) => html`<p>Added todo: ${data.title}</p>`,
      })}
    `
  }
}
```

Unlike queries, mutations have an `idle` status, which applies before the mutation runs and after `reset()`. Each renderer receives the mutation result, narrowed to the matching status. If no renderer matches, `render` returns `undefined`, so you can omit `idle` when there is nothing to show.
