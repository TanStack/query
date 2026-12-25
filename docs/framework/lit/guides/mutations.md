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

`mutate` throws synchronously if the controller cannot resolve a `QueryClient`, such as when the element is not under a connected `QueryClientProvider` and no explicit client was passed. `mutateAsync` reports the same setup problem as a rejected promise.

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

## Side Effects

Mutation options support `onMutate`, `onError`, `onSuccess`, and `onSettled`. The pagination example passes an explicit `queryClient` to the controller and uses the same in-scope client for optimistic updates and rollback. Its `mutationKey` and `mutationFn` come from the example's `projectsMutations.updateFavorite()`:

```ts
private readonly favoriteMutation = createMutationController(
  this,
  {
    ...projectsMutations.updateFavorite(),
    onMutate: async (variables) => {
      await queryClient.cancelQueries({ queryKey: projectsQueries.all() })
      const snapshots = queryClient.getQueriesData<ProjectsPageResponse>({
        queryKey: projectsQueries.all(),
      })

      for (const [key, existing] of snapshots) {
        if (!existing) continue

        queryClient.setQueryData<ProjectsPageResponse>(key, {
          ...existing,
          projects: existing.projects.map((project) =>
            project.id === variables.id
              ? { ...project, isFavorite: variables.isFavorite }
              : project,
          ),
        })
      }

      return { snapshots }
    },
    onError: (_error, _variables, onMutateResult) => {
      for (const [key, snapshot] of onMutateResult?.snapshots ?? []) {
        queryClient.setQueryData(key, snapshot)
      }
    },
    onSettled: async () => {
      await queryClient.invalidateQueries({ queryKey: projectsQueries.all() })
    },
  },
  queryClient,
)
```

For the exact runnable flow, see the [Pagination example](../examples/pagination).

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
