---
id: quick-start
title: Quick Start
ref: docs/framework/react/quick-start.md
replace: { 'React': 'Vue', 'react-query': 'vue-query' }
---

[//]: # 'Example'

If you're looking for a fully functioning example, please have a look at our [basic codesandbox example](./examples/basic)

```vue
<script setup>
import {
  invalidateQueries,
  useQueryClient,
  useQuery,
  useMutation,
} from '@tanstack/vue-query'

// Access QueryClient instance
const queryClient = useQueryClient()

// Query
const { isPending, isError, data, error } = useQuery({
  queryKey: ['todos'],
  queryFn: getTodos,
})

// Mutation
const mutation = useMutation({
  mutationFn: postTodo,
  onSuccess: () => {
    // Invalidate and refetch
    invalidateQueries(queryClient, { queryKey: ['todos'] })
  },
})

function onButtonClick() {
  mutation.mutate({
    id: Date.now(),
    title: 'Do Laundry',
  })
}
</script>

<template>
  <span v-if="isPending">Loading...</span>
  <span v-else-if="isError">Error: {{ error.message }}</span>
  <!-- We can assume by this point that `isSuccess === true` -->
  <ul v-else>
    <li v-for="todo in data" :key="todo.id">{{ todo.title }}</li>
  </ul>
  <button @click="onButtonClick">Add Todo</button>
</template>
```

[//]: # 'Example'
[//]: # 'ClientMigration'

## Migrating an existing app to v6

The default `QueryClient` stores caches and default options. Import operations from `@tanstack/vue-query` and pass the client first, as in `invalidateQueries(client, { queryKey: ['todos'] })`. Bundlers can remove unused operations.

To keep existing method calls during migration, import `VueQueryPlugin`, `QueryClient` and `useQueryClient` from `@tanstack/vue-query/full`. The plugin creates a full client by default and uses the same injection key. Import standalone functions from `@tanstack/vue-query` so that they unwrap Vue refs.

The full client also works with standalone functions. Use them in query and mutation callbacks, where the client always has the minimal type. Switch the constructor to the default import after you migrate the last method call.

[//]: # 'ClientMigration'
