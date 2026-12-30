---
id: optimistic-updates
title: Optimistic Updates
ref: docs/framework/react/guides/optimistic-updates.md
replace: { 'React Query': 'Solid Query', 'hook': 'primitive' }
---

[//]: # 'ExampleUI1'

```tsx
const addTodoMutation = useMutation(() => ({
  mutationFn: (newTodo: string) => axios.post('/api/data', { text: newTodo }),
  // make sure to _return_ the Promise from the query invalidation
  // so that the mutation stays in `pending` state until the refetch is finished
  onSettled: () => invalidateQueries(queryClient, { queryKey: ['todos'] }),
}))
```

[//]: # 'ExampleUI1'
[//]: # 'ExampleUI2'

```tsx
<ul>
  <For each={todoQuery.data}>{(todo) => <li>{todo.text}</li>}</For>
  <Show when={addTodoMutation.isPending}>
    <li style={{ opacity: 0.5 }}>{addTodoMutation.variables}</li>
  </Show>
</ul>
```

[//]: # 'ExampleUI2'
[//]: # 'ExampleUI3'

```tsx
<Show when={addTodoMutation.isError}>
  <li style={{ color: 'red' }}>
    {addTodoMutation.variables}
    <button onClick={() => addTodoMutation.mutate(addTodoMutation.variables)}>
      Retry
    </button>
  </li>
</Show>
```

[//]: # 'ExampleUI3'
[//]: # 'ExampleUI4'

```tsx
// somewhere in your app
const mutation = useMutation(() => ({
  mutationFn: (newTodo: string) => axios.post('/api/data', { text: newTodo }),
  onSettled: () => invalidateQueries(queryClient, { queryKey: ['todos'] }),
  mutationKey: ['addTodo'],
}))

// access variables somewhere else
const variables = useMutationState(() => ({
  filters: { mutationKey: ['addTodo'], status: 'pending' },
  select: (mutation) => mutation.state.variables,
}))
```

[//]: # 'ExampleUI4'
[//]: # 'Example'

```tsx
const queryClient = useQueryClient()

useMutation(() => ({
  mutationFn: updateTodo,
  // When mutate is called:
  onMutate: async (newTodo, context) => {
    // Cancel any outgoing refetches
    // (so they don't overwrite our optimistic update)
    await cancelQueries(context.client, { queryKey: ['todos'] })

    // Snapshot the previous value
    const previousTodos = getQueryData(context.client, ['todos'])

    // Optimistically update to the new value
    setQueryData(context.client, ['todos'], (old) => [...old, newTodo])

    // Return a result with the snapshotted value
    return { previousTodos }
  },
  // If the mutation fails,
  // use the result returned from onMutate to roll back
  onError: (err, newTodo, onMutateResult, context) => {
    setQueryData(context.client, ['todos'], onMutateResult.previousTodos)
  },
  // Always refetch after error or success:
  onSettled: (data, error, variables, onMutateResult, context) =>
    invalidateQueries(context.client, { queryKey: ['todos'] }),
}))
```

[//]: # 'Example'
[//]: # 'Example2'

```tsx
useMutation(() => ({
  mutationFn: updateTodo,
  // When mutate is called:
  onMutate: async (newTodo, context) => {
    // Cancel any outgoing refetches
    // (so they don't overwrite our optimistic update)
    await cancelQueries(context.client, { queryKey: ['todos', newTodo.id] })

    // Snapshot the previous value
    const previousTodo = getQueryData(context.client, ['todos', newTodo.id])

    // Optimistically update to the new value
    setQueryData(context.client, ['todos', newTodo.id], newTodo)

    // Return a result with the previous and new todo
    return { previousTodo, newTodo }
  },
  // If the mutation fails, use the result we returned above
  onError: (err, newTodo, onMutateResult, context) => {
    setQueryData(
      context.client,
      ['todos', onMutateResult.newTodo.id],
      onMutateResult.previousTodo,
    )
  },
  // Always refetch after error or success:
  onSettled: (data, error, variables, onMutateResult, context) =>
    invalidateQueries(context.client, { queryKey: ['todos', variables.id] }),
}))
```

[//]: # 'Example2'
[//]: # 'Example3'

```tsx
useMutation(() => ({
  mutationFn: updateTodo,
  // ...
  onSettled: async (newTodo, error, variables, onMutateResult, context) => {
    if (error) {
      // do something
    }
  },
}))
```

[//]: # 'Example3'
