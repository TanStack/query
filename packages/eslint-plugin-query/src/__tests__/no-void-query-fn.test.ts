import path from 'node:path'
import { RuleTester } from '@typescript-eslint/rule-tester'
import { afterAll, describe, it } from 'vitest'
import { rule } from '../rules/no-void-query-fn/no-void-query-fn.rule'
import { normalizeIndent } from './test-utils'

RuleTester.afterAll = afterAll
RuleTester.describe = describe
RuleTester.it = it

const ruleTester = new RuleTester({
  languageOptions: {
    parser: await import('@typescript-eslint/parser'),
    parserOptions: {
      project: true,
      tsconfigRootDir: path.resolve(__dirname, './ts-fixture'),
    },
  },
})

ruleTester.run('no-void-query-fn', rule, {
  valid: [
    {
      name: 'queryFn returns a value',
      code: normalizeIndent`
        import { useQuery } from '@tanstack/react-query'

        function Component() {
          const query = useQuery({
            queryKey: ['test'],
            queryFn: () => ({ data: 'test' }),
          })
          return null
        }
      `,
    },
    {
      name: 'queryFn returns a Promise',
      code: normalizeIndent`
        import { useQuery } from '@tanstack/react-query'

        function Component() {
          const query = useQuery({
            queryKey: ['test'],
            queryFn: async () => ({ data: 'test' }),
          })
          return null
        }
      `,
    },
    {
      name: 'queryFn returns Promise.resolve',
      code: normalizeIndent`
        import { useQuery } from '@tanstack/react-query'

        function Component() {
          const query = useQuery({
            queryKey: ['test'],
            queryFn: () => Promise.resolve({ data: 'test' }),
          })
          return null
        }
      `,
    },
    {
      name: 'queryFn with explicit Promise type',
      code: normalizeIndent`
        import { useQuery } from '@tanstack/react-query'

        interface Data {
          value: string
        }

        function Component() {
          const query = useQuery({
            queryKey: ['test'],
            queryFn: async (): Promise<Data> => {
              return { value: 'test' }
            },
          })
          return null
        }
      `,
    },
    {
      name: 'queryFn with generic Promise type',
      code: normalizeIndent`
        import { useQuery } from '@tanstack/react-query'

        interface Response<T> {
          data: T
        }

        function Component() {
          const query = useQuery({
            queryKey: ['test'],
            queryFn: async (): Promise<Response<string>> => {
              return { data: 'test' }
            },
          })
          return null
        }
      `,
    },
    {
      name: 'queryFn with external async function',
      code: normalizeIndent`
        import { useQuery } from '@tanstack/react-query'

        async function fetchData(): Promise<{ data: string }> {
          return { data: 'test' }
        }

        function Component() {
          const query = useQuery({
            queryKey: ['test'],
            queryFn: fetchData,
          })
          return null
        }
      `,
    },
    {
      name: 'queryFn returns null',
      code: normalizeIndent`
        import { useQuery } from '@tanstack/react-query'

        function Component() {
          const query = useQuery({
            queryKey: ['test'],
            queryFn: () => null,
          })
          return null
        }
      `,
    },
    {
      name: 'queryFn returns 0',
      code: normalizeIndent`
        import { useQuery } from '@tanstack/react-query'

        function Component() {
          const query = useQuery({
            queryKey: ['test'],
            queryFn: () => 0,
          })
          return null
        }
      `,
    },
    {
      name: 'queryFn returns false',
      code: normalizeIndent`
        import { useQuery } from '@tanstack/react-query'

        function Component() {
          const query = useQuery({
            queryKey: ['test'],
            queryFn: () => false,
          })
          return null
        }
      `,
    },
    {
      name: 'useInfiniteQuery queryFn returns a value',
      code: normalizeIndent`
        import { useInfiniteQuery } from '@tanstack/react-query'

        function Component() {
          const query = useInfiniteQuery({
            queryKey: ['test'],
            queryFn: ({ pageParam }) => ({ data: 'test', page: pageParam }),
            initialPageParam: 0,
            getNextPageParam: (lastPage) => undefined,
          })
          return null
        }
      `,
    },
    {
      name: 'useSuspenseQuery queryFn returns a value',
      code: normalizeIndent`
        import { useSuspenseQuery } from '@tanstack/react-query'

        function Component() {
          const query = useSuspenseQuery({
            queryKey: ['test'],
            queryFn: () => ({ data: 'test' }),
          })
          return null
        }
      `,
    },
    {
      name: 'queryOptions queryFn returns a value',
      code: normalizeIndent`
        import { queryOptions } from '@tanstack/react-query'

        const options = queryOptions({
          queryKey: ['test'],
          queryFn: () => ({ data: 'test' }),
        })
      `,
    },
    {
      name: 'query queryFn returns a value',
      code: normalizeIndent`
        import { QueryClient } from '@tanstack/react-query'

        const queryClient = new QueryClient()
        queryClient.query({
          queryKey: ['test'],
          queryFn: () => fetch('/api/test').then((r) => r.json()),
        })
      `,
    },
    {
      name: 'infiniteQuery queryFn returns a value',
      code: normalizeIndent`
        import { QueryClient } from '@tanstack/react-query'

        const queryClient = new QueryClient()
        queryClient.infiniteQuery({
          queryKey: ['test'],
          queryFn: ({ pageParam }: { pageParam: number }) =>
            fetch(\`/api/test?page=\${pageParam}\`).then((r) => r.json()),
          initialPageParam: 0,
          getNextPageParam: () => undefined,
        })
      `,
    },
    {
      name: 'queryFn returns a numeric enum member',
      code: normalizeIndent`
        import { useQuery } from '@tanstack/react-query'

        enum ExampleEnum {
          A,
          B,
        }

        function Component() {
          const query = useQuery({
            queryKey: ['test'],
            queryFn: () => ExampleEnum.A,
          })
          return null
        }
      `,
    },
    {
      name: 'queryFn returns a string enum member',
      code: normalizeIndent`
        import { useQuery } from '@tanstack/react-query'

        enum StringEnum {
          Foo = 'foo',
          Bar = 'bar',
        }

        function Component() {
          const query = useQuery({
            queryKey: ['test'],
            queryFn: () => StringEnum.Foo,
          })
          return null
        }
      `,
    },
    {
      name: 'async queryFn returns a numeric enum member',
      code: normalizeIndent`
        import { useQuery } from '@tanstack/react-query'

        enum Status {
          Active,
          Inactive,
        }

        function Component() {
          const query = useQuery({
            queryKey: ['test'],
            queryFn: async () => {
              return Status.Active
            },
          })
          return null
        }
      `,
    },
    {
      name: 'queryFn returns a const enum member',
      code: normalizeIndent`
        import { useQuery } from '@tanstack/react-query'

        const enum Direction {
          Up = 'UP',
          Down = 'DOWN',
        }

        function Component() {
          const query = useQuery({
            queryKey: ['test'],
            queryFn: () => Direction.Up,
          })
          return null
        }
      `,
    },
    {
      name: 'queryFn is skipToken',
      code: normalizeIndent`
        import { skipToken, useQuery } from '@tanstack/react-query'

        function Component() {
          const query = useQuery({
            queryKey: ['test'],
            queryFn: skipToken,
          })
          return null
        }
      `,
    },
    {
      name: 'queryFn with skipToken fallback returns a value',
      code: normalizeIndent`
        import { skipToken, useQuery } from '@tanstack/react-query'

        function Component({ id }: { id?: string }) {
          const query = useQuery({
            queryKey: ['test', id],
            queryFn: id ? () => ({ id }) : skipToken,
          })
          return null
        }
      `,
    },
    {
      name: 'queryFn with undefined fallback returns a value',
      code: normalizeIndent`
        import { useQuery } from '@tanstack/react-query'

        function Component({ enabled }: { enabled: boolean }) {
          const query = useQuery({
            queryKey: ['test'],
            queryFn: enabled ? async () => ({ data: 'test' }) : undefined,
          })
          return null
        }
      `,
    },
    {
      name: 'overloaded queryFn with 0-arg void overload and context-taking data overload with skipToken',
      code: normalizeIndent`
        import { skipToken, useQuery } from '@tanstack/react-query'
        import type { QueryFunctionContext } from '@tanstack/react-query'

        declare function load(): void
        declare function load(context: QueryFunctionContext): Promise<string>

        function Component({ enabled }: { enabled: boolean }) {
          const query = useQuery<string>({
            queryKey: ['test'],
            queryFn: enabled ? load : skipToken,
          })
          return null
        }
      `,
    },
    {
      name: 'generic context-taking data overload precedes unknown void overload',
      code: normalizeIndent`
        import { useQuery } from '@tanstack/react-query'
        import type { QueryFunctionContext } from '@tanstack/react-query'

        declare function load<T extends QueryFunctionContext>(
          context: T,
        ): Promise<string>
        declare function load(context: unknown): void

        function Component() {
          const query = useQuery({
            queryKey: ['test'],
            queryFn: load,
          })
          return null
        }
      `,
    },
    {
      name: 'parameterized QueryFunctionContext generic overload precedes unknown void overload',
      code: normalizeIndent`
        import { useQuery } from '@tanstack/react-query'
        import type { QueryFunctionContext } from '@tanstack/react-query'

        declare function load<TKey extends ReadonlyArray<string>>(
          context: QueryFunctionContext<TKey>,
        ): Promise<string>
        declare function load(context: unknown): void

        function Component() {
          const query = useQuery({
            queryKey: ['test'] as const,
            queryFn: load,
          })
          return null
        }
      `,
    },
    {
      name: 'two-argument rest tuple void overload precedes single-argument context data overload',
      code: normalizeIndent`
        import { useQuery } from '@tanstack/react-query'
        import type { QueryFunctionContext } from '@tanstack/react-query'

        declare function load(...args: [QueryFunctionContext, number]): void
        declare function load(context: QueryFunctionContext): Promise<string>

        function Component() {
          const query = useQuery({
            queryKey: ['test'],
            queryFn: load,
          })
          return null
        }
      `,
    },
    {
      name: 'generic ReadonlyArray queryKey overload matches mutable array and tuple queryKeys',
      code: normalizeIndent`
        import { useQuery } from '@tanstack/react-query'
        import type { QueryFunctionContext } from '@tanstack/react-query'

        declare function load<T>(
          context: QueryFunctionContext<ReadonlyArray<T>>,
        ): Promise<string>
        declare function load(context: unknown): void

        function Component() {
          const mutableKeyQuery = useQuery({
            queryKey: ['test'],
            queryFn: load,
          })
          const tupleKeyQuery = useQuery({
            queryKey: ['test'] as const,
            queryFn: load,
          })
          return null
        }
      `,
    },
    {
      name: 'generic queryFn with void default infers non-void return from contextual useQuery type',
      code: normalizeIndent`
        import { useQuery } from '@tanstack/react-query'

        declare function load<T = void>(): Promise<T>

        function Component() {
          const query = useQuery<string>({
            queryKey: ['test'],
            queryFn: load,
          })
          return null
        }
      `,
    },
    {
      name: 'module-local non-thenable Promise interface with void type argument is not unwrapped',
      code: normalizeIndent`
        import { useQuery } from '@tanstack/react-query'

        interface Promise<T> {
          data: T
        }
        declare function load<T = void>(): Promise<T>

        function Component() {
          const query = useQuery({
            queryKey: ['test'],
            queryFn: load,
          })
          return null
        }
      `,
    },
    {
      name: 'recursive Promise alias on generic queryFn does not stack overflow',
      code: normalizeIndent`
        import { useQuery } from '@tanstack/react-query'

        type Loop<T> = Promise<Loop<T>>
        declare function load<T>(): Loop<T>

        function Component() {
          const query = useQuery({
            queryKey: ['test'],
            queryFn: load,
          })
          return null
        }
      `,
    },
    {
      name: 'two-argument void overload falls back to zero-argument string overload when unmatched',
      code: normalizeIndent`
        import { skipToken, useQuery } from '@tanstack/react-query'
        import type { QueryFunctionContext } from '@tanstack/react-query'

        declare function load(
          context: QueryFunctionContext,
          other: number,
        ): void
        declare function load(): string

        function Component({ enabled }: { enabled: boolean }) {
          const query = useQuery({
            queryKey: ['test'],
            queryFn: enabled ? load : skipToken,
          })
          return null
        }
      `,
    },
  ],
  invalid: [
    {
      name: 'queryFn returns void',
      code: normalizeIndent`
        import { useQuery } from '@tanstack/react-query'

        function Component() {
          const query = useQuery({
            queryKey: ['test'],
            queryFn: () => {
              console.log('test')
            },
          })
          return null
        }
      `,
      errors: [{ messageId: 'noVoidReturn' }],
    },
    {
      name: 'queryFn returns undefined',
      code: normalizeIndent`
        import { useQuery } from '@tanstack/react-query'

        function Component() {
          const query = useQuery({
            queryKey: ['test'],
            queryFn: () => undefined,
          })
          return null
        }
      `,
      errors: [{ messageId: 'noVoidReturn' }],
    },
    {
      name: 'async queryFn returns void',
      code: normalizeIndent`
        import { useQuery } from '@tanstack/react-query'

        function Component() {
          const query = useQuery({
            queryKey: ['test'],
            queryFn: async () => {
              await someOperation()
            },
          })
          return null
        }
      `,
      errors: [{ messageId: 'noVoidReturn' }],
    },
    {
      name: 'queryFn with explicit void Promise',
      code: normalizeIndent`
        import { useQuery } from '@tanstack/react-query'

        function Component() {
          const query = useQuery({
            queryKey: ['test'],
            queryFn: async (): Promise<void> => {
              await someOperation()
            },
          })
          return null
        }
      `,
      errors: [{ messageId: 'noVoidReturn' }],
    },
    {
      name: 'queryFn with Promise.resolve(undefined)',
      code: normalizeIndent`
        import { useQuery } from '@tanstack/react-query'

        function Component() {
          const query = useQuery({
            queryKey: ['test'],
            queryFn: () => Promise.resolve(undefined),
          })
          return null
        }
      `,
      errors: [{ messageId: 'noVoidReturn' }],
    },
    {
      name: 'queryFn with external void async function',
      code: normalizeIndent`
        import { useQuery } from '@tanstack/react-query'

        async function voidOperation(): Promise<void> {
          await someOperation()
        }

        function Component() {
          const query = useQuery({
            queryKey: ['test'],
            queryFn: voidOperation,
          })
          return null
        }
      `,
      errors: [{ messageId: 'noVoidReturn' }],
    },
    {
      name: 'queryFn with conditional return (one branch missing)',
      code: normalizeIndent`
        import { useQuery } from '@tanstack/react-query'

        function Component() {
          const query = useQuery({
            queryKey: ['test'],
            queryFn: () => {
              if (Math.random() > 0.5) {
                return { data: 'test' }
              }
              // Missing return in the else case
            },
          })
          return null
        }
      `,
      errors: [{ messageId: 'noVoidReturn' }],
    },
    {
      name: 'queryFn with ternary operator returning undefined',
      code: normalizeIndent`
        import { useQuery } from '@tanstack/react-query'

        function Component() {
          const query = useQuery({
            queryKey: ['test'],
            queryFn: () => Math.random() > 0.5 ? { data: 'test' } : undefined,
          })
          return null
        }
      `,
      errors: [{ messageId: 'noVoidReturn' }],
    },
    {
      name: 'async queryFn with try/catch missing return in catch',
      code: normalizeIndent`
        import { useQuery } from '@tanstack/react-query'

        function Component() {
          const query = useQuery({
            queryKey: ['test'],
            queryFn: async () => {
              try {
                return { data: 'test' }
              } catch (error) {
                console.error(error)
                // No return here results in an implicit undefined
              }
            },
          })
          return null
        }
      `,
      errors: [{ messageId: 'noVoidReturn' }],
    },
    {
      name: 'useInfiniteQuery queryFn returns void',
      code: normalizeIndent`
        import { useInfiniteQuery } from '@tanstack/react-query'

        function Component() {
          const query = useInfiniteQuery({
            queryKey: ['test'],
            queryFn: async ({ pageParam }) => {
              await fetch('/api/test?page=' + pageParam)
            },
            initialPageParam: 0,
            getNextPageParam: (lastPage) => undefined,
          })
          return null
        }
      `,
      errors: [{ messageId: 'noVoidReturn' }],
    },
    {
      name: 'useSuspenseQuery queryFn returns void',
      code: normalizeIndent`
        import { useSuspenseQuery } from '@tanstack/react-query'

        function Component() {
          const query = useSuspenseQuery({
            queryKey: ['test'],
            queryFn: () => {
              console.log('fetching')
            },
          })
          return null
        }
      `,
      errors: [{ messageId: 'noVoidReturn' }],
    },
    {
      name: 'queryOptions queryFn returns void',
      code: normalizeIndent`
        import { queryOptions } from '@tanstack/react-query'

        const options = queryOptions({
          queryKey: ['test'],
          queryFn: async () => {
            await fetch('/api/test')
          },
        })
      `,
      errors: [{ messageId: 'noVoidReturn' }],
    },
    {
      name: 'query queryFn returns void',
      code: normalizeIndent`
        import { QueryClient } from '@tanstack/react-query'

        const queryClient = new QueryClient()
        queryClient.query({
          queryKey: ['test'],
          queryFn: async () => {
            await fetch('/api/test')
          },
        })
      `,
      errors: [{ messageId: 'noVoidReturn' }],
    },
    {
      name: 'infiniteQuery queryFn returns void',
      code: normalizeIndent`
        import { QueryClient } from '@tanstack/react-query'

        const queryClient = new QueryClient()
        queryClient.infiniteQuery({
          queryKey: ['test'],
          queryFn: async ({ pageParam }: { pageParam: number }) => {
            await fetch(\`/api/test?page=\${pageParam}\`)
          },
          initialPageParam: 0,
          getNextPageParam: () => undefined,
        })
      `,
      errors: [{ messageId: 'noVoidReturn' }],
    },
    {
      name: 'queryFn with skipToken fallback returns void',
      code: normalizeIndent`
        import { skipToken, useQuery } from '@tanstack/react-query'

        function Component({ id }: { id?: string }) {
          const query = useQuery({
            queryKey: ['test', id],
            queryFn: id
              ? async () => {
                  await fetch('/api/test/' + id)
                }
              : skipToken,
          })
          return null
        }
      `,
      errors: [{ messageId: 'noVoidReturn' }],
    },
    {
      name: 'queryFn variable typed as union with SkipToken returns void',
      code: normalizeIndent`
        import { skipToken, useQuery } from '@tanstack/react-query'
        import type { SkipToken } from '@tanstack/react-query'

        function Component({ id }: { id?: string }) {
          const fn: (() => void) | SkipToken = id
            ? () => {
                console.log(id)
              }
            : skipToken
          const query = useQuery({
            queryKey: ['test', id],
            queryFn: fn,
          })
          return null
        }
      `,
      errors: [{ messageId: 'noVoidReturn' }],
    },
    {
      name: 'queryFn with undefined fallback returns void',
      code: normalizeIndent`
        import { useQuery } from '@tanstack/react-query'

        function Component({ enabled }: { enabled: boolean }) {
          const query = useQuery({
            queryKey: ['test'],
            queryFn: enabled
              ? () => {
                  console.log('test')
                }
              : undefined,
          })
          return null
        }
      `,
      errors: [{ messageId: 'noVoidReturn' }],
    },
    {
      name: 'queryFn union of overloaded functions where one branch returns void',
      code: normalizeIndent`
        import { queryOptions } from '@tanstack/react-query'

        declare const byNumber: {
          (id: number): void
          (id: number, extra: number): void
        }
        declare const bySlug: {
          (slug: string): { slug: string }
          (slug: string, extra: string): { slug: string }
        }

        function buildOptions(byId: boolean) {
          const fn: typeof byNumber | typeof bySlug = byId ? byNumber : bySlug

          return queryOptions({
            queryKey: ['test', byId],
            queryFn: fn,
          })
        }
      `,
      errors: [{ messageId: 'noVoidReturn' }],
    },
    {
      name: 'overloaded queryFn whose context-taking overload returns void',
      code: normalizeIndent`
        import { skipToken, useQuery } from '@tanstack/react-query'
        import type { QueryFunctionContext } from '@tanstack/react-query'

        declare function badLoad(a: string, b: number): Promise<string>
        declare function badLoad(context: QueryFunctionContext): void

        function Component({ enabled }: { enabled: boolean }) {
          const query = useQuery({
            queryKey: ['test'],
            queryFn: enabled ? badLoad : skipToken,
          })
          return null
        }
      `,
      errors: [{ messageId: 'noVoidReturn' }],
    },
    {
      name: 'overloaded queryFn with rest parameter returning void before unknown string overload',
      code: normalizeIndent`
        import { useQuery } from '@tanstack/react-query'
        import type { QueryFunctionContext } from '@tanstack/react-query'

        declare function load(...contexts: Array<QueryFunctionContext>): void
        declare function load(context: unknown): string

        function Component() {
          const query = useQuery({
            queryKey: ['test'],
            queryFn: load,
          })
          return null
        }
      `,
      errors: [{ messageId: 'noVoidReturn' }],
    },
    {
      name: 'overloaded queryFn with explicit this parameter returning void before zero-arg string overload',
      code: normalizeIndent`
        import { useQuery } from '@tanstack/react-query'
        import type { QueryFunctionContext } from '@tanstack/react-query'

        declare function load(this: void, context: QueryFunctionContext): void
        declare function load(): string

        function Component() {
          const query = useQuery({
            queryKey: ['test'],
            queryFn: load,
          })
          return null
        }
      `,
      errors: [{ messageId: 'noVoidReturn' }],
    },
    {
      name: 'overloaded queryFn with optional-element rest tuple returning void before unknown string overload',
      code: normalizeIndent`
        import { useQuery } from '@tanstack/react-query'
        import type { QueryFunctionContext } from '@tanstack/react-query'

        declare function load(...args: [QueryFunctionContext, number?]): void
        declare function load(context: unknown): string

        function Component() {
          const query = useQuery({
            queryKey: ['test'],
            queryFn: load,
          })
          return null
        }
      `,
      errors: [{ messageId: 'noVoidReturn' }],
    },
    {
      name: 'overloaded queryFn with trailing void parameter returning void before unknown string overload',
      code: normalizeIndent`
        import { useQuery } from '@tanstack/react-query'
        import type { QueryFunctionContext } from '@tanstack/react-query'

        declare function load(
          context: QueryFunctionContext,
          unused: void,
        ): void
        declare function load(context: unknown): string

        function Component() {
          const query = useQuery({
            queryKey: ['test'],
            queryFn: load,
          })
          return null
        }
      `,
      errors: [{ messageId: 'noVoidReturn' }],
    },
    {
      name: 'overloaded queryFn with optional second parameter returning void before zero-argument string overload',
      code: normalizeIndent`
        import { useQuery } from '@tanstack/react-query'
        import type { QueryFunctionContext } from '@tanstack/react-query'

        declare function load(
          context: QueryFunctionContext,
          other?: number,
        ): void
        declare function load(): string

        function Component() {
          const query = useQuery({
            queryKey: ['test'],
            queryFn: load,
          })
          return null
        }
      `,
      errors: [{ messageId: 'noVoidReturn' }],
    },
  ],
})
