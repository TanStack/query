---
id: invalidations-from-mutations
title: Invalidations from Mutations
ref: docs/framework/react/guides/invalidations-from-mutations.md
replace: { 'useMutation': 'injectMutation', 'hook': 'function' }
---

[//]: # 'Example'

```ts
postTodoMutation = injectMutation(() => ({
  mutationFn: postTodo,
}))
```

[//]: # 'Example'
[//]: # 'Example2'

```ts
import {
  invalidateQueries,
  injectMutation,
  QueryClient,
} from '@tanstack/angular-query'

export class TodosComponent {
  readonly queryClient = inject(QueryClient)

  // When this mutation succeeds, invalidate any queries with the `todos` or `reminders` query key
  readonly addTodoMutation = injectMutation(() => ({
    mutationFn: addTodo,
    onSuccess: () => {
      invalidateQueries(this.queryClient, { queryKey: ['todos'] })
      invalidateQueries(this.queryClient, { queryKey: ['reminders'] })
    },
  }))
}
```

[//]: # 'Example2'

You can wire up your invalidations to happen using any of the callbacks available in the [`injectMutation` function](./mutations.md)
