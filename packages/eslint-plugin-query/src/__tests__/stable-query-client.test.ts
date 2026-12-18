import { RuleTester } from '@typescript-eslint/rule-tester'
import { rule } from '../rules/stable-query-client/stable-query-client.rule'
import { normalizeIndent } from './test-utils'

const ruleTester = new RuleTester()

ruleTester.run('stable-query-client', rule, {
  valid: [
    {
      name: 'another export imported as QueryClient',
      code: normalizeIndent`
        import { QueryCache as QueryClient } from "@tanstack/react-query";

        function Component() {
          const cache = new QueryClient();
        }
      `,
    },
    {
      name: 'a local parameter shadows the QueryClient import',
      code: normalizeIndent`
        import { QueryClient } from "@tanstack/react-query";

        function Component({ QueryClient }) {
          const client = new QueryClient();
        }
      `,
    },
    ...[
      'const Component = () => { const [client] = React.useState(() => new QueryClient()); return client; }',
      'const useClient = () => React.useState(() => new QueryClient());',
      'const Component = function() { const [client] = React.useState(() => new QueryClient()); return client; }',
      'function Component() { const [client] = React.useState(() => { const client = new QueryClient(); return client; }); return client; }',
      'const Component = () => { const [client] = React.useState(() => { const client = new QueryClient(); return client; }); return client; }',
      'function Component() { function createClient() { const client = new QueryClient(); return client; } return createClient; }',
      'const createClient = () => { const client = new QueryClient(); return client; }',
      'const ServerComponent = async () => { const client = new QueryClient(); return client; }',
      'const client = new QueryClient();',
    ].map((code) => ({
      code: `import { QueryClient } from "@tanstack/react-query";\n${code}`,
    })),
    {
      name: 'QueryClient is stable when wrapped in React.useState',
      code: normalizeIndent`
        import { QueryClient } from "@tanstack/react-query";

        function Component() {
          const [queryClient] = React.useState(() => new QueryClient());
          return;
        }
      `,
    },
    {
      name: 'QueryClient is stable when wrapped in useState',
      code: normalizeIndent`
        import { QueryClient } from "@tanstack/react-query";

        function Component() {
          const [queryClient] = useState(() => new QueryClient());
          return;
        }
      `,
    },
    {
      name: 'QueryClient is stable when wrapped in React.useMemo',
      code: normalizeIndent`
          import { QueryClient } from "@tanstack/react-query";

          function Component() {
            const [queryClient] = React.useMemo(() => new QueryClient(), []);
            return;
          }
        `,
    },
    {
      name: 'QueryClient is stable when wrapped in useAnything',
      code: normalizeIndent`
          import { QueryClient } from "@tanstack/react-query";

          function Component() {
            const [queryClient] = useAnything(() => new QueryClient());
            return;
          }
        `,
    },
    {
      name: 'QueryClient is imported from a non-tanstack package',
      code: normalizeIndent`
        import { QueryClient } from "other-library";

        function Component() {
          const queryClient = new QueryClient();
          return;
        }
      `,
    },
    {
      name: 'QueryClient is not imported from @tanstack/react-query',
      code: normalizeIndent`
        import { QueryClient } from "@tanstack/solid-query";

        function Component() {
          const queryClient = new QueryClient();
          return;
        }
      `,
    },
    {
      name: 'QueryClient is invoked outside of a function',
      code: normalizeIndent`
        import { QueryClient } from "@tanstack/solid-query";

        const queryClient = new QueryClient();

        function Component() {
          return;
        }
      `,
    },
    {
      name: 'QueryClient is invoked in a non-component function',
      code: normalizeIndent`
        import { QueryClient } from "@tanstack/solid-query";

        function someFn() {
          const queryClient = new QueryClient();
          return;
        }
      `,
    },
    {
      name: 'QueryClient is not flagged when imported from a non-react-query package in an async component',
      code: normalizeIndent`
        import { QueryClient } from "@tanstack/solid-query";

        async function AsyncComponent() {
          const queryClient = new QueryClient();
          return;
        }
      `,
    },
    {
      name: 'QueryClient is not flagged in an async react-query server component',
      code: normalizeIndent`
        import { QueryClient } from "@tanstack/react-query";

        async function ServerComponent() {
          const queryClient = new QueryClient();
          return;
        }
      `,
    },
  ],
  invalid: [
    {
      name: 'report a quoted QueryClient import',
      code: normalizeIndent`
        import { "QueryClient" as QueryClient } from "@tanstack/react-query";

        function Component() {
          return new QueryClient();
        }
      `,
      output: null,
      errors: [{ messageId: 'unstable' }],
    },
    {
      name: 'preserve the local alias when fixing a QueryClient import',
      code: normalizeIndent`
        import * as React from "react";
        import { QueryClient as Client } from "@tanstack/react-query";

        function Component() {
          const client = new Client();
        }
      `,
      output: normalizeIndent`
        import * as React from "react";
        import { QueryClient as Client } from "@tanstack/react-query";

        function Component() {
          const [client] = React.useState(() => new Client());
        }
      `,
      errors: [{ messageId: 'unstable' }],
    },
    {
      name: 'fix an aliased client with a default React import',
      code: normalizeIndent`
        import React from "react";
        import { QueryClient as Client } from "@tanstack/react-query";

        function Component() {
          const client = new Client();
        }
      `,
      output: normalizeIndent`
        import React from "react";
        import { QueryClient as Client } from "@tanstack/react-query";

        function Component() {
          const [client] = React.useState(() => new Client());
        }
      `,
      errors: [{ messageId: 'unstable' }],
    },
    {
      name: 'report an aliased client without inserting an unbound React',
      code: normalizeIndent`
        import { QueryClient as Client } from "@tanstack/react-query";

        function Component() {
          const client = new Client();
        }
      `,
      output: null,
      errors: [{ messageId: 'unstable' }],
    },
    {
      name: 'do not use a type-only React import for the fix',
      code: normalizeIndent`
        import type * as React from "react";
        import { QueryClient as Client } from "@tanstack/react-query";

        function Component() {
          const client = new Client();
        }
      `,
      output: null,
      errors: [{ messageId: 'unstable' }],
    },
    {
      name: 'do not use a shadowed React import for the fix',
      code: normalizeIndent`
        import React from "react";
        import { QueryClient as Client } from "@tanstack/react-query";

        function Component({ React }) {
          const client = new Client();
        }
      `,
      output: null,
      errors: [{ messageId: 'unstable' }],
    },
    ...['Component', 'useClient'].flatMap((name) =>
      ['() =>', 'function()'].map((fn) => ({
        code: `import { QueryClient } from "@tanstack/react-query";
const ${name} = ${fn} { const client = new QueryClient(); return client; }`,
        output: `import { QueryClient } from "@tanstack/react-query";
const ${name} = ${fn} { const [client] = React.useState(() => new QueryClient()); return client; }`,
        errors: [{ messageId: 'unstable' as const }],
      })),
    ),
    ...[
      'function Component() { return <QueryClientProvider client={new QueryClient()} />; }',
      'const Component = () => { return <QueryClientProvider client={new QueryClient()} />; }',
      'const Component = () => <QueryClientProvider client={new QueryClient()} />;',
      'const useClient = () => new QueryClient();',
    ].map((code) => ({
      filename: 'test.tsx',
      languageOptions: { parserOptions: { ecmaFeatures: { jsx: true } } },
      code: `import { QueryClient, QueryClientProvider } from "@tanstack/react-query";\n${code}`,
      output: null,
      errors: [{ messageId: 'unstable' as const }],
    })),
    {
      name: 'QueryClient is not stable when it is not wrapped in React.useState in component',
      code: normalizeIndent`
        import { QueryClient } from "@tanstack/react-query";

        function Component() {
          const queryClient = new QueryClient();
          return;
        }
      `,
      output: normalizeIndent`
        import { QueryClient } from "@tanstack/react-query";

        function Component() {
          const [queryClient] = React.useState(() => new QueryClient());
          return;
        }
      `,
      errors: [{ messageId: 'unstable' }],
    },
    {
      name: 'QueryClient is not stable when it is not wrapped in React.useState in custom hook',
      code: normalizeIndent`
        import { QueryClient } from "@tanstack/react-query";

        function useHook() {
          const queryClient = new QueryClient();
          return;
        }
      `,
      output: normalizeIndent`
        import { QueryClient } from "@tanstack/react-query";

        function useHook() {
          const [queryClient] = React.useState(() => new QueryClient());
          return;
        }
      `,
      errors: [{ messageId: 'unstable' }],
    },
    {
      name: 'preserve QueryClient options',
      code: normalizeIndent`
        import { QueryClient } from "@tanstack/react-query";

        function Component() {
          const queryClient = new QueryClient({ defaultOptions: { /* */ } });
          return;
        }
      `,
      output: normalizeIndent`
        import { QueryClient } from "@tanstack/react-query";

        function Component() {
          const [queryClient] = React.useState(() => new QueryClient({ defaultOptions: { /* */ } }));
          return;
        }
      `,
      errors: [{ messageId: 'unstable' }],
    },
    {
      name: 'preserve QueryClient variable declarator name',
      code: normalizeIndent`
        import { QueryClient } from "@tanstack/react-query";

        function Component() {
          const customName = new QueryClient();
          return;
        }
      `,
      output: normalizeIndent`
        import { QueryClient } from "@tanstack/react-query";

        function Component() {
          const [customName] = React.useState(() => new QueryClient());
          return;
        }
      `,
      errors: [{ messageId: 'unstable' }],
    },
    {
      name: 'QueryClient with destructuring pattern reports error without autofix',
      code: normalizeIndent`
        import { QueryClient } from "@tanstack/react-query";

        function Component() {
          const { defaultOptions } = new QueryClient();
          return;
        }
      `,
      output: null,
      errors: [{ messageId: 'unstable' }],
    },
  ],
})
