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

type ResolvedCallbackTarget =
  | { kind: 'batchCalls' }
  | { kind: 'syncExternalStoreListener' }
  | { kind: 'function'; node: FunctionNode }

const CACHE_GETTERS: Record<string, CacheKind> = {
  getQueryCache: 'QueryCache',
  getMutationCache: 'MutationCache',
}

const DISCRIMINATING_EVENT_PROPERTIES = new Set(['type', 'action', 'observer'])

const isTanstackQueryPackage = (source: string): boolean =>
  source === '@tanstack/query-core' ||
  (source.startsWith('@tanstack/') && source.endsWith('-query'))

const isFunctionNode = (node: TSESTree.Node): node is FunctionNode =>
  node.type === AST_NODE_TYPES.ArrowFunctionExpression ||
  node.type === AST_NODE_TYPES.FunctionExpression ||
  node.type === AST_NODE_TYPES.FunctionDeclaration

const isTypeWrapper = (type: AST_NODE_TYPES): boolean =>
  type === AST_NODE_TYPES.TSAsExpression ||
  type === AST_NODE_TYPES.TSSatisfiesExpression ||
  type === AST_NODE_TYPES.TSTypeAssertion ||
  type === AST_NODE_TYPES.TSNonNullExpression

const unwrapExpression = (node: TSESTree.Node): TSESTree.Node => {
  let current = node
  while (
    current.type === AST_NODE_TYPES.ChainExpression ||
    isTypeWrapper(current.type)
  ) {
    current = (current as TSESTree.ChainExpression).expression
  }
  return current
}

const unwrapTypeParents = (
  node: Exclude<TSESTree.Node, TSESTree.Program>,
): Exclude<TSESTree.Node, TSESTree.Program> => {
  let current = node
  while (isTypeWrapper(current.parent.type)) {
    current = current.parent as Exclude<TSESTree.Node, TSESTree.Program>
  }
  return current
}

const isValueReadReference = (ref: TSESLint.Scope.Reference): boolean =>
  ref.isRead() &&
  (ref as { isValueReference?: boolean }).isValueReference !== false

const getFirstRuntimeParam = (
  fn: FunctionNode,
): TSESTree.Parameter | undefined => {
  const first = fn.params[0]
  return first?.type === AST_NODE_TYPES.Identifier && first.name === 'this'
    ? fn.params[1]
    : first
}

const getBlockStatements = (
  stmt: TSESTree.Statement,
): ReadonlyArray<TSESTree.Statement> =>
  stmt.type === AST_NODE_TYPES.BlockStatement ? stmt.body : [stmt]

const getSingleImplementationDef = (
  variable: TSESLint.Scope.Variable,
): TSESLint.Scope.Definition | null => {
  const implDefs = variable.defs.filter(
    (def) =>
      def.type === TSESLint.Scope.DefinitionType.Variable ||
      (def.type === TSESLint.Scope.DefinitionType.FunctionName &&
        (def.node.type === AST_NODE_TYPES.FunctionDeclaration ||
          def.node.type === AST_NODE_TYPES.FunctionExpression)),
  )

  if (implDefs.length !== 1) return null

  const def = implDefs[0]!
  const isReassigned = variable.references.some(
    (ref) => ref.isWrite() && ref.identifier !== def.name,
  )
  return isReassigned ? null : def
}

const isSideEffectFreeExpr = (expr: TSESTree.Node): boolean => {
  const unwrapped = unwrapExpression(expr)
  if (
    unwrapped.type === AST_NODE_TYPES.Literal ||
    unwrapped.type === AST_NODE_TYPES.Identifier
  ) {
    return true
  }
  return (
    unwrapped.type === AST_NODE_TYPES.UnaryExpression &&
    unwrapped.operator === 'void' &&
    isSideEffectFreeExpr(unwrapped.argument)
  )
}

const doesStatementAlwaysExit = (stmt: TSESTree.Statement): boolean => {
  if (
    stmt.type === AST_NODE_TYPES.ReturnStatement ||
    stmt.type === AST_NODE_TYPES.ThrowStatement
  ) {
    return true
  }
  if (stmt.type === AST_NODE_TYPES.BlockStatement) {
    return stmt.body.some(doesStatementAlwaysExit)
  }
  return (
    stmt.type === AST_NODE_TYPES.IfStatement &&
    stmt.alternate !== null &&
    doesStatementAlwaysExit(stmt.consequent) &&
    doesStatementAlwaysExit(stmt.alternate)
  )
}

const isExitOnlyStatement = (stmt: TSESTree.Statement): boolean => {
  switch (stmt.type) {
    case AST_NODE_TYPES.EmptyStatement:
    case AST_NODE_TYPES.BreakStatement:
    case AST_NODE_TYPES.ThrowStatement:
      return true
    case AST_NODE_TYPES.ReturnStatement:
      return stmt.argument === null || isSideEffectFreeExpr(stmt.argument)
    case AST_NODE_TYPES.BlockStatement:
      return stmt.body.every(isExitOnlyStatement)
    default:
      return false
  }
}

const isNeverAssertionStatement = (stmt: TSESTree.Statement): boolean => {
  if (stmt.type === AST_NODE_TYPES.VariableDeclaration) {
    return (
      stmt.declarations.length > 0 &&
      stmt.declarations.every(
        (decl) =>
          decl.id.type === AST_NODE_TYPES.Identifier &&
          decl.id.typeAnnotation?.typeAnnotation.type ===
            AST_NODE_TYPES.TSNeverKeyword &&
          (decl.init === null || isSideEffectFreeExpr(decl.init)),
      )
    )
  }

  if (stmt.type !== AST_NODE_TYPES.ExpressionStatement) return false

  const expr = stmt.expression
  if (
    (expr.type === AST_NODE_TYPES.TSSatisfiesExpression ||
      expr.type === AST_NODE_TYPES.TSAsExpression ||
      expr.type === AST_NODE_TYPES.TSTypeAssertion) &&
    expr.typeAnnotation.type === AST_NODE_TYPES.TSNeverKeyword
  ) {
    return true
  }

  if (
    expr.type === AST_NODE_TYPES.UnaryExpression &&
    expr.operator === 'void' &&
    isSideEffectFreeExpr(expr.argument)
  ) {
    return true
  }

  if (expr.type === AST_NODE_TYPES.CallExpression) {
    const callee = unwrapExpression(expr.callee)
    const calleeName =
      callee.type === AST_NODE_TYPES.Identifier
        ? callee.name
        : callee.type === AST_NODE_TYPES.MemberExpression
          ? ASTUtils.getPropertyName(callee)
          : null
    if (calleeName !== null) {
      const lower = calleeName.toLowerCase()
      return lower.includes('never') || lower.includes('exhaustive')
    }
  }

  return false
}

const someNodeInSubtree = (
  root: TSESTree.Node,
  visitorKeys: TSESLint.SourceCode.VisitorKeys,
  predicate: (node: TSESTree.Node) => boolean,
): boolean => {
  if (predicate(root)) return true
  if (isFunctionNode(root)) return false

  const keys = visitorKeys[root.type]
  if (keys === undefined) return false

  for (const key of keys) {
    const value = (root as unknown as Record<string, unknown>)[key]
    if (Array.isArray(value)) {
      for (const child of value) {
        if (
          child !== null &&
          typeof child === 'object' &&
          'type' in child &&
          someNodeInSubtree(child as TSESTree.Node, visitorKeys, predicate)
        ) {
          return true
        }
      }
    } else if (
      value !== null &&
      typeof value === 'object' &&
      'type' in value &&
      someNodeInSubtree(value as TSESTree.Node, visitorKeys, predicate)
    ) {
      return true
    }
  }

  return false
}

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
    const reactNamespaceNames = new Set<string>(['React'])
    const useCallbackNames = new Set<string>(['useCallback'])
    const useSyncExternalStoreNames = new Set<string>(['useSyncExternalStore'])
    const syncExternalStoreListeners = new Set<TSESLint.Scope.Variable>()
    const subscribeCalls: Array<TSESTree.CallExpression> = []
    const syncExternalStoreCalls: Array<TSESTree.CallExpression> = []

    const resolveVariable = (
      identifier: TSESTree.Identifier,
    ): TSESLint.Scope.Variable | null => {
      let scope: TSESLint.Scope.Scope | null = sourceCode.getScope(identifier)
      while (scope !== null) {
        const reference = scope.references.find(
          (ref) => ref.identifier === identifier,
        )
        if (reference !== undefined) return reference.resolved
        scope = scope.upper
      }
      return null
    }

    const findBindingVariable = (
      id: TSESTree.Identifier,
      scope: TSESLint.Scope.Scope | null,
    ): TSESLint.Scope.Variable | null => {
      let current = scope
      while (current !== null) {
        const variable = current.set.get(id.name)
        if (variable !== undefined) return variable
        current = current.upper
      }
      return resolveVariable(id)
    }

    const resolveLocalExpression = (node: TSESTree.Node): TSESTree.Node => {
      let current = node
      const visited = new Set<TSESTree.Node>()

      while (!visited.has(current)) {
        visited.add(current)
        current = unwrapExpression(current)
        if (current.type !== AST_NODE_TYPES.Identifier) return current

        const variable = resolveVariable(current)
        if (variable === null) return current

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

    const isReactHookCall = (
      node: TSESTree.CallExpression,
      hookNames: ReadonlySet<string>,
      memberName: string,
    ): boolean => {
      const callee = unwrapExpression(node.callee)
      if (callee.type === AST_NODE_TYPES.Identifier) {
        return hookNames.has(callee.name)
      }
      if (
        callee.type === AST_NODE_TYPES.MemberExpression &&
        ASTUtils.getPropertyName(callee) === memberName
      ) {
        const obj = unwrapExpression(callee.object)
        return (
          obj.type === AST_NODE_TYPES.Identifier &&
          reactNamespaceNames.has(obj.name)
        )
      }
      return false
    }

    const getCacheKind = (receiver: TSESTree.Expression): CacheKind | null => {
      const resolved = resolveLocalExpression(receiver)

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
        if (kind === undefined) return null

        const variable = resolveVariable(resolved.callee)
        if (variable?.defs[0]?.node.type === AST_NODE_TYPES.ImportSpecifier) {
          return kind
        }
      }

      return null
    }

    const isNotifyManagerBatchCalls = (node: TSESTree.Node): boolean => {
      if (node.type !== AST_NODE_TYPES.CallExpression) return false

      const callee = unwrapExpression(node.callee)
      if (
        callee.type === AST_NODE_TYPES.MemberExpression &&
        ASTUtils.getPropertyName(callee) === 'batchCalls'
      ) {
        const obj = unwrapExpression(callee.object)
        return (
          obj.type === AST_NODE_TYPES.Identifier &&
          notifyManagerNames.has(obj.name)
        )
      }

      if (callee.type === AST_NODE_TYPES.Identifier) {
        const variable = resolveVariable(callee)
        const def =
          variable !== null ? getSingleImplementationDef(variable) : null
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

    const getCacheSubscribeTearOff = (
      node: TSESTree.Expression,
    ): CacheKind | null => {
      let target = resolveLocalExpression(node)

      if (target.type === AST_NODE_TYPES.ConditionalExpression) {
        return (
          getCacheSubscribeTearOff(target.consequent) ??
          getCacheSubscribeTearOff(target.alternate)
        )
      }

      if (target.type === AST_NODE_TYPES.CallExpression) {
        const callee = unwrapExpression(target.callee)
        if (
          callee.type === AST_NODE_TYPES.MemberExpression &&
          ASTUtils.getPropertyName(callee) === 'bind'
        ) {
          target = resolveLocalExpression(callee.object)
        }
      }

      if (
        target.type === AST_NODE_TYPES.MemberExpression &&
        ASTUtils.getPropertyName(target) === 'subscribe'
      ) {
        return getCacheKind(target.object)
      }

      return null
    }

    const resolveCallbackTarget = (
      node: TSESTree.Node,
      checkSpecialTargets: boolean,
    ): ResolvedCallbackTarget | null => {
      let current: TSESTree.Node = node
      const visited = new Set<TSESTree.Node>()

      while (!visited.has(current)) {
        visited.add(current)
        current = unwrapExpression(current)

        if (checkSpecialTargets && isNotifyManagerBatchCalls(current)) {
          return { kind: 'batchCalls' }
        }

        if (isFunctionNode(current)) {
          return { kind: 'function', node: current }
        }

        if (current.type === AST_NODE_TYPES.Identifier) {
          const variable = resolveVariable(current)
          if (variable === null) return null

          if (checkSpecialTargets && syncExternalStoreListeners.has(variable)) {
            return { kind: 'syncExternalStoreListener' }
          }

          const def = getSingleImplementationDef(variable)
          if (def === null) return null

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
          isReactHookCall(current, useCallbackNames, 'useCallback')
        ) {
          const inner = current.arguments[0]
          if (
            inner !== undefined &&
            inner.type !== AST_NODE_TYPES.SpreadElement
          ) {
            current = inner
            continue
          }
        }

        return null
      }

      return null
    }

    const collectSyncExternalStoreListenerVars = (
      expr: TSESTree.Node,
    ): void => {
      const unwrapped = unwrapExpression(expr)
      if (unwrapped.type === AST_NODE_TYPES.ConditionalExpression) {
        collectSyncExternalStoreListenerVars(unwrapped.consequent)
        collectSyncExternalStoreListenerVars(unwrapped.alternate)
        return
      }

      const target = resolveCallbackTarget(unwrapped, false)
      if (target?.kind !== 'function') return

      const firstParam = getFirstRuntimeParam(target.node)
      if (firstParam === undefined) return

      const param =
        firstParam.type === AST_NODE_TYPES.AssignmentPattern
          ? firstParam.left
          : firstParam
      if (param.type !== AST_NODE_TYPES.Identifier) return

      const fnScope = sourceCode.scopeManager?.acquire(target.node) ?? null
      const paramVar = fnScope?.set.get(param.name)
      if (paramVar === undefined) return

      const isReassigned = paramVar.references.some(
        (ref) => ref.isWrite() && ref.identifier !== param,
      )
      if (!isReassigned) {
        syncExternalStoreListeners.add(paramVar)
      }
    }

    const isZeroParamLocalFunction = (callee: TSESTree.Expression): boolean => {
      const target = resolveCallbackTarget(callee, false)
      if (target?.kind !== 'function') return false
      if (getFirstRuntimeParam(target.node) !== undefined) return false

      if (target.node.type !== AST_NODE_TYPES.ArrowFunctionExpression) {
        const fnScope = sourceCode.scopeManager?.acquire(target.node) ?? null
        if (
          fnScope?.set.get('arguments')?.references.some(isValueReadReference)
        ) {
          return false
        }
      }
      return true
    }

    const isFilteredObjectPattern = (
      pattern: TSESTree.ObjectPattern,
      scope: TSESLint.Scope.Scope | null,
      visitedVars: Set<TSESLint.Scope.Variable>,
    ): boolean => {
      let extractedType = false

      for (const prop of pattern.properties) {
        if (prop.type === AST_NODE_TYPES.RestElement) {
          if (
            !extractedType &&
            prop.argument.type === AST_NODE_TYPES.Identifier
          ) {
            const restVar = findBindingVariable(prop.argument, scope)
            if (
              restVar !== null &&
              isEventVariableFiltered(restVar, visitedVars)
            ) {
              return true
            }
          }
          continue
        }

        const keyName = ASTUtils.getPropertyName(prop)
        if (keyName === 'type') extractedType = true

        if (keyName === null || DISCRIMINATING_EVENT_PROPERTIES.has(keyName)) {
          const binding =
            prop.value.type === AST_NODE_TYPES.AssignmentPattern
              ? prop.value.left
              : prop.value
          if (binding.type !== AST_NODE_TYPES.Identifier) return true

          const propVar = findBindingVariable(binding, scope)
          if (
            propVar !== null &&
            propVar.references.some(isValueReadReference)
          ) {
            return true
          }
        }
      }

      return false
    }

    const isEventVariableFiltered = (
      variable: TSESLint.Scope.Variable,
      visitedVars: Set<TSESLint.Scope.Variable>,
    ): boolean => {
      if (visitedVars.has(variable)) return false
      visitedVars.add(variable)

      for (const ref of variable.references) {
        if (!isValueReadReference(ref)) continue

        const current = unwrapTypeParents(ref.identifier)
        const parent = current.parent

        if (
          parent.type === AST_NODE_TYPES.MemberExpression &&
          parent.object === current
        ) {
          const propName = ASTUtils.getPropertyName(parent)
          if (
            propName === null ||
            DISCRIMINATING_EVENT_PROPERTIES.has(propName)
          ) {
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
                visitedVars,
              )
            ) {
              return true
            }
          } else if (parent.id.type === AST_NODE_TYPES.Identifier) {
            const aliasVar = findBindingVariable(
              parent.id,
              sourceCode.getScope(parent),
            )
            if (
              aliasVar !== null &&
              isEventVariableFiltered(aliasVar, visitedVars)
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
            isZeroParamLocalFunction(parent.callee)
          ) {
            continue
          }
          return true
        }

        if (
          (parent.type === AST_NODE_TYPES.SpreadElement &&
            parent.argument === current) ||
          (parent.type === AST_NODE_TYPES.Property &&
            parent.value === current) ||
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

    const hasUnguardedCatchAllTypeBranch = (
      param: TSESTree.Parameter,
      fnScope: TSESLint.Scope.Scope,
      body: ReadonlyArray<TSESTree.Statement>,
    ): boolean => {
      const eventVars = new Set<TSESLint.Scope.Variable>()
      const typeVars = new Set<TSESLint.Scope.Variable>()
      const queue: Array<TSESLint.Scope.Variable> = []

      const addEventVar = (variable: TSESLint.Scope.Variable | null) => {
        if (variable !== null && !eventVars.has(variable)) {
          eventVars.add(variable)
          queue.push(variable)
        }
      }

      const collectFromObjectPattern = (
        pattern: TSESTree.ObjectPattern,
        scope: TSESLint.Scope.Scope | null,
      ) => {
        let extractedType = false
        for (const prop of pattern.properties) {
          if (prop.type === AST_NODE_TYPES.RestElement) {
            if (
              !extractedType &&
              prop.argument.type === AST_NODE_TYPES.Identifier
            ) {
              addEventVar(findBindingVariable(prop.argument, scope))
            }
            continue
          }
          if (ASTUtils.getPropertyName(prop) === 'type') {
            extractedType = true
            const binding =
              prop.value.type === AST_NODE_TYPES.AssignmentPattern
                ? prop.value.left
                : prop.value
            if (binding.type === AST_NODE_TYPES.Identifier) {
              const typeVar = findBindingVariable(binding, scope)
              if (typeVar !== null) typeVars.add(typeVar)
            }
          }
        }
      }

      if (param.type === AST_NODE_TYPES.Identifier) {
        addEventVar(fnScope.set.get(param.name) ?? null)
      } else if (param.type === AST_NODE_TYPES.ObjectPattern) {
        collectFromObjectPattern(param, fnScope)
      }

      while (queue.length > 0) {
        const variable = queue.pop()!
        for (const ref of variable.references) {
          if (!isValueReadReference(ref)) continue
          const current = unwrapTypeParents(ref.identifier)
          const parent = current.parent

          if (
            parent.type === AST_NODE_TYPES.VariableDeclarator &&
            parent.init === current
          ) {
            const declScope = sourceCode.getScope(parent)
            if (parent.id.type === AST_NODE_TYPES.Identifier) {
              addEventVar(findBindingVariable(parent.id, declScope))
            } else if (parent.id.type === AST_NODE_TYPES.ObjectPattern) {
              collectFromObjectPattern(parent.id, declScope)
            }
          } else if (
            parent.type === AST_NODE_TYPES.MemberExpression &&
            parent.object === current &&
            ASTUtils.getPropertyName(parent) === 'type'
          ) {
            const typeExpr = unwrapTypeParents(parent)
            const decl = typeExpr.parent
            if (
              decl.type === AST_NODE_TYPES.VariableDeclarator &&
              decl.init === typeExpr &&
              decl.id.type === AST_NODE_TYPES.Identifier
            ) {
              const typeVar = findBindingVariable(
                decl.id,
                sourceCode.getScope(decl),
              )
              if (typeVar !== null) typeVars.add(typeVar)
            }
          }
        }
      }

      if (eventVars.size === 0 && typeVars.size === 0) return false

      const isEventIdent = (node: TSESTree.Node): boolean => {
        const unwrapped = unwrapExpression(node)
        if (unwrapped.type !== AST_NODE_TYPES.Identifier) return false
        const variable = resolveVariable(unwrapped)
        return variable !== null && eventVars.has(variable)
      }

      const isEventTypeExpr = (node: TSESTree.Node): boolean => {
        const unwrapped = unwrapExpression(node)
        if (unwrapped.type === AST_NODE_TYPES.Identifier) {
          const variable = resolveVariable(unwrapped)
          return variable !== null && typeVars.has(variable)
        }
        return (
          unwrapped.type === AST_NODE_TYPES.MemberExpression &&
          ASTUtils.getPropertyName(unwrapped) === 'type' &&
          isEventIdent(unwrapped.object)
        )
      }

      const containsEventTypeRef = (root: TSESTree.Node): boolean =>
        someNodeInSubtree(root, sourceCode.visitorKeys, isEventTypeExpr)

      const containsWholeEventDelegation = (root: TSESTree.Node): boolean =>
        eventVars.size > 0 &&
        someNodeInSubtree(root, sourceCode.visitorKeys, (node) => {
          if (
            (node.type === AST_NODE_TYPES.CallExpression ||
              node.type === AST_NODE_TYPES.NewExpression) &&
            node.arguments.some(isEventIdent)
          ) {
            return !(
              node.type === AST_NODE_TYPES.CallExpression &&
              isZeroParamLocalFunction(node.callee)
            )
          }
          return (
            node.type === AST_NODE_TYPES.ReturnStatement &&
            node.argument !== null &&
            isEventIdent(node.argument)
          )
        })

      const containsEventGuardExpr = (
        expr: TSESTree.Node,
        derivedTypeVars: ReadonlySet<TSESLint.Scope.Variable>,
      ): boolean =>
        containsWholeEventDelegation(expr) ||
        someNodeInSubtree(expr, sourceCode.visitorKeys, (node) => {
          if (isEventTypeExpr(node)) return true
          if (
            node.type === AST_NODE_TYPES.Identifier &&
            derivedTypeVars.size > 0
          ) {
            const variable = resolveVariable(node)
            if (variable !== null && derivedTypeVars.has(variable)) return true
          }
          return (
            node.type === AST_NODE_TYPES.BinaryExpression &&
            node.operator === 'in' &&
            isEventIdent(node.right)
          )
        })

      const hasNegatedOrObserverExclusionTypeCheck = (
        test: TSESTree.Expression,
      ): boolean =>
        someNodeInSubtree(test, sourceCode.visitorKeys, (node) => {
          if (
            node.type === AST_NODE_TYPES.BinaryExpression &&
            (node.operator === '!==' || node.operator === '!=') &&
            (containsEventTypeRef(node.left) ||
              containsEventTypeRef(node.right))
          ) {
            return true
          }
          if (
            node.type === AST_NODE_TYPES.UnaryExpression &&
            node.operator === '!' &&
            containsEventTypeRef(node.argument)
          ) {
            return true
          }
          if (node.type === AST_NODE_TYPES.CallExpression) {
            const callee = unwrapExpression(node.callee)
            if (
              callee.type === AST_NODE_TYPES.MemberExpression &&
              ASTUtils.getPropertyName(callee) === 'startsWith' &&
              isEventTypeExpr(callee.object)
            ) {
              const prefixArg = node.arguments[0]
              if (
                prefixArg !== undefined &&
                ASTUtils.getStringIfConstant(prefixArg) === 'observer'
              ) {
                return true
              }
            }
          }
          return false
        })

      const isBranchFilteringOrDelegating = (
        statements: ReadonlyArray<TSESTree.Statement>,
        derivedTypeVars: ReadonlySet<TSESLint.Scope.Variable>,
      ): boolean => {
        if (statements.some(containsWholeEventDelegation)) return true

        const nonEmpty = statements.filter(
          (stmt) => stmt.type !== AST_NODE_TYPES.EmptyStatement,
        )
        if (nonEmpty.length === 1) {
          const only = nonEmpty[0]!
          if (
            (only.type === AST_NODE_TYPES.IfStatement &&
              containsEventTypeRef(only.test)) ||
            (only.type === AST_NODE_TYPES.SwitchStatement &&
              isEventTypeExpr(only.discriminant))
          ) {
            return !inspectStatements([only], new Set(derivedTypeVars))
          }
        }
        return false
      }

      const inspectStatements = (
        statements: ReadonlyArray<TSESTree.Statement>,
        derivedTypeVars: Set<TSESLint.Scope.Variable>,
      ): boolean => {
        for (const stmt of statements) {
          if (stmt.type === AST_NODE_TYPES.VariableDeclaration) {
            for (const decl of stmt.declarations) {
              if (
                decl.id.type === AST_NODE_TYPES.Identifier &&
                decl.init !== null &&
                containsEventGuardExpr(decl.init, derivedTypeVars)
              ) {
                const derivedVar = findBindingVariable(
                  decl.id,
                  sourceCode.getScope(decl),
                )
                if (derivedVar !== null) derivedTypeVars.add(derivedVar)
              }
            }
            continue
          }

          if (stmt.type === AST_NODE_TYPES.IfStatement) {
            // An earlier sibling early-return guard on event.type filters all later statements.
            if (
              stmt.alternate === null &&
              doesStatementAlwaysExit(stmt.consequent) &&
              containsEventGuardExpr(stmt.test, derivedTypeVars) &&
              (!containsEventTypeRef(stmt.test) ||
                hasNegatedOrObserverExclusionTypeCheck(stmt.test) ||
                isExitOnlyStatement(stmt.consequent))
            ) {
              return false
            }

            const conditions: Array<TSESTree.Expression> = []
            const branchBodies: Array<TSESTree.Statement> = []
            let currentIf: TSESTree.IfStatement | null = stmt
            let terminalAlternate: TSESTree.Statement | null = null

            while (currentIf !== null) {
              conditions.push(currentIf.test)
              branchBodies.push(currentIf.consequent)
              if (currentIf.alternate?.type === AST_NODE_TYPES.IfStatement) {
                currentIf = currentIf.alternate
              } else {
                terminalAlternate = currentIf.alternate
                currentIf = null
              }
            }

            if (conditions.some(containsEventTypeRef)) {
              if (
                terminalAlternate !== null &&
                !conditions.some(hasNegatedOrObserverExclusionTypeCheck) &&
                !isExitOnlyStatement(terminalAlternate) &&
                !isBranchFilteringOrDelegating(
                  getBlockStatements(terminalAlternate),
                  derivedTypeVars,
                )
              ) {
                return true
              }
              continue
            }

            if (
              !conditions.some((cond) =>
                containsEventGuardExpr(cond, derivedTypeVars),
              )
            ) {
              for (const branchBody of branchBodies) {
                if (
                  inspectStatements(
                    getBlockStatements(branchBody),
                    new Set(derivedTypeVars),
                  )
                ) {
                  return true
                }
              }
              if (
                terminalAlternate !== null &&
                inspectStatements(
                  getBlockStatements(terminalAlternate),
                  new Set(derivedTypeVars),
                )
              ) {
                return true
              }
            }
            continue
          }

          if (
            stmt.type === AST_NODE_TYPES.SwitchStatement &&
            isEventTypeExpr(stmt.discriminant)
          ) {
            const defaultIndex = stmt.cases.findIndex((c) => c.test === null)
            if (defaultIndex === -1) continue

            let defaultStmts: ReadonlyArray<TSESTree.Statement> =
              stmt.cases[defaultIndex]!.consequent
            if (defaultStmts.length === 0) {
              const fallthrough = stmt.cases
                .slice(defaultIndex + 1)
                .find((c) => c.consequent.length > 0)
              if (fallthrough === undefined) continue
              defaultStmts = fallthrough.consequent
            }
            if (
              defaultStmts.length === 1 &&
              defaultStmts[0]?.type === AST_NODE_TYPES.BlockStatement
            ) {
              defaultStmts = defaultStmts[0].body
            }

            if (
              !defaultStmts.every(
                (s) => isExitOnlyStatement(s) || isNeverAssertionStatement(s),
              ) &&
              !isBranchFilteringOrDelegating(defaultStmts, derivedTypeVars)
            ) {
              return true
            }
            continue
          }

          if (
            stmt.type === AST_NODE_TYPES.BlockStatement &&
            inspectStatements(stmt.body, new Set(derivedTypeVars))
          ) {
            return true
          }

          if (
            stmt.type === AST_NODE_TYPES.TryStatement &&
            inspectStatements(stmt.block.body, new Set(derivedTypeVars))
          ) {
            return true
          }
        }

        return false
      }

      return inspectStatements(body, new Set())
    }

    const isFilteredCallback = (fn: FunctionNode): boolean => {
      const fnScope = sourceCode.scopeManager?.acquire(fn) ?? null
      if (fnScope === null) return true

      const firstParam = getFirstRuntimeParam(fn)
      if (firstParam === undefined) {
        if (fn.type !== AST_NODE_TYPES.ArrowFunctionExpression) {
          if (
            fnScope.set.get('arguments')?.references.some(isValueReadReference)
          ) {
            return true
          }
        }
        return false
      }

      const param =
        firstParam.type === AST_NODE_TYPES.AssignmentPattern
          ? firstParam.left
          : firstParam

      let hasEventFilter = false
      if (param.type === AST_NODE_TYPES.Identifier) {
        const paramVar = fnScope.set.get(param.name)
        if (paramVar === undefined) return false
        hasEventFilter = isEventVariableFiltered(paramVar, new Set())
      } else if (param.type === AST_NODE_TYPES.ObjectPattern) {
        hasEventFilter = isFilteredObjectPattern(param, fnScope, new Set())
      } else if (param.type === AST_NODE_TYPES.RestElement) {
        if (param.argument.type === AST_NODE_TYPES.Identifier) {
          const restVar = fnScope.set.get(param.argument.name)
          return (
            restVar !== undefined &&
            restVar.references.some(isValueReadReference)
          )
        }
        return true
      }

      if (!hasEventFilter) return false

      if (
        fn.body.type === AST_NODE_TYPES.BlockStatement &&
        hasUnguardedCatchAllTypeBranch(param, fnScope, fn.body.body)
      ) {
        return false
      }

      return true
    }

    const inspectSubscribeCallback = (
      callbackArg: TSESTree.Expression,
    ): MessageIds | null => {
      const target = resolveCallbackTarget(callbackArg, true)
      if (target === null) return null
      if (target.kind === 'batchCalls') return 'batchCallsSubscribe'
      if (target.kind === 'syncExternalStoreListener') {
        return 'missingEventFilter'
      }
      return isFilteredCallback(target.node) ? null : 'missingEventFilter'
    }

    return {
      ImportDeclaration(node) {
        if (node.importKind === 'type') return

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

        const isReactSource = source === 'react' || source === 'preact/compat'
        const isSyncExternalStoreSource =
          isReactSource || source.startsWith('use-sync-external-store')

        if (!isSyncExternalStoreSource && source !== 'preact/hooks') return

        for (const specifier of node.specifiers) {
          if (
            isReactSource &&
            (specifier.type === AST_NODE_TYPES.ImportDefaultSpecifier ||
              specifier.type === AST_NODE_TYPES.ImportNamespaceSpecifier)
          ) {
            reactNamespaceNames.add(specifier.local.name)
            continue
          }

          if (
            specifier.type !== AST_NODE_TYPES.ImportSpecifier ||
            specifier.imported.type !== AST_NODE_TYPES.Identifier ||
            specifier.importKind === 'type'
          ) {
            continue
          }

          if (
            specifier.imported.name === 'useCallback' &&
            (source === 'react' || source === 'preact/hooks')
          ) {
            useCallbackNames.add(specifier.local.name)
          } else if (
            specifier.imported.name === 'useSyncExternalStore' &&
            isSyncExternalStoreSource
          ) {
            useSyncExternalStoreNames.add(specifier.local.name)
          }
        }
      },

      CallExpression(node) {
        if (
          node.callee.type === AST_NODE_TYPES.MemberExpression &&
          ASTUtils.getPropertyName(node.callee) === 'subscribe'
        ) {
          subscribeCalls.push(node)
          return
        }

        if (
          isReactHookCall(
            node,
            useSyncExternalStoreNames,
            'useSyncExternalStore',
          )
        ) {
          syncExternalStoreCalls.push(node)
        }
      },

      'Program:exit'() {
        for (const call of syncExternalStoreCalls) {
          const subscribeArg = call.arguments[0]
          if (
            subscribeArg === undefined ||
            subscribeArg.type === AST_NODE_TYPES.SpreadElement
          ) {
            continue
          }

          const tearOffCacheKind = getCacheSubscribeTearOff(subscribeArg)
          if (tearOffCacheKind !== null) {
            context.report({
              node: subscribeArg,
              messageId: 'missingEventFilter',
              data: { cacheName: tearOffCacheKind },
            })
            continue
          }

          collectSyncExternalStoreListenerVars(subscribeArg)
        }

        for (const call of subscribeCalls) {
          if (call.callee.type !== AST_NODE_TYPES.MemberExpression) continue

          const callbackArg = call.arguments[0]
          if (
            callbackArg === undefined ||
            callbackArg.type === AST_NODE_TYPES.SpreadElement
          ) {
            continue
          }

          const cacheKind = getCacheKind(call.callee.object)
          if (cacheKind === null) continue

          const messageId = inspectSubscribeCallback(callbackArg)
          if (messageId !== null) {
            context.report({
              node: callbackArg,
              messageId,
              data: { cacheName: cacheKind },
            })
          }
        }
      },
    }
  },
})
