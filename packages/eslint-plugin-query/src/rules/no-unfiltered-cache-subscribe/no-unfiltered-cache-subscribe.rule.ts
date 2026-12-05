import {
  ASTUtils,
  AST_NODE_TYPES,
  ESLintUtils,
  TSESLint,
} from '@typescript-eslint/utils'
import { getDocsUrl } from '../../utils/get-docs-url'
import type { TSESTree } from '@typescript-eslint/utils'
import type { ExtraRuleDocs } from '../../types'

export const name = 'no-unfiltered-cache-subscribe'

type CacheKind = 'QueryCache' | 'MutationCache'
type MessageIds = 'missingEventFilter' | 'batchCallsSubscribe'
type FunctionNode =
  | TSESTree.ArrowFunctionExpression
  | TSESTree.FunctionDeclaration
  | TSESTree.FunctionExpression

const CACHE_GETTERS: Record<string, CacheKind> = {
  getQueryCache: 'QueryCache',
  getMutationCache: 'MutationCache',
}

const DISCRIMINATING_EVENT_PROPERTIES = new Set(['type', 'action', 'observer'])

const createRule = ESLintUtils.RuleCreator<ExtraRuleDocs>(getDocsUrl)

export const rule = createRule({
  name,
  meta: {
    type: 'problem',
    docs: {
      description:
        'Disallow unfiltered QueryCache.subscribe() and MutationCache.subscribe() callbacks',
      recommended: 'warn',
    },
    messages: {
      missingEventFilter:
        '{{cacheName}}.subscribe() fires for all cache events, including observer lifecycle events (observerAdded, observerRemoved, observerOptionsUpdated). Filter on event.type before running side effects.',
      batchCallsSubscribe:
        'Passing notifyManager.batchCalls() directly to {{cacheName}}.subscribe() schedules a notification batch for every cache event, including observer lifecycle events. Filter on event.type inside the subscriber before calling the batched callback.',
    },
    schema: [],
  },
  defaultOptions: [],

  create(context) {
    const sourceCode = context.sourceCode
    const cacheConstructors = new Map<string, CacheKind>()
    const notifyManagerNames = new Set<string>(['notifyManager'])
    const useCallbackNames = new Set<string>(['useCallback'])

    return {
      ImportDeclaration(node) {
        if (node.importKind === 'type') {
          return
        }

        const source = node.source.value

        if (isTanstackQueryPackage(source)) {
          for (const specifier of node.specifiers) {
            if (
              specifier.type !== AST_NODE_TYPES.ImportSpecifier ||
              specifier.imported.type !== AST_NODE_TYPES.Identifier ||
              specifier.importKind === 'type'
            ) {
              continue
            }

            if (specifier.imported.name === 'QueryCache') {
              cacheConstructors.set(specifier.local.name, 'QueryCache')
            } else if (specifier.imported.name === 'MutationCache') {
              cacheConstructors.set(specifier.local.name, 'MutationCache')
            } else if (specifier.imported.name === 'notifyManager') {
              notifyManagerNames.add(specifier.local.name)
            }
          }
          return
        }

        if (source === 'react' || source === 'preact/hooks') {
          for (const specifier of node.specifiers) {
            if (
              specifier.type === AST_NODE_TYPES.ImportSpecifier &&
              specifier.imported.type === AST_NODE_TYPES.Identifier &&
              specifier.imported.name === 'useCallback'
            ) {
              useCallbackNames.add(specifier.local.name)
            }
          }
        }
      },

      CallExpression(node) {
        if (
          node.callee.type !== AST_NODE_TYPES.MemberExpression ||
          ASTUtils.getPropertyName(node.callee) !== 'subscribe'
        ) {
          return
        }

        const callbackArg = node.arguments[0]
        if (
          callbackArg === undefined ||
          callbackArg.type === AST_NODE_TYPES.SpreadElement
        ) {
          return
        }

        const cacheKind = getCacheKind(
          node.callee.object,
          sourceCode,
          cacheConstructors,
        )
        if (cacheKind === null) {
          return
        }

        const messageId = inspectSubscribeCallback(
          callbackArg,
          sourceCode,
          notifyManagerNames,
          useCallbackNames,
        )
        if (messageId !== null) {
          context.report({
            node: callbackArg,
            messageId,
            data: {
              cacheName: cacheKind,
            },
          })
        }
      },
    }
  },
})

/**
 * Checks whether an import specifier targets a TanStack Query package.
 * @param source - The import module specifier string.
 * @returns `true` if the specifier is `@tanstack/query-core` or a `@tanstack/*-query` adapter.
 */
function isTanstackQueryPackage(source: string): boolean {
  return (
    source === '@tanstack/query-core' ||
    (source.startsWith('@tanstack/') && source.endsWith('-query'))
  )
}

/**
 * Checks whether an AST node is a function expression, arrow function, or function declaration.
 * @param node - The AST node to inspect.
 * @returns `true` if the node represents a function definition.
 */
function isFunctionNode(node: TSESTree.Node): node is FunctionNode {
  return (
    node.type === AST_NODE_TYPES.ArrowFunctionExpression ||
    node.type === AST_NODE_TYPES.FunctionExpression ||
    node.type === AST_NODE_TYPES.FunctionDeclaration
  )
}

/**
 * Removes TypeScript assertions, non-null assertions, and optional chain wrappers around a node.
 * @param node - The expression node to unwrap.
 * @returns The underlying unwrapped node.
 */
function unwrapExpression(node: TSESTree.Node): TSESTree.Node {
  let current = node

  while (
    current.type === AST_NODE_TYPES.ChainExpression ||
    current.type === AST_NODE_TYPES.TSAsExpression ||
    current.type === AST_NODE_TYPES.TSSatisfiesExpression ||
    current.type === AST_NODE_TYPES.TSTypeAssertion ||
    current.type === AST_NODE_TYPES.TSNonNullExpression
  ) {
    current = current.expression
  }

  return current
}

/**
 * Checks whether a scope reference is a runtime value read (excluding TypeScript type-only reads).
 * @param ref - The scope reference to inspect.
 * @returns `true` if the reference reads the variable's runtime value.
 */
function isValueReadReference(ref: TSESLint.Scope.Reference): boolean {
  if (!ref.isRead()) {
    return false
  }

  return (ref as { isValueReference?: boolean }).isValueReference !== false
}

/**
 * Resolves an identifier node to its scope variable by walking up enclosing scopes.
 * @param identifier - The identifier node to resolve.
 * @param sourceCode - The ESLint source code object.
 * @returns The resolved variable, or `null` if unresolved.
 */
function resolveVariable(
  identifier: TSESTree.Identifier,
  sourceCode: Readonly<TSESLint.SourceCode>,
): TSESLint.Scope.Variable | null {
  let scope: TSESLint.Scope.Scope | null = sourceCode.getScope(identifier)

  while (scope !== null) {
    const reference = scope.references.find(
      (ref) => ref.identifier === identifier,
    )

    if (reference !== undefined) {
      return reference.resolved
    }

    scope = scope.upper
  }

  return null
}

/**
 * Finds the scope variable bound to a pattern identifier starting from the given scope.
 * @param id - The binding identifier.
 * @param scope - The starting scope to search.
 * @param sourceCode - The ESLint source code object.
 * @returns The bound variable, or `null` if not found.
 */
function findBindingVariable(
  id: TSESTree.Identifier,
  scope: TSESLint.Scope.Scope | null,
  sourceCode: Readonly<TSESLint.SourceCode>,
): TSESLint.Scope.Variable | null {
  let current = scope

  while (current !== null) {
    const variable = current.set.get(id.name)
    if (variable !== undefined) {
      return variable
    }
    current = current.upper
  }

  return resolveVariable(id, sourceCode)
}

/**
 * Returns the single non-reassigned implementation definition for a variable, if one exists.
 * @param variable - The scope variable to inspect.
 * @returns The single `VariableDeclarator` or `FunctionDeclaration` definition, or `null`.
 */
function getSingleImplementationDef(
  variable: TSESLint.Scope.Variable,
): TSESLint.Scope.Definition | null {
  const implDefs = variable.defs.filter(
    (def) =>
      def.type === TSESLint.Scope.DefinitionType.Variable ||
      (def.type === TSESLint.Scope.DefinitionType.FunctionName &&
        (def.node.type === AST_NODE_TYPES.FunctionDeclaration ||
          def.node.type === AST_NODE_TYPES.FunctionExpression)),
  )

  if (implDefs.length !== 1) {
    return null
  }

  const def = implDefs[0]!
  const isReassigned = variable.references.some(
    (ref) => ref.isWrite() && ref.identifier !== def.name,
  )

  return isReassigned ? null : def
}

/**
 * Follows local non-reassigned variable initializers and unwraps type/chain wrappers.
 * @param node - The starting expression node.
 * @param sourceCode - The ESLint source code object.
 * @returns The deepest statically resolvable expression.
 */
function resolveLocalExpression(
  node: TSESTree.Node,
  sourceCode: Readonly<TSESLint.SourceCode>,
): TSESTree.Node {
  let current = node
  const visited = new Set<TSESTree.Node>()

  while (!visited.has(current)) {
    visited.add(current)
    current = unwrapExpression(current)

    if (current.type !== AST_NODE_TYPES.Identifier) {
      return current
    }

    const variable = resolveVariable(current, sourceCode)
    if (variable === null) {
      return current
    }

    const def = getSingleImplementationDef(variable)
    if (
      def?.node.type !== AST_NODE_TYPES.VariableDeclarator ||
      def.node.id.type !== AST_NODE_TYPES.Identifier ||
      def.node.init === null
    ) {
      return current
    }

    current = def.node.init
  }

  return current
}

/**
 * Determines whether a `.subscribe()` receiver comes from a TanStack Query cache.
 * @param receiver - The object expression on which `.subscribe()` is called.
 * @param sourceCode - The ESLint source code object.
 * @param cacheConstructors - Imported `QueryCache` / `MutationCache` constructor names.
 * @returns `'QueryCache'`, `'MutationCache'`, or `null` if the receiver is not a known cache.
 */
function getCacheKind(
  receiver: TSESTree.Expression,
  sourceCode: Readonly<TSESLint.SourceCode>,
  cacheConstructors: ReadonlyMap<string, CacheKind>,
): CacheKind | null {
  const resolved = resolveLocalExpression(receiver, sourceCode)

  if (resolved.type === AST_NODE_TYPES.CallExpression) {
    const callee = unwrapExpression(resolved.callee)
    if (callee.type === AST_NODE_TYPES.MemberExpression) {
      const methodName = ASTUtils.getPropertyName(callee)
      if (
        methodName !== null &&
        Object.prototype.hasOwnProperty.call(CACHE_GETTERS, methodName)
      ) {
        return CACHE_GETTERS[methodName]!
      }
    }
    return null
  }

  if (
    resolved.type === AST_NODE_TYPES.NewExpression &&
    resolved.callee.type === AST_NODE_TYPES.Identifier
  ) {
    const kind = cacheConstructors.get(resolved.callee.name)
    if (kind === undefined) {
      return null
    }

    const variable = resolveVariable(resolved.callee, sourceCode)
    if (variable?.defs[0]?.node.type === AST_NODE_TYPES.ImportSpecifier) {
      return kind
    }
  }

  return null
}

/**
 * Checks whether a call expression invokes `notifyManager.batchCalls(...)` (including destructured
 * `const { batchCalls } = notifyManager`).
 * @param node - The unwrapped expression node to inspect.
 * @param sourceCode - The ESLint source code object.
 * @param notifyManagerNames - Known local names for `notifyManager`.
 * @returns `true` if the node is a `notifyManager.batchCalls(...)` call.
 */
function isNotifyManagerBatchCalls(
  node: TSESTree.Node,
  sourceCode: Readonly<TSESLint.SourceCode>,
  notifyManagerNames: ReadonlySet<string>,
): boolean {
  if (node.type !== AST_NODE_TYPES.CallExpression) {
    return false
  }

  const callee = unwrapExpression(node.callee)

  if (
    callee.type === AST_NODE_TYPES.MemberExpression &&
    ASTUtils.getPropertyName(callee) === 'batchCalls'
  ) {
    const obj = unwrapExpression(callee.object)
    return (
      obj.type === AST_NODE_TYPES.Identifier && notifyManagerNames.has(obj.name)
    )
  }

  if (callee.type === AST_NODE_TYPES.Identifier) {
    const variable = resolveVariable(callee, sourceCode)
    const def = variable !== null ? getSingleImplementationDef(variable) : null
    if (
      def?.node.type === AST_NODE_TYPES.VariableDeclarator &&
      def.node.id.type === AST_NODE_TYPES.ObjectPattern &&
      def.node.init !== null
    ) {
      const init = unwrapExpression(def.node.init)
      if (
        init.type === AST_NODE_TYPES.Identifier &&
        notifyManagerNames.has(init.name)
      ) {
        return def.node.id.properties.some(
          (prop) =>
            prop.type === AST_NODE_TYPES.Property &&
            ASTUtils.getPropertyName(prop) === 'batchCalls' &&
            ((prop.value.type === AST_NODE_TYPES.Identifier &&
              prop.value.name === callee.name) ||
              (prop.value.type === AST_NODE_TYPES.AssignmentPattern &&
                prop.value.left.type === AST_NODE_TYPES.Identifier &&
                prop.value.left.name === callee.name)),
        )
      }
    }
  }

  return false
}

/**
 * Checks whether a call expression is `useCallback(fn, deps)` or `React.useCallback(fn, deps)`.
 * @param node - The call expression to inspect.
 * @param useCallbackNames - Known local names for `useCallback`.
 * @returns `true` if the call wraps a callback in `useCallback`.
 */
function isUseCallbackCall(
  node: TSESTree.CallExpression,
  useCallbackNames: ReadonlySet<string>,
): boolean {
  const callee = unwrapExpression(node.callee)

  if (callee.type === AST_NODE_TYPES.Identifier) {
    return useCallbackNames.has(callee.name)
  }

  if (
    callee.type === AST_NODE_TYPES.MemberExpression &&
    ASTUtils.getPropertyName(callee) === 'useCallback'
  ) {
    const obj = unwrapExpression(callee.object)
    return obj.type === AST_NODE_TYPES.Identifier && obj.name === 'React'
  }

  return false
}

type ResolvedCallbackTarget =
  | { kind: 'batchCalls' }
  | { kind: 'function'; node: FunctionNode }

/**
 * Follows local identifiers and `useCallback` wrappers to find either a `notifyManager.batchCalls`
 * call or a local function node.
 * @param node - The starting expression node.
 * @param sourceCode - The ESLint source code object.
 * @param notifyManagerNames - Known local names for `notifyManager`, or `null` to skip checking `batchCalls`.
 * @param useCallbackNames - Known local names for `useCallback`.
 * @returns The resolved target, or `null` when it cannot be statically inspected.
 */
function resolveCallbackTarget(
  node: TSESTree.Node,
  sourceCode: Readonly<TSESLint.SourceCode>,
  notifyManagerNames: ReadonlySet<string> | null,
  useCallbackNames: ReadonlySet<string>,
): ResolvedCallbackTarget | null {
  let current: TSESTree.Node = node
  const visited = new Set<TSESTree.Node>()

  while (!visited.has(current)) {
    visited.add(current)
    current = unwrapExpression(current)

    if (
      notifyManagerNames !== null &&
      isNotifyManagerBatchCalls(current, sourceCode, notifyManagerNames)
    ) {
      return { kind: 'batchCalls' }
    }

    if (isFunctionNode(current)) {
      return { kind: 'function', node: current }
    }

    if (current.type === AST_NODE_TYPES.Identifier) {
      const variable = resolveVariable(current, sourceCode)
      const def =
        variable !== null ? getSingleImplementationDef(variable) : null
      if (def === null) {
        return null
      }

      if (
        def.node.type === AST_NODE_TYPES.FunctionDeclaration ||
        def.node.type === AST_NODE_TYPES.FunctionExpression
      ) {
        current = def.node
        continue
      }

      if (
        def.node.type === AST_NODE_TYPES.VariableDeclarator &&
        def.node.id.type === AST_NODE_TYPES.Identifier &&
        def.node.init !== null
      ) {
        current = def.node.init
        continue
      }

      return null
    }

    if (
      current.type === AST_NODE_TYPES.CallExpression &&
      isUseCallbackCall(current, useCallbackNames)
    ) {
      const inner = current.arguments[0]
      if (inner !== undefined && inner.type !== AST_NODE_TYPES.SpreadElement) {
        current = inner
        continue
      }
    }

    return null
  }

  return null
}

/**
 * Resolves a callback argument passed to `.subscribe()` and determines if it violates the rule.
 * @param callbackArg - The first argument expression passed to `.subscribe()`.
 * @param sourceCode - The ESLint source code object.
 * @param notifyManagerNames - Known local names for `notifyManager`.
 * @param useCallbackNames - Known local names for `useCallback`.
 * @returns A violation `messageId`, or `null` when the callback is allowed.
 */
function inspectSubscribeCallback(
  callbackArg: TSESTree.Expression,
  sourceCode: Readonly<TSESLint.SourceCode>,
  notifyManagerNames: ReadonlySet<string>,
  useCallbackNames: ReadonlySet<string>,
): MessageIds | null {
  const target = resolveCallbackTarget(
    callbackArg,
    sourceCode,
    notifyManagerNames,
    useCallbackNames,
  )

  if (target === null) {
    return null
  }

  if (target.kind === 'batchCalls') {
    return 'batchCallsSubscribe'
  }

  return isFilteredCallback(target.node, sourceCode, useCallbackNames)
    ? null
    : 'missingEventFilter'
}

/**
 * Returns the first runtime parameter of a function, skipping any TypeScript `this` parameter.
 * @param fn - The function AST node.
 * @returns The first runtime parameter node, or `undefined` if none exists.
 */
function getFirstRuntimeParam(
  fn: FunctionNode,
): TSESTree.Parameter | undefined {
  const first = fn.params[0]
  if (first?.type === AST_NODE_TYPES.Identifier && first.name === 'this') {
    return fn.params[1]
  }
  return first
}

/**
 * Checks whether a function callback filters or delegates its cache event parameter.
 * @param fn - The subscriber function node.
 * @param sourceCode - The ESLint source code object.
 * @param useCallbackNames - Known local names for `useCallback`.
 * @returns `true` if the callback discriminates on the event or delegates it to a handler.
 */
function isFilteredCallback(
  fn: FunctionNode,
  sourceCode: Readonly<TSESLint.SourceCode>,
  useCallbackNames: ReadonlySet<string>,
): boolean {
  const fnScope = sourceCode.scopeManager?.acquire(fn) ?? null
  if (fnScope === null) {
    return true
  }

  const firstParam = getFirstRuntimeParam(fn)
  if (firstParam === undefined) {
    if (fn.type !== AST_NODE_TYPES.ArrowFunctionExpression) {
      const argsVar = fnScope.set.get('arguments')
      if (argsVar?.references.some(isValueReadReference)) {
        return true
      }
    }
    return false
  }

  const param =
    firstParam.type === AST_NODE_TYPES.AssignmentPattern
      ? firstParam.left
      : firstParam

  if (param.type === AST_NODE_TYPES.Identifier) {
    const paramVar = fnScope.set.get(param.name)
    if (paramVar === undefined) {
      return false
    }
    return isEventVariableFiltered(
      paramVar,
      sourceCode,
      useCallbackNames,
      new Set(),
    )
  }

  if (param.type === AST_NODE_TYPES.ObjectPattern) {
    return isFilteredObjectPattern(
      param,
      fnScope,
      sourceCode,
      useCallbackNames,
      new Set(),
    )
  }

  if (param.type === AST_NODE_TYPES.RestElement) {
    if (param.argument.type === AST_NODE_TYPES.Identifier) {
      const restVar = fnScope.set.get(param.argument.name)
      return (
        restVar !== undefined && restVar.references.some(isValueReadReference)
      )
    }
    return true
  }

  return false
}

/**
 * Checks whether any read reference to an event variable discriminates on event properties or
 * delegates the event object to a handler/predicate.
 * @param variable - The scope variable holding the cache event.
 * @param sourceCode - The ESLint source code object.
 * @param useCallbackNames - Known local names for `useCallback`.
 * @param visitedVars - Variables already inspected, used to prevent cycles.
 * @returns `true` if the event variable is inspected for type/variant or delegated as a whole.
 */
function isEventVariableFiltered(
  variable: TSESLint.Scope.Variable,
  sourceCode: Readonly<TSESLint.SourceCode>,
  useCallbackNames: ReadonlySet<string>,
  visitedVars: Set<TSESLint.Scope.Variable>,
): boolean {
  if (visitedVars.has(variable)) {
    return false
  }
  visitedVars.add(variable)

  for (const ref of variable.references) {
    if (!isValueReadReference(ref)) {
      continue
    }

    let current: TSESTree.Node = ref.identifier
    while (
      current.parent.type === AST_NODE_TYPES.TSAsExpression ||
      current.parent.type === AST_NODE_TYPES.TSSatisfiesExpression ||
      current.parent.type === AST_NODE_TYPES.TSTypeAssertion ||
      current.parent.type === AST_NODE_TYPES.TSNonNullExpression
    ) {
      current = current.parent
    }

    const parent = current.parent

    if (
      parent.type === AST_NODE_TYPES.MemberExpression &&
      parent.object === current
    ) {
      const propName = ASTUtils.getPropertyName(parent)
      if (propName === null || DISCRIMINATING_EVENT_PROPERTIES.has(propName)) {
        return true
      }
      continue
    }

    if (
      parent.type === AST_NODE_TYPES.BinaryExpression &&
      parent.operator === 'in' &&
      parent.right === current
    ) {
      return true
    }

    if (
      parent.type === AST_NODE_TYPES.VariableDeclarator &&
      parent.init === current
    ) {
      if (parent.id.type === AST_NODE_TYPES.ObjectPattern) {
        if (
          isFilteredObjectPattern(
            parent.id,
            sourceCode.getScope(parent),
            sourceCode,
            useCallbackNames,
            visitedVars,
          )
        ) {
          return true
        }
        continue
      }

      if (parent.id.type === AST_NODE_TYPES.Identifier) {
        const aliasVar = findBindingVariable(
          parent.id,
          sourceCode.getScope(parent),
          sourceCode,
        )
        if (
          aliasVar !== null &&
          isEventVariableFiltered(
            aliasVar,
            sourceCode,
            useCallbackNames,
            visitedVars,
          )
        ) {
          return true
        }
      }
      continue
    }

    if (
      parent.type === AST_NODE_TYPES.AssignmentExpression &&
      parent.right === current
    ) {
      if (parent.left.type === AST_NODE_TYPES.ObjectPattern) {
        if (
          isFilteredObjectPattern(
            parent.left,
            sourceCode.getScope(parent),
            sourceCode,
            useCallbackNames,
            visitedVars,
          )
        ) {
          return true
        }
        continue
      }
      return true
    }

    if (
      (parent.type === AST_NODE_TYPES.CallExpression ||
        parent.type === AST_NODE_TYPES.NewExpression) &&
      parent.arguments.includes(current as TSESTree.CallExpressionArgument)
    ) {
      if (
        parent.type === AST_NODE_TYPES.CallExpression &&
        isZeroParamLocalFunction(parent.callee, sourceCode, useCallbackNames)
      ) {
        continue
      }
      return true
    }

    if (
      (parent.type === AST_NODE_TYPES.SpreadElement &&
        parent.argument === current) ||
      (parent.type === AST_NODE_TYPES.Property && parent.value === current) ||
      (parent.type === AST_NODE_TYPES.ArrayExpression &&
        parent.elements.includes(current as TSESTree.Expression)) ||
      (parent.type === AST_NODE_TYPES.ReturnStatement &&
        parent.argument === current) ||
      (parent.type === AST_NODE_TYPES.YieldExpression &&
        parent.argument === current) ||
      (parent.type === AST_NODE_TYPES.ArrowFunctionExpression &&
        parent.body === current)
    ) {
      return true
    }
  }

  return false
}

/**
 * Checks whether an object destructuring pattern on a cache event reads a discriminating property
 * (`type`, `action`, `observer`, or a dynamic key) or captures the remaining event via `...rest`.
 * @param pattern - The object destructuring pattern.
 * @param scope - The scope where the pattern's bindings live.
 * @param sourceCode - The ESLint source code object.
 * @param useCallbackNames - Known local names for `useCallback`.
 * @param visitedVars - Variables already inspected, used to prevent cycles.
 * @returns `true` if the pattern reads a discriminating property or delegates a rest object.
 */
function isFilteredObjectPattern(
  pattern: TSESTree.ObjectPattern,
  scope: TSESLint.Scope.Scope | null,
  sourceCode: Readonly<TSESLint.SourceCode>,
  useCallbackNames: ReadonlySet<string>,
  visitedVars: Set<TSESLint.Scope.Variable>,
): boolean {
  let extractedType = false

  for (const prop of pattern.properties) {
    if (prop.type === AST_NODE_TYPES.RestElement) {
      if (!extractedType && prop.argument.type === AST_NODE_TYPES.Identifier) {
        const restVar = findBindingVariable(prop.argument, scope, sourceCode)
        if (
          restVar !== null &&
          isEventVariableFiltered(
            restVar,
            sourceCode,
            useCallbackNames,
            visitedVars,
          )
        ) {
          return true
        }
      }
      continue
    }

    const keyName = ASTUtils.getPropertyName(prop)
    if (keyName === 'type') {
      extractedType = true
    }

    if (keyName === null || DISCRIMINATING_EVENT_PROPERTIES.has(keyName)) {
      const binding =
        prop.value.type === AST_NODE_TYPES.AssignmentPattern
          ? prop.value.left
          : prop.value

      if (binding.type !== AST_NODE_TYPES.Identifier) {
        return true
      }

      const propVar = findBindingVariable(binding, scope, sourceCode)
      if (propVar !== null && propVar.references.some(isValueReadReference)) {
        return true
      }
    }
  }

  return false
}

/**
 * Checks whether a call callee resolves to a local function statically known to declare zero
 * runtime parameters (and not read `arguments`).
 * @param callee - The callee expression of a call passing the cache event.
 * @param sourceCode - The ESLint source code object.
 * @param useCallbackNames - Known local names for `useCallback`.
 * @returns `true` if the callee is a local zero-parameter function.
 */
function isZeroParamLocalFunction(
  callee: TSESTree.Expression,
  sourceCode: Readonly<TSESLint.SourceCode>,
  useCallbackNames: ReadonlySet<string>,
): boolean {
  const target = resolveCallbackTarget(
    callee,
    sourceCode,
    null,
    useCallbackNames,
  )

  if (target?.kind !== 'function') {
    return false
  }

  if (getFirstRuntimeParam(target.node) !== undefined) {
    return false
  }

  if (target.node.type !== AST_NODE_TYPES.ArrowFunctionExpression) {
    const fnScope = sourceCode.scopeManager?.acquire(target.node) ?? null
    const argsVar = fnScope?.set.get('arguments')
    if (argsVar?.references.some(isValueReadReference)) {
      return false
    }
  }

  return true
}
