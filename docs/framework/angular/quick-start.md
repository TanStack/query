---
id: quick-start
title: Quick Start
---

[//]: # 'Example'

If you're looking for a fully functioning example, please have a look at our [basic codesandbox example](./examples/basic)

### Configure the QueryClient

Pass a factory to `provideTanStackQuery`. Angular runs it once per injector and in an injection context, so it can use `inject()`.

```ts
import { provideHttpClient } from '@angular/common/http'
import { bootstrapApplication } from '@angular/platform-browser'
import { provideTanStackQuery, QueryClient } from '@tanstack/angular-query'

bootstrapApplication(AppComponent, {
  providers: [
    provideHttpClient(),
    provideTanStackQuery(() => new QueryClient()),
  ],
})
```

### Component with query and mutation

```angular-ts
import { HttpClient } from '@angular/common/http'
import { Component, Injectable, inject } from '@angular/core'
import {
  invalidateQueries,
  injectMutation,
  injectQuery,
  QueryClient,
} from '@tanstack/angular-query'
import { lastValueFrom } from 'rxjs'

@Component({
  template: `
    <div>
      <button (click)="onAddTodo()">Add Todo</button>

      <ul>
        @for (todo of todosQuery.data(); track todo.title) {
          <li>{{ todo.title }}</li>
        }
      </ul>
    </div>
  `,
})
export class TodosComponent {
  readonly todoService = inject(TodoService)
  readonly queryClient = inject(QueryClient)

  readonly todosQuery = injectQuery(() => ({
    queryKey: ['todos'],
    queryFn: () => this.todoService.getTodos(),
  }))

  readonly addTodoMutation = injectMutation(() => ({
    mutationFn: (todo: Todo) => this.todoService.addTodo(todo),
    onSuccess: () => {
      invalidateQueries(this.queryClient, { queryKey: ['todos'] })
    },
  }))

  onAddTodo() {
    this.addTodoMutation.mutate({
      id: Date.now().toString(),
      title: 'Do Laundry',
    })
  }
}

@Injectable({ providedIn: 'root' })
export class TodoService {
  private readonly http = inject(HttpClient)

  getTodos(): Promise<Todo[]> {
    return lastValueFrom(
      this.http.get<Todo[]>('https://jsonplaceholder.typicode.com/todos'),
    )
  }

  addTodo(todo: Todo): Promise<Todo> {
    return lastValueFrom(
      this.http.post<Todo>('https://jsonplaceholder.typicode.com/todos', todo),
    )
  }
}

interface Todo {
  id: string
  title: string
}
```

[//]: # 'Example'

## Migrating an existing app to v6

The default `QueryClient` stores caches and default options. Import operations from `@tanstack/angular-query` and pass the client first, as in `invalidateQueries(client, { queryKey: ['todos'] })`. Bundlers can remove unused operations.

To keep existing method calls during migration, import `QueryClient` and `provideTanStackQuery` from `@tanstack/angular-query/full`. The provider registers both injection tokens for the same client. Inject the full token where you still call methods.

The full client also works with standalone functions. Use them in query and mutation callbacks, where the client always has the minimal type. Switch the constructor to the default import after you migrate the last method call.
