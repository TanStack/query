import { mutationOptions, queryOptions } from '@tanstack/react-query'
import { todosAPI } from './api'

export const todosQueries = {
  all: () => ['todos'] as const,
  list: (queryFn = todosAPI.getTodos) =>
    queryOptions({
      queryKey: [...todosQueries.all(), 'list'] as const,
      queryFn,
    }),
}

export const todosMutations = {
  create: () =>
    mutationOptions({
      mutationFn: (text: string) => todosAPI.createTodo(text),
    }),
}
