---
id: query-invalidation
title: Query Invalidation
---

Waiting for queries to become stale is not always enough. After a mutation succeeds, you often know that related cached data is out of date. Use `invalidateQueries` to mark matching queries stale and refetch active observers.

```ts
invalidateQueries(queryClient)

invalidateQueries(queryClient, {
  queryKey: ['todos'],
})
```

When a query is invalidated:

- It is marked stale, overriding any `staleTime`
- If a matching query is active in a controller, it can refetch in the background

## Invalidation from Mutations

```ts
private readonly addTodo = createMutationController(this, {
  mutationFn: addTodo,
  onSuccess: async () => {
    await invalidateQueries(queryClient, { queryKey: ['todos'] })
  },
})
```

Use this pattern when the mutation result tells you related cached data is stale. The [Auto Refetching example](../examples/auto-refetching) shows invalidation after todo mutations.

## Query Matching

Match a group of queries by prefix:

```ts
invalidateQueries(queryClient, { queryKey: ['projects'] })
```

Both of these query keys match:

```ts
const projectsListKey = ['projects']
const projectsPageKey = ['projects', 1, 250, false]
```

Use a more specific key when only one slice should be invalidated:

```ts
invalidateQueries(queryClient, {
  queryKey: ['projects', this.page],
})
```

Use `exact: true` to match only the exact key:

```ts
invalidateQueries(queryClient, {
  queryKey: ['projects'],
  exact: true,
})
```

## Manual Cache Updates

Invalidation is usually simpler than normalized cache updates. When you do need immediate UI updates, combine targeted cache writes with invalidation:

```ts
setQueryData<TodosResponse>(queryClient, ['todos'], (existing) => {
  if (!existing) return existing

  return {
    ...existing,
    items: [...existing.items, createdTodo],
  }
})

await invalidateQueries(queryClient, { queryKey: ['todos'] })
```

For rollback with optimistic updates, see the mutation guide and the [Optimistic Updates example](../examples/optimistic-updates).
