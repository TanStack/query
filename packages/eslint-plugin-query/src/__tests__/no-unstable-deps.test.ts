import { RuleTester } from '@typescript-eslint/rule-tester'
import { describe } from 'vitest'
import {
  reactHookNames,
  rule,
  useQueryHookNames,
} from '../rules/no-unstable-deps/no-unstable-deps.rule'

const ruleTester = new RuleTester()

interface TestCase {
  reactHookImport: string
  reactHookInvocation: string
  reactHookAlias: string
}
const baseTestCases = {
  valid: ({ reactHookImport, reactHookInvocation, reactHookAlias }: TestCase) =>
    [
      {
        name: `should pass when destructured mutate is passed to ${reactHookAlias} as dependency`,
        code: `
            ${reactHookImport}
            import { useMutation } from "@tanstack/react-query";

            function Component() {
                const { mutate } = useMutation({ mutationFn: (value: string) => value });
                const callback = ${reactHookInvocation}(() => { mutate('hello') }, [mutate]);
                return;
            }
              `,
      },
    ]
      .concat(
        useQueryHookNames.map((queryHook) => ({
          name: `should pass result of ${queryHook} is passed to ${reactHookInvocation} as dependency`,
          code: `
            ${reactHookImport}
            import { ${queryHook} } from "@tanstack/react-query";

            function Component() {
              const { refetch } = ${queryHook}({ queryFn: (value: string) => value });
              const callback = ${reactHookInvocation}(() => { query.refetch() }, [refetch]);
              return;
            }
          `,
        })),
      )
      .concat([
        {
          name: `should pass when useQueries with combine is passed to ${reactHookAlias} as dependency`,
          code: `
            ${reactHookImport}
            import { useQueries } from "@tanstack/react-query";

            function Component() {
              const queries = useQueries({
                queries: [
                  { queryKey: ['test'], queryFn: () => 'test' }
                ],
                combine: (results) => ({ data: results[0]?.data })
              });
              const callback = ${reactHookInvocation}(() => { queries.data }, [queries]);
              return;
            }
          `,
        },
        {
          name: `should pass when useSuspenseQueries with combine is passed to ${reactHookAlias} as dependency`,
          code: `
            ${reactHookImport}
            import { useSuspenseQueries } from "@tanstack/react-query";

            function Component() {
              const queries = useSuspenseQueries({
                queries: [
                  { queryKey: ['test'], queryFn: () => 'test' }
                ],
                combine: (results) => ({ data: results[0]?.data })
              });
              const callback = ${reactHookInvocation}(() => { queries.data }, [queries]);
              return;
            }
          `,
        },
      ])
      .concat([
        {
          name: `should pass when useQueries is array-destructured and element properties are used with ${reactHookAlias}`,
          code: `
            ${reactHookImport}
            import { useQueries } from "@tanstack/react-query";

            function Component() {
              const [{ data }] = useQueries({
                queries: [
                  { queryKey: ['test'], queryFn: () => 'test' }
                ]
              });
              const callback = ${reactHookInvocation}(() => { data }, [data]);
              return;
            }
          `,
        },
      ])
      .concat([
        {
          name: `should pass when useQuery is imported from non-TanStack source and used with ${reactHookAlias}`,
          code: `
            ${reactHookImport}
            import { useQuery } from "./router";

            function Component() {
              const query = useQuery();
              const callback = ${reactHookInvocation}(() => { query.refetch() }, [query]);
              return;
            }
          `,
        },
        {
          name: `should pass when useMutation is imported from non-TanStack source and used with ${reactHookAlias}`,
          code: `
            ${reactHookImport}
            import { useMutation } from "./api";

            function Component() {
              const mutation = useMutation();
              const callback = ${reactHookInvocation}(() => { mutation.mutate() }, [mutation]);
              return;
            }
          `,
        },
        {
          name: `should pass when functions or variables with Object.prototype names are used with ${reactHookAlias}`,
          code: `
            ${reactHookImport}
            import { useQuery } from "@tanstack/react-query";

            function Component() {
              const toString = () => 'str';
              const valueOf = 42;
              const callback = ${reactHookInvocation}(() => { toString() }, [toString, valueOf]);
              return;
            }
          `,
        },
        {
          name: `should pass when custom functions named after Object.prototype methods are invoked`,
          code: `
            ${reactHookImport}
            import { useQuery } from "@tanstack/react-query";

            function toString() {
              return 'test';
            }

            function Component() {
              const res = toString();
              const callback = ${reactHookInvocation}(() => { res }, [res]);
              return;
            }
          `,
        },
        {
          name: `should pass when a local function named after Object.prototype method is called alongside destructured query result with ${reactHookAlias}`,
          code: `
            ${reactHookImport}
            import { useQuery } from "@tanstack/react-query";

            function toString() {
              return 'formatted';
            }

            function Component() {
              const { data } = useQuery({ queryKey: ['test'], queryFn: () => 'test' });
              const formatted = toString();
              const callback = ${reactHookInvocation}(() => { formatted }, [data, formatted]);
              return;
            }
          `,
        },
        {
          name: `should pass when another component uses an unrelated variable with the same name as a query result in ${reactHookAlias}`,
          code: `
            ${reactHookImport}
            import { useQuery } from "@tanstack/react-query";

            function UserProfile() {
              const query = useQuery({ queryKey: ['user'], queryFn: () => 'user' });
              return query.data;
            }

            function SearchBar({ query }: { query: string }) {
              const callback = ${reactHookInvocation}(() => { query }, [query]);
              return callback;
            }
          `,
        },
        {
          name: `should pass when an inner scope shadows a query result variable in ${reactHookAlias}`,
          code: `
            ${reactHookImport}
            import { useQuery } from "@tanstack/react-query";

            function Component() {
              const query = useQuery({ queryKey: ['user'], queryFn: () => 'user' });
              function Inner({ query }: { query: string }) {
                const callback = ${reactHookInvocation}(() => { query }, [query]);
                return callback;
              }
              return Inner({ query: String(query.data) });
            }
          `,
        },
        {
          name: `should pass when another component defines an unrelated local custom hook with the same name in ${reactHookAlias}`,
          code: `
            ${reactHookImport}
            import { useQuery } from "@tanstack/react-query";

            function ComponentA() {
              const useItem = () => useQuery({ queryKey: ['item'], queryFn: () => 'item' });
              const item = useItem();
              return item.data;
            }

            function ComponentB() {
              const useItem = () => 'stable';
              const item = useItem();
              const callback = ${reactHookInvocation}(() => { item }, [item]);
              return callback;
            }
          `,
        },
      ]),
  invalid: ({
    reactHookImport,
    reactHookInvocation,
    reactHookAlias,
  }: TestCase) =>
    [
      {
        name: `result of useMutation is passed to ${reactHookInvocation} as dependency `,
        code: `
            ${reactHookImport}
            import { useMutation } from "@tanstack/react-query";

            function Component() {
              const mutation = useMutation({ mutationFn: (value: string) => value });
              const callback = ${reactHookInvocation}(() => { mutation.mutate('hello') }, [mutation]);
              return;
            }
          `,
        errors: [
          {
            messageId: 'noUnstableDeps',
            data: { reactHook: reactHookAlias, queryHook: 'useMutation' },
          },
        ],
      },
    ]
      .concat(
        useQueryHookNames.map((queryHook) => ({
          name: `result of ${queryHook} is passed to ${reactHookInvocation} as dependency`,
          code: `
            ${reactHookImport}
            import { ${queryHook} } from "@tanstack/react-query";

            function Component() {
              const query = ${queryHook}({ queryFn: (value: string) => value });
              const callback = ${reactHookInvocation}(() => { query.refetch() }, [query]);
              return;
            }
          `,
          errors: [
            {
              messageId: 'noUnstableDeps',
              data: { reactHook: reactHookAlias, queryHook },
            },
          ],
        })),
      )
      .concat([
        {
          name: `result of useQueries without combine is passed to ${reactHookInvocation} as dependency`,
          code: `
            ${reactHookImport}
            import { useQueries } from "@tanstack/react-query";

            function Component() {
              const queries = useQueries({
                queries: [
                  { queryKey: ['test'], queryFn: () => 'test' }
                ]
              });
              const callback = ${reactHookInvocation}(() => { queries[0]?.data }, [queries]);
              return;
            }
          `,
          errors: [
            {
              messageId: 'noUnstableDeps',
              data: { reactHook: reactHookAlias, queryHook: 'useQueries' },
            },
          ],
        },
        {
          name: `result of custom useMutation wrapper is passed to ${reactHookInvocation} as dependency`,
          code: `
            ${reactHookImport}
            import { useMutation } from "@tanstack/react-query";

            const useMyMutation = () => useMutation({ mutationFn: (value: string) => value });

            function Component() {
              const mutation = useMyMutation();
              const callback = ${reactHookInvocation}(() => { mutation.mutate('hello') }, [mutation]);
              return;
            }
          `,
          errors: [
            {
              messageId: 'noUnstableDeps',
              data: { reactHook: reactHookAlias, queryHook: 'useMutation' },
            },
          ],
        },
        {
          name: `result of custom useQuery wrapper is passed to ${reactHookInvocation} as dependency`,
          code: `
            ${reactHookImport}
            import { useQuery } from "@tanstack/react-query";

            function useMyQuery() {
              return useQuery({ queryFn: (value: string) => value });
            }

            function Component() {
              const query = useMyQuery();
              const callback = ${reactHookInvocation}(() => { query.refetch() }, [query]);
              return;
            }
          `,
          errors: [
            {
              messageId: 'noUnstableDeps',
              data: { reactHook: reactHookAlias, queryHook: 'useQuery' },
            },
          ],
        },
        {
          name: `result of later custom useMutation wrapper is passed to ${reactHookInvocation} as dependency`,
          code: `
            ${reactHookImport}
            import { useMutation } from "@tanstack/react-query";

            function Component() {
              const mutation = useMyMutation();
              const callback = ${reactHookInvocation}(() => { mutation.mutate('hello') }, [mutation]);
              return;
            }

            function useMyMutation() {
              return useMutation({ mutationFn: (value: string) => value });
            }
          `,
          errors: [
            {
              messageId: 'noUnstableDeps',
              data: { reactHook: reactHookAlias, queryHook: 'useMutation' },
            },
          ],
        },
        {
          name: `result of later custom useQuery wrapper is passed to ${reactHookInvocation} as dependency`,
          code: `
            ${reactHookImport}
            import { useQuery } from "@tanstack/react-query";

            function Component() {
              const query = useMyQuery();
              const callback = ${reactHookInvocation}(() => { query.refetch() }, [query]);
              return;
            }

            function useMyQuery() {
              return useQuery({ queryFn: (value: string) => value });
            }
          `,
          errors: [
            {
              messageId: 'noUnstableDeps',
              data: { reactHook: reactHookAlias, queryHook: 'useQuery' },
            },
          ],
        },
      ])
      .concat([
        {
          name: `array-destructured useQueries element is passed to ${reactHookInvocation} as dependency`,
          code: `
            ${reactHookImport}
            import { useQueries } from "@tanstack/react-query";

            function Component() {
              const [userQuery, postsQuery] = useQueries({
                queries: [
                  { queryKey: ['user'], queryFn: () => 'user' },
                  { queryKey: ['posts'], queryFn: () => 'posts' }
                ]
              });
              const callback = ${reactHookInvocation}(() => { userQuery.data }, [userQuery]);
              return;
            }
          `,
          errors: [
            {
              messageId: 'noUnstableDeps',
              data: { reactHook: reactHookAlias, queryHook: 'useQueries' },
            },
          ],
        },
        {
          name: `array-destructured useSuspenseQueries element is passed to ${reactHookInvocation} as dependency`,
          code: `
            ${reactHookImport}
            import { useSuspenseQueries } from "@tanstack/react-query";

            function Component() {
              const [query] = useSuspenseQueries({
                queries: [
                  { queryKey: ['test'], queryFn: () => 'test' }
                ]
              });
              const callback = ${reactHookInvocation}(() => { query.data }, [query]);
              return;
            }
          `,
          errors: [
            {
              messageId: 'noUnstableDeps',
              data: {
                reactHook: reactHookAlias,
                queryHook: 'useSuspenseQueries',
              },
            },
          ],
        },
        {
          name: `rest element of array-destructured useQueries is passed to ${reactHookInvocation} as dependency`,
          code: `
            ${reactHookImport}
            import { useQueries } from "@tanstack/react-query";

            function Component() {
              const [firstQuery, ...restQueries] = useQueries({
                queries: [
                  { queryKey: ['a'], queryFn: () => 'a' },
                  { queryKey: ['b'], queryFn: () => 'b' }
                ]
              });
              const callback = ${reactHookInvocation}(() => {}, [restQueries]);
              return;
            }
          `,
          errors: [
            {
              messageId: 'noUnstableDeps',
              data: { reactHook: reactHookAlias, queryHook: 'useQueries' },
            },
          ],
        },
        {
          name: `two components reuse the same variable name for different query hooks in ${reactHookInvocation}`,
          code: `
            ${reactHookImport}
            import { useMutation, useQuery } from "@tanstack/react-query";

            function ComponentA() {
              const result = useQuery({ queryKey: ['a'], queryFn: () => 'a' });
              const callback = ${reactHookInvocation}(() => { result.refetch() }, [result]);
              return callback;
            }

            function ComponentB() {
              const result = useMutation({ mutationFn: (value: string) => value });
              const callback = ${reactHookInvocation}(() => { result.mutate('a') }, [result]);
              return callback;
            }
          `,
          errors: [
            {
              messageId: 'noUnstableDeps',
              data: { reactHook: reactHookAlias, queryHook: 'useQuery' },
            },
            {
              messageId: 'noUnstableDeps',
              data: { reactHook: reactHookAlias, queryHook: 'useMutation' },
            },
          ],
        },
        {
          name: `nested function references outer query result without shadowing in ${reactHookInvocation}`,
          code: `
            ${reactHookImport}
            import { useQuery } from "@tanstack/react-query";

            function Component() {
              const query = useQuery({ queryKey: ['a'], queryFn: () => 'a' });
              function Inner() {
                const callback = ${reactHookInvocation}(() => { query.refetch() }, [query]);
                return callback;
              }
              return Inner;
            }
          `,
          errors: [
            {
              messageId: 'noUnstableDeps',
              data: { reactHook: reactHookAlias, queryHook: 'useQuery' },
            },
          ],
        },
      ]),
}

const testCases = (reactHookName: string) => [
  {
    reactHookImport: 'import * as React from "react";',
    reactHookInvocation: `React.${reactHookName}`,
    reactHookAlias: reactHookName,
  },
  {
    reactHookImport: `import { ${reactHookName} } from "react";`,
    reactHookInvocation: reactHookName,
    reactHookAlias: reactHookName,
  },
  {
    reactHookImport: `import { ${reactHookName} as useAlias } from "react";`,
    reactHookInvocation: 'useAlias',
    reactHookAlias: 'useAlias',
  },
]

describe.each(reactHookNames)('%s', (reactHookName) => {
  describe.each(testCases(reactHookName))('$reactHookImport', (testCase) => {
    ruleTester.run('no-unstable-deps', rule, {
      valid: baseTestCases.valid(testCase),
      invalid: baseTestCases.invalid(testCase),
    })
  })
})
