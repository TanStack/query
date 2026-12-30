---
id: quick-start
title: Quick Start
---

This code snippet very briefly illustrates the 3 core concepts of React Query:

- [Queries](./guides/queries.md)
- [Mutations](./guides/mutations.md)
- [Query Invalidation](./guides/query-invalidation.md)

[//]: # 'Example'

If you're looking for a fully functioning example, please have a look at our [simple StackBlitz example](./examples/simple)

```tsx
import {
  invalidateQueries,
  useQuery,
  useMutation,
  useQueryClient,
  QueryClient,
  QueryClientProvider,
} from '@tanstack/react-query'
import { createRoot } from 'react-dom/client'
import { getTodos, postTodo } from '../my-api'

// Create a client
const queryClient = new QueryClient()

function App() {
  return (
    // Provide the client to your App
    <QueryClientProvider client={queryClient}>
      <Todos />
    </QueryClientProvider>
  )
}

function Todos() {
  // Access the client
  const queryClient = useQueryClient()

  // Queries
  const query = useQuery({ queryKey: ['todos'], queryFn: getTodos })

  // Mutations
  const mutation = useMutation({
    mutationFn: postTodo,
    onSuccess: () => {
      // Invalidate and refetch
      invalidateQueries(queryClient, { queryKey: ['todos'] })
    },
  })

  return (
    <div>
      <ul>
        {query.data?.map((todo) => (
          <li key={todo.id}>{todo.title}</li>
        ))}
      </ul>

      <button
        onClick={() => {
          mutation.mutate({
            id: Date.now(),
            title: 'Do Laundry',
          })
        }}
      >
        Add Todo
      </button>
    </div>
  )
}

createRoot(document.getElementById('root')).render(<App />)
```

[//]: # 'Example'

These three concepts make up most of the core functionality of React Query. The next sections of the documentation will go over each of these core concepts in great detail.

[//]: # 'ClientMigration'

## Migrating an existing app to v6

The default `QueryClient` stores the caches and default options. Import the operations you use and pass the client as the first argument. This lets your bundler remove unused operations.

If your app already calls methods such as `queryClient.invalidateQueries()`, you can keep those calls. Import the constructor, provider and hook from `@tanstack/react-query/full`. This entry point also exports the other hooks and helpers.

```tsx
import {
  QueryClient,
  QueryClientProvider,
  useQueryClient,
} from '@tanstack/react-query/full'
```

Both entry points use the same context. You can move one component at a time to the default imports. A full client works with both APIs. The hook from `/full` needs a full client in the nearest provider.

The client passed to `queryFn`, `mutationFn` and mutation callbacks always has the minimal TypeScript type. Use the named functions in these callbacks even if you import the hook from `/full`.

```tsx
import { invalidateQueries, useMutation } from '@tanstack/react-query'

function useAddTodo() {
  return useMutation({
    mutationFn: postTodo,
    onSuccess: (_data, _variables, _result, { client }) =>
      invalidateQueries(client, { queryKey: ['todos'] }),
  })
}
```

Switch the constructor to the default import last. As long as your app creates a full client, its bundle includes every method, including the code for infinite queries. Hydration also includes that code so a restored infinite query can refetch before a component mounts.

[//]: # 'ClientMigration'
