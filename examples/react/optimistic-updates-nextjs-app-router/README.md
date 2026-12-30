# TanStack React Query Optimistic Updates Example (Next.js App Router)

This example demonstrates **optimistic updates** with TanStack Query v6 in a Next.js App Router project.

Built with [Next.js (App Router)](https://nextjs.org/docs/app).

## What it shows

A todo list where items appear in the UI immediately after submission — before the server confirms. The server randomly fails ~30% of the time so you can observe automatic rollback behavior.

Two approaches are shown side by side via a tab toggle:

### Approach 1 — Via UI Variables (simpler)

Render the pending item directly from `mutation.variables`. No cache touching required. On error, the pending item simply disappears and an error message is shown.

```ts
const mutation = useMutation({ mutationFn: addTodo, onSettled: invalidate })

// In JSX:
{mutation.isPending && <li style={{ opacity: 0.5 }}>{mutation.variables}</li>}
```

**Best when:** the mutation input maps 1-to-1 to what you'd show while pending.

### Approach 2 — Via Cache Manipulation (`onMutate` + rollback)

`onMutate` cancels in-flight refetches, snapshots the current cache, and writes an optimistic item directly into the cache. `onError` restores the snapshot.

```ts
const { queryKey } = todosQueries.list()
const mutation = useMutation({
  ...todosMutations.create(),
  onMutate: async (text) => {
    await cancelQueries(queryClient, { queryKey })
    const previousTodos = getQueryData(queryClient, queryKey)
    setQueryData(queryClient, queryKey, (old = []) => [...old, optimistic])
    return { previousTodos }
  },
  onError: (_err, _vars, context) => {
    setQueryData(queryClient, queryKey, context?.previousTodos)
  },
  onSettled: () => invalidateQueries(queryClient, { queryKey }),
})
```

**Best when:** you need fine-grained control or the optimistic shape differs from `mutation.variables`.

## Running the example

```sh
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Learn more

- [TanStack Query — Optimistic Updates](https://tanstack.com/query/latest/docs/framework/react/guides/optimistic-updates)
- [Next.js App Router](https://nextjs.org/docs/app)
