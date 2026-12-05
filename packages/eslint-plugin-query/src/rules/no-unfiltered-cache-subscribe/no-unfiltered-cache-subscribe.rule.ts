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
type NonProgramNode = Exclude<TSESTree.Node, TSESTree.Program>

const QUERY_NAMED_IMPORTS = new Set([
  'QueryCache',
  'MutationCache',
  'notifyManager',
])
const CACHE_GETTERS = new Map<string, CacheKind>([
  ['getQueryCache', 'QueryCache'],
  ['getMutationCache', 'MutationCache'],
])
const DISCRIMINATING_PROPS = new Set(['type', 'action', 'observer'])
const TRANSPARENT_WRAPPERS = new Set<AST_NODE_TYPES>([
  AST_NODE_TYPES.ChainExpression,
  AST_NODE_TYPES.TSAsExpression,
  AST_NODE_TYPES.TSSatisfiesExpression,
  AST_NODE_TYPES.TSTypeAssertion,
  AST_NODE_TYPES.TSNonNullExpression,
])

const isFunctionNode = (node: TSESTree.Node): node is FunctionNode =>
  node.type === AST_NODE_TYPES.ArrowFunctionExpression ||
  node.type === AST_NODE_TYPES.FunctionExpression ||
  node.type === AST_NODE_TYPES.FunctionDeclaration

const getMemberObject = (
  node: TSESTree.Node,
  prop: string,
): TSESTree.Expression | null =>
  node.type === AST_NODE_TYPES.MemberExpression &&
  ASTUtils.getPropertyName(node) === prop
    ? node.object
    : null

const unwrapExpr = (node: TSESTree.Node): TSESTree.Node => {
  let cur = node
  while (TRANSPARENT_WRAPPERS.has(cur.type)) {
    cur = (cur as TSESTree.ChainExpression).expression
  }
  return cur
}

const unwrapExprParents = (node: NonProgramNode): NonProgramNode => {
  let cur = node
  while (TRANSPARENT_WRAPPERS.has(cur.parent.type)) {
    cur = cur.parent as NonProgramNode
  }
  return cur
}

const unwrapPattern = (node: TSESTree.Node): TSESTree.Node =>
  node.type === AST_NODE_TYPES.AssignmentPattern ? node.left : node

const isValueRead = (ref: TSESLint.Scope.Reference): boolean =>
  ref.isRead() &&
  (ref as { isValueReference?: boolean }).isValueReference !== false

const isReassigned = (
  variable: TSESLint.Scope.Variable,
  declId: TSESTree.Node,
): boolean =>
  variable.references.some((ref) => ref.isWrite() && ref.identifier !== declId)

const getFirstRuntimeParam = (
  fn: FunctionNode,
): TSESTree.Parameter | undefined => {
  const first = fn.params[0]
  return first?.type === AST_NODE_TYPES.Identifier && first.name === 'this'
    ? fn.params[1]
    : first
}

const getStatements = (
  stmt: TSESTree.Statement,
): ReadonlyArray<TSESTree.Statement> =>
  stmt.type === AST_NODE_TYPES.BlockStatement ? stmt.body : [stmt]

const isPureExpr = (expr: TSESTree.Node): boolean => {
  const u = unwrapExpr(expr)
  return (
    u.type === AST_NODE_TYPES.Literal ||
    u.type === AST_NODE_TYPES.Identifier ||
    (u.type === AST_NODE_TYPES.MemberExpression &&
      isPureExpr(u.object) &&
      (!u.computed || isPureExpr(u.property))) ||
    (u.type === AST_NODE_TYPES.UnaryExpression &&
      u.operator === 'void' &&
      isPureExpr(u.argument))
  )
}

const alwaysExits = (stmt: TSESTree.Statement): boolean =>
  stmt.type === AST_NODE_TYPES.ReturnStatement ||
  stmt.type === AST_NODE_TYPES.ThrowStatement ||
  stmt.type === AST_NODE_TYPES.BreakStatement ||
  (stmt.type === AST_NODE_TYPES.BlockStatement &&
    stmt.body.some(alwaysExits)) ||
  (stmt.type === AST_NODE_TYPES.IfStatement &&
    stmt.alternate !== null &&
    alwaysExits(stmt.consequent) &&
    alwaysExits(stmt.alternate))

const isExitOnly = (stmt: TSESTree.Statement): boolean =>
  stmt.type === AST_NODE_TYPES.EmptyStatement ||
  stmt.type === AST_NODE_TYPES.BreakStatement ||
  stmt.type === AST_NODE_TYPES.ThrowStatement ||
  (stmt.type === AST_NODE_TYPES.ReturnStatement &&
    (stmt.argument === null || isPureExpr(stmt.argument))) ||
  (stmt.type === AST_NODE_TYPES.BlockStatement && stmt.body.every(isExitOnly))

const isNeverExpr = (expr: TSESTree.Expression): boolean => {
  if (
    (expr.type === AST_NODE_TYPES.TSSatisfiesExpression ||
      expr.type === AST_NODE_TYPES.TSAsExpression ||
      expr.type === AST_NODE_TYPES.TSTypeAssertion) &&
    expr.typeAnnotation.type === AST_NODE_TYPES.TSNeverKeyword
  ) {
    return isPureExpr(expr.expression)
  }
  if (
    expr.type === AST_NODE_TYPES.UnaryExpression &&
    expr.operator === 'void'
  ) {
    return isPureExpr(expr.argument)
  }
  if (expr.type === AST_NODE_TYPES.CallExpression) {
    const callee = unwrapExpr(expr.callee)
    const calleeName =
      callee.type === AST_NODE_TYPES.Identifier
        ? callee.name
        : callee.type === AST_NODE_TYPES.MemberExpression
          ? ASTUtils.getPropertyName(callee)
          : null
    return (
      calleeName !== null && /never|exhaustive|unreachable/i.test(calleeName)
    )
  }
  return false
}

const isNeverAssertion = (stmt: TSESTree.Statement): boolean => {
  if (stmt.type === AST_NODE_TYPES.VariableDeclaration) {
    return (
      stmt.declarations.length > 0 &&
      stmt.declarations.every(
        (d) =>
          d.id.type === AST_NODE_TYPES.Identifier &&
          d.id.typeAnnotation?.typeAnnotation.type ===
            AST_NODE_TYPES.TSNeverKeyword &&
          (d.init === null || isPureExpr(d.init)),
      )
    )
  }
  if (stmt.type === AST_NODE_TYPES.ExpressionStatement) {
    return isNeverExpr(stmt.expression)
  }
  if (stmt.type === AST_NODE_TYPES.ReturnStatement && stmt.argument !== null) {
    return isNeverExpr(stmt.argument)
  }
  return false
}

const isExitOrNever = (stmt: TSESTree.Statement): boolean =>
  stmt.type === AST_NODE_TYPES.BlockStatement
    ? stmt.body.every(isExitOrNever)
    : isExitOnly(stmt) || isNeverAssertion(stmt)

const isEventEscaped = (cur: NonProgramNode): boolean => {
  const p = cur.parent
  switch (p.type) {
    case AST_NODE_TYPES.BinaryExpression:
      return p.operator === 'in' && p.right === cur
    case AST_NODE_TYPES.SpreadElement:
    case AST_NODE_TYPES.ReturnStatement:
    case AST_NODE_TYPES.YieldExpression:
      return p.argument === cur
    case AST_NODE_TYPES.Property:
      return p.value === cur
    case AST_NODE_TYPES.ArrayExpression:
      return p.elements.includes(cur as TSESTree.Expression)
    case AST_NODE_TYPES.ArrowFunctionExpression:
      return p.body === cur
    default:
      return false
  }
}

const isAstNode = (v: unknown): v is TSESTree.Node =>
  v !== null && typeof v === 'object' && 'type' in v

const hasMatch = (
  node: TSESTree.Node,
  keys: TSESLint.SourceCode.VisitorKeys,
  pred: (child: TSESTree.Node) => boolean,
): boolean => {
  if (node.type.startsWith('TS') && !TRANSPARENT_WRAPPERS.has(node.type)) {
    return false
  }
  if (pred(node)) return true
  if (isFunctionNode(node)) return false
  for (const key of keys[node.type] ?? []) {
    const val = (node as unknown as Record<string, unknown>)[key]
    if (Array.isArray(val)) {
      if (val.some((c) => isAstNode(c) && hasMatch(c, keys, pred))) return true
    } else if (isAstNode(val) && hasMatch(val, keys, pred)) {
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
    const keys = sourceCode.visitorKeys
    const importedKind = new Map<TSESTree.Node, string>()
    const syncStoreNames = new Set(['useSyncExternalStore'])
    const syncStoreListeners = new Set<TSESLint.Scope.Variable>()
    const varCache = new Map<
      TSESTree.Identifier,
      TSESLint.Scope.Variable | null
    >()
    const singleDefCache = new Map<
      TSESLint.Scope.Variable,
      TSESTree.Node | null
    >()
    const readIdsCache = new Map<
      TSESLint.Scope.Variable,
      ReadonlySet<TSESTree.Node>
    >()
    const subscribeCalls: Array<{
      arg: TSESTree.Expression
      receiver: TSESTree.Expression
    }> = []
    const syncStoreCalls: Array<{
      call: TSESTree.CallExpression
      arg: TSESTree.Expression
    }> = []

    const findVar = (
      id: TSESTree.Identifier,
    ): TSESLint.Scope.Variable | null => {
      const cached = varCache.get(id)
      if (cached !== undefined) return cached
      const v = ASTUtils.findVariable(sourceCode.getScope(id), id.name)
      varCache.set(id, v)
      return v
    }

    const getSingleDefNode = (
      variable: TSESLint.Scope.Variable | null,
    ): TSESTree.Node | null => {
      if (variable === null) return null
      const cached = singleDefCache.get(variable)
      if (cached !== undefined) return cached
      const defs = variable.defs.filter(
        (def) =>
          def.type === TSESLint.Scope.DefinitionType.Variable ||
          (def.type === TSESLint.Scope.DefinitionType.FunctionName &&
            def.node.type !== AST_NODE_TYPES.TSDeclareFunction),
      )
      const def = defs.length === 1 ? defs[0]! : null
      const result =
        def !== null && !isReassigned(variable, def.name) ? def.node : null
      singleDefCache.set(variable, result)
      return result
    }

    const getReadIds = (
      variable: TSESLint.Scope.Variable,
    ): ReadonlySet<TSESTree.Node> => {
      let ids = readIdsCache.get(variable)
      if (ids === undefined) {
        const next = new Set<TSESTree.Node>()
        for (const ref of variable.references) {
          if (isValueRead(ref)) next.add(ref.identifier)
        }
        ids = next
        readIdsCache.set(variable, ids)
      }
      return ids
    }

    const collectReadIds = (
      vars: ReadonlySet<TSESLint.Scope.Variable>,
    ): Set<TSESTree.Node> => {
      const ids = new Set<TSESTree.Node>()
      for (const v of vars) {
        for (const id of getReadIds(v)) ids.add(id)
      }
      return ids
    }

    const isKnown = (
      node: TSESTree.Node,
      kind: string,
      allowGlobal = true,
    ): boolean => {
      const u = unwrapExpr(node)
      if (u.type !== AST_NODE_TYPES.Identifier) return false
      const v = findVar(u)
      if (v === null) return allowGlobal && u.name === kind
      return v.defs.some((d) => importedKind.get(d.node) === kind)
    }

    const isHookCall = (
      call: TSESTree.CallExpression,
      hookName: 'useCallback' | 'useSyncExternalStore',
    ): boolean => {
      const callee = unwrapExpr(call.callee)
      if (isKnown(callee, hookName)) return true
      const obj = getMemberObject(callee, hookName)
      return obj !== null && isKnown(obj, 'React')
    }

    const resolveExpr = (
      node: TSESTree.Node,
      unwrapHooks = false,
    ): TSESTree.Node => {
      let cur = node
      const visited = new Set<TSESTree.Node>()

      while (!visited.has(cur)) {
        visited.add(cur)
        cur = unwrapExpr(cur)

        if (cur.type === AST_NODE_TYPES.Identifier) {
          const def = getSingleDefNode(findVar(cur))
          if (
            def?.type === AST_NODE_TYPES.VariableDeclarator &&
            def.id.type === AST_NODE_TYPES.Identifier &&
            def.init !== null
          ) {
            cur = def.init
            continue
          }
          return def !== null && isFunctionNode(def) ? def : cur
        }
        if (
          unwrapHooks &&
          cur.type === AST_NODE_TYPES.CallExpression &&
          isHookCall(cur, 'useCallback')
        ) {
          const inner = cur.arguments[0]
          if (
            inner !== undefined &&
            inner.type !== AST_NODE_TYPES.SpreadElement
          ) {
            cur = inner
            continue
          }
        }
        return cur
      }
      return cur
    }

    const isNotifyManager = (node: TSESTree.Node): boolean => {
      const r = resolveExpr(node)
      if (isKnown(r, 'notifyManager')) return true
      const obj = getMemberObject(r, 'notifyManager')
      return obj !== null && isKnown(obj, 'QueryNamespace', false)
    }

    const isBatchCalls = (node: TSESTree.Node): boolean => {
      if (node.type !== AST_NODE_TYPES.CallExpression) return false
      const callee = resolveExpr(node.callee)

      const memberObj = getMemberObject(callee, 'batchCalls')
      if (memberObj !== null) return isNotifyManager(memberObj)
      if (callee.type !== AST_NODE_TYPES.Identifier) return false
      const def = getSingleDefNode(findVar(callee))
      return (
        def?.type === AST_NODE_TYPES.VariableDeclarator &&
        def.id.type === AST_NODE_TYPES.ObjectPattern &&
        def.init !== null &&
        isNotifyManager(def.init) &&
        def.id.properties.some((p) => {
          if (
            p.type !== AST_NODE_TYPES.Property ||
            ASTUtils.getPropertyName(p) !== 'batchCalls'
          ) {
            return false
          }
          const binding = unwrapPattern(p.value)
          return (
            binding.type === AST_NODE_TYPES.Identifier &&
            binding.name === callee.name
          )
        })
      )
    }

    const getCacheKind = (receiver: TSESTree.Expression): CacheKind | null => {
      const resolved = resolveExpr(receiver)

      if (resolved.type === AST_NODE_TYPES.CallExpression) {
        const callee = unwrapExpr(resolved.callee)
        const method =
          callee.type === AST_NODE_TYPES.MemberExpression
            ? ASTUtils.getPropertyName(callee)
            : null
        return method !== null ? (CACHE_GETTERS.get(method) ?? null) : null
      }
      if (resolved.type === AST_NODE_TYPES.NewExpression) {
        const callee = unwrapExpr(resolved.callee)
        if (callee.type === AST_NODE_TYPES.Identifier) {
          for (const d of findVar(callee)?.defs ?? []) {
            const k = importedKind.get(d.node)
            if (k === 'QueryCache' || k === 'MutationCache') return k
          }
        } else if (
          callee.type === AST_NODE_TYPES.MemberExpression &&
          isKnown(callee.object, 'QueryNamespace', false)
        ) {
          const prop = ASTUtils.getPropertyName(callee)
          if (prop === 'QueryCache' || prop === 'MutationCache') return prop
        }
      }
      return null
    }

    const collectTargets = (
      expr: TSESTree.Node,
      out: Array<TSESTree.Node> = [],
      visited = new Set<TSESTree.Node>(),
    ): Array<TSESTree.Node> => {
      if (visited.has(expr)) return out
      visited.add(expr)
      const target = resolveExpr(expr, true)
      if (target.type === AST_NODE_TYPES.ConditionalExpression) {
        collectTargets(target.consequent, out, visited)
        collectTargets(target.alternate, out, visited)
      } else {
        out.push(target)
      }
      return out
    }

    const isSyncStoreListener = (node: TSESTree.Node): boolean => {
      if (node.type !== AST_NODE_TYPES.Identifier) return false
      const v = findVar(node)
      return v !== null && syncStoreListeners.has(v)
    }

    const usesArguments = (fn: FunctionNode): boolean => {
      if (fn.type === AST_NODE_TYPES.ArrowFunctionExpression) return false
      const argsVar = sourceCode.scopeManager
        ?.acquire(fn, true)
        ?.set.get('arguments')
      return argsVar !== undefined && getReadIds(argsVar).size > 0
    }

    const isZeroParamLocalFn = (callee: TSESTree.Expression): boolean => {
      const target = resolveExpr(callee, true)
      return (
        isSyncStoreListener(target) ||
        (isFunctionNode(target) &&
          getFirstRuntimeParam(target) === undefined &&
          !usesArguments(target))
      )
    }

    const hasUnguardedCatchAll = (
      fn: FunctionNode,
      eventVars: ReadonlySet<TSESLint.Scope.Variable>,
      typeVars: ReadonlySet<TSESLint.Scope.Variable>,
      body: ReadonlyArray<TSESTree.Statement>,
    ): boolean => {
      if (eventVars.size === 0 && typeVars.size === 0) return false

      const eventIds = collectReadIds(eventVars)
      const typeIds = collectReadIds(typeVars)

      const isEventId = (node: TSESTree.Node): boolean => {
        const u = unwrapExpr(node)
        return u.type === AST_NODE_TYPES.Identifier && eventIds.has(u)
      }

      const isTypeExpr = (node: TSESTree.Node): boolean => {
        const u = unwrapExpr(node)
        if (u.type === AST_NODE_TYPES.Identifier) return typeIds.has(u)
        const obj = getMemberObject(u, 'type')
        return obj !== null && isEventId(obj)
      }

      const getLocalInit = (
        id: TSESTree.Identifier,
      ): TSESTree.Expression | null => {
        const v = findVar(id)
        if (v === null || !getReadIds(v).has(id)) return null
        const def = getSingleDefNode(v)
        return def?.type === AST_NODE_TYPES.VariableDeclarator &&
          def.id.type === AST_NODE_TYPES.Identifier &&
          def.init !== null &&
          def.range[0] >= fn.range[0] &&
          def.range[1] <= fn.range[1]
          ? def.init
          : null
      }

      const matchesExpr = (
        root: TSESTree.Node,
        pred: (n: TSESTree.Node) => boolean,
        followConst = true,
      ): boolean => {
        const seen = followConst ? new Set<TSESTree.Node>() : null
        const visit = (node: TSESTree.Node): boolean =>
          hasMatch(node, keys, (n) => {
            if (pred(n)) return true
            if (seen === null || n.type !== AST_NODE_TYPES.Identifier) {
              return false
            }
            const init = getLocalInit(n)
            if (init === null || seen.has(init)) return false
            seen.add(init)
            return visit(init)
          })
        return visit(root)
      }

      const hasTypeRef = (root: TSESTree.Node, followConst = false): boolean =>
        matchesExpr(root, isTypeExpr, followConst)

      const delegatesEvent = (root: TSESTree.Node): boolean =>
        eventIds.size > 0 &&
        hasMatch(
          root,
          keys,
          (n) =>
            ((n.type === AST_NODE_TYPES.CallExpression ||
              n.type === AST_NODE_TYPES.NewExpression) &&
              n.arguments.some(isEventId) &&
              !(
                n.type === AST_NODE_TYPES.CallExpression &&
                isZeroParamLocalFn(n.callee)
              )) ||
            (n.type === AST_NODE_TYPES.ReturnStatement &&
              n.argument !== null &&
              isEventId(n.argument)),
        )

      const isEventGuard = (expr: TSESTree.Node): boolean =>
        delegatesEvent(expr) ||
        matchesExpr(
          expr,
          (n) =>
            isTypeExpr(n) ||
            (n.type === AST_NODE_TYPES.BinaryExpression &&
              n.operator === 'in' &&
              isEventId(n.right)),
        )

      const isNegatedOrObserverCheck = (test: TSESTree.Expression): boolean =>
        matchesExpr(test, (n) => {
          if (
            n.type === AST_NODE_TYPES.BinaryExpression &&
            (n.operator === '!==' || n.operator === '!=')
          ) {
            return hasTypeRef(n.left) || hasTypeRef(n.right)
          }
          if (n.type === AST_NODE_TYPES.UnaryExpression && n.operator === '!') {
            return hasTypeRef(n.argument, true)
          }
          if (n.type === AST_NODE_TYPES.CallExpression) {
            const obj = getMemberObject(unwrapExpr(n.callee), 'startsWith')
            return (
              obj !== null &&
              isTypeExpr(obj) &&
              n.arguments[0] !== undefined &&
              ASTUtils.getStringIfConstant(n.arguments[0]) === 'observer'
            )
          }
          return false
        })

      const isEarlyExitGuard = (stmt: TSESTree.Statement): boolean =>
        stmt.type === AST_NODE_TYPES.IfStatement &&
        stmt.alternate === null &&
        alwaysExits(stmt.consequent) &&
        isEventGuard(stmt.test) &&
        (isExitOnly(stmt.consequent) ||
          isNegatedOrObserverCheck(stmt.test) ||
          delegatesEvent(stmt.test))

      const isSafeFallback = (
        stmts: ReadonlyArray<TSESTree.Statement>,
      ): boolean => {
        const nonEmpty = stmts.filter(
          (s) => s.type !== AST_NODE_TYPES.EmptyStatement,
        )
        if (nonEmpty[0] !== undefined && isEarlyExitGuard(nonEmpty[0])) {
          return true
        }
        const only = nonEmpty.length === 1 ? nonEmpty[0]! : null
        if (
          only !== null &&
          ((only.type === AST_NODE_TYPES.IfStatement &&
            hasTypeRef(only.test, true)) ||
            (only.type === AST_NODE_TYPES.SwitchStatement &&
              isTypeExpr(only.discriminant)))
        ) {
          return !checkStatements([only])
        }
        return stmts.some(delegatesEvent)
      }

      const checkStatements = (
        stmts: ReadonlyArray<TSESTree.Statement>,
      ): boolean => {
        for (const stmt of stmts) {
          if (stmt.type === AST_NODE_TYPES.IfStatement) {
            if (isEarlyExitGuard(stmt)) return false

            const tests: Array<TSESTree.Expression> = []
            const branches: Array<TSESTree.Statement> = []
            let cur: TSESTree.IfStatement | null = stmt
            let terminalElse: TSESTree.Statement | null = null
            while (cur !== null) {
              tests.push(cur.test)
              branches.push(cur.consequent)
              if (cur.alternate?.type === AST_NODE_TYPES.IfStatement) {
                cur = cur.alternate
              } else {
                terminalElse = cur.alternate
                cur = null
              }
            }

            if (tests.some((t) => hasTypeRef(t, true))) {
              if (
                terminalElse !== null &&
                !tests.some(isNegatedOrObserverCheck) &&
                !branches.some(
                  (b, i) => isExitOnly(b) && isEventGuard(tests[i]!),
                ) &&
                !isExitOrNever(terminalElse) &&
                !isSafeFallback(getStatements(terminalElse))
              ) {
                return true
              }
            } else if (!tests.some(isEventGuard)) {
              const all =
                terminalElse !== null ? [...branches, terminalElse] : branches
              if (all.some((b) => checkStatements(getStatements(b)))) {
                return true
              }
            }
          } else if (
            stmt.type === AST_NODE_TYPES.SwitchStatement &&
            isTypeExpr(stmt.discriminant)
          ) {
            const idx = stmt.cases.findIndex((c) => c.test === null)
            if (
              idx === -1 ||
              stmt.cases.some(
                (c) =>
                  c.test !== null &&
                  c.consequent.every(isExitOnly) &&
                  c.consequent.some(alwaysExits),
              )
            ) {
              continue
            }
            const fallback: Array<TSESTree.Statement> = []
            for (let i = idx; i < stmt.cases.length; i++) {
              const raw = stmt.cases[i]!.consequent
              const caseStmts =
                raw.length === 1 &&
                raw[0]?.type === AST_NODE_TYPES.BlockStatement
                  ? raw[0].body
                  : raw
              fallback.push(...caseStmts)
              if (caseStmts.some(alwaysExits)) {
                break
              }
            }
            if (
              fallback.length > 0 &&
              !fallback.every(isExitOrNever) &&
              !isSafeFallback(fallback)
            ) {
              return true
            }
          } else if (stmt.type === AST_NODE_TYPES.BlockStatement) {
            if (checkStatements(stmt.body)) return true
          } else if (stmt.type === AST_NODE_TYPES.TryStatement) {
            if (checkStatements(stmt.block.body)) return true
          }
        }
        return false
      }

      return checkStatements(body)
    }

    const isFilteredCallback = (fn: FunctionNode): boolean => {
      const firstParam = getFirstRuntimeParam(fn)
      if (firstParam === undefined) return usesArguments(fn)

      const param = unwrapPattern(firstParam)
      if (param.type === AST_NODE_TYPES.RestElement) {
        if (param.argument.type !== AST_NODE_TYPES.Identifier) return true
        const v = findVar(param.argument)
        return v !== null && getReadIds(v).size > 0
      }

      const eventVars = new Set<TSESLint.Scope.Variable>()
      const typeVars = new Set<TSESLint.Scope.Variable>()
      let hasFilter = false

      const collectPattern = (pattern: TSESTree.ObjectPattern) => {
        let extractedType = false
        for (const prop of pattern.properties) {
          if (prop.type === AST_NODE_TYPES.RestElement) {
            if (
              !extractedType &&
              prop.argument.type === AST_NODE_TYPES.Identifier
            ) {
              const v = findVar(prop.argument)
              if (v !== null) eventVars.add(v)
            }
            continue
          }
          const key = ASTUtils.getPropertyName(prop)
          if (key === 'type') extractedType = true
          if (key === null || DISCRIMINATING_PROPS.has(key)) {
            const binding = unwrapPattern(prop.value)
            if (binding.type !== AST_NODE_TYPES.Identifier) {
              hasFilter = true
            } else {
              const v = findVar(binding)
              if (v !== null) {
                if (key === 'type' && !isReassigned(v, binding)) {
                  typeVars.add(v)
                }
                if (getReadIds(v).size > 0) hasFilter = true
              }
            }
          }
        }
      }

      if (param.type === AST_NODE_TYPES.Identifier) {
        const v = findVar(param)
        if (v !== null) eventVars.add(v)
      } else if (param.type === AST_NODE_TYPES.ObjectPattern) {
        collectPattern(param)
      }

      // Set iteration visits newly added alias variables in insertion order.
      for (const variable of eventVars) {
        for (const ref of variable.references) {
          if (!isValueRead(ref)) continue
          const cur = unwrapExprParents(ref.identifier)
          const parent = cur.parent

          if (
            parent.type === AST_NODE_TYPES.MemberExpression &&
            parent.object === cur
          ) {
            const prop = ASTUtils.getPropertyName(parent)
            if (prop === null || DISCRIMINATING_PROPS.has(prop)) {
              hasFilter = true
            }
            if (prop === 'type') {
              const typeExpr = unwrapExprParents(parent)
              const decl = typeExpr.parent
              if (
                decl.type === AST_NODE_TYPES.VariableDeclarator &&
                decl.init === typeExpr &&
                decl.id.type === AST_NODE_TYPES.Identifier
              ) {
                const v = findVar(decl.id)
                if (v !== null && !isReassigned(v, decl.id)) typeVars.add(v)
              }
            }
          } else if (
            parent.type === AST_NODE_TYPES.VariableDeclarator &&
            parent.init === cur
          ) {
            if (parent.id.type === AST_NODE_TYPES.ObjectPattern) {
              collectPattern(parent.id)
            } else if (parent.id.type === AST_NODE_TYPES.Identifier) {
              const v = findVar(parent.id)
              if (v !== null) {
                if (isReassigned(v, parent.id)) hasFilter = true
                else eventVars.add(v)
              }
            }
          } else if (
            parent.type === AST_NODE_TYPES.AssignmentExpression &&
            parent.right === cur
          ) {
            if (parent.left.type === AST_NODE_TYPES.ObjectPattern) {
              collectPattern(parent.left)
            } else {
              hasFilter = true
            }
          } else if (
            (parent.type === AST_NODE_TYPES.CallExpression ||
              parent.type === AST_NODE_TYPES.NewExpression) &&
            parent.arguments.includes(cur as TSESTree.CallExpressionArgument)
          ) {
            if (
              !(
                parent.type === AST_NODE_TYPES.CallExpression &&
                isZeroParamLocalFn(parent.callee)
              )
            ) {
              hasFilter = true
            }
          } else if (isEventEscaped(cur)) {
            hasFilter = true
          }
        }
      }

      if (!hasFilter) return false
      return !(
        fn.body.type === AST_NODE_TYPES.BlockStatement &&
        hasUnguardedCatchAll(fn, eventVars, typeVars, fn.body.body)
      )
    }

    return {
      Program(program) {
        for (const stmt of program.body) {
          if (
            stmt.type !== AST_NODE_TYPES.ImportDeclaration ||
            stmt.importKind === 'type'
          ) {
            continue
          }
          const src = stmt.source.value
          const isQuery =
            src === '@tanstack/query-core' ||
            src === '@tanstack/angular-query-experimental' ||
            (src.startsWith('@tanstack/') && src.endsWith('-query'))
          const isReact = src === 'react' || src === 'preact/compat'
          const isSyncStore =
            isReact || src.startsWith('use-sync-external-store')
          if (!isQuery && !isSyncStore && src !== 'preact/hooks') continue

          for (const s of stmt.specifiers) {
            if (s.type !== AST_NODE_TYPES.ImportSpecifier) {
              if (isReact) {
                importedKind.set(s, 'React')
              } else if (
                isQuery &&
                s.type === AST_NODE_TYPES.ImportNamespaceSpecifier
              ) {
                importedKind.set(s, 'QueryNamespace')
              }
              continue
            }
            if (
              s.imported.type !== AST_NODE_TYPES.Identifier ||
              s.importKind === 'type'
            ) {
              continue
            }
            const imported = s.imported.name
            if (isQuery && QUERY_NAMED_IMPORTS.has(imported)) {
              importedKind.set(s, imported)
            } else if (
              (isReact || src === 'preact/hooks') &&
              imported === 'useCallback'
            ) {
              importedKind.set(s, 'useCallback')
            } else if (isSyncStore && imported === 'useSyncExternalStore') {
              importedKind.set(s, 'useSyncExternalStore')
              syncStoreNames.add(s.local.name)
            }
          }
        }
      },

      CallExpression(node) {
        const arg = node.arguments[0]
        if (arg === undefined || arg.type === AST_NODE_TYPES.SpreadElement) {
          return
        }
        const callee = unwrapExpr(node.callee)
        const subObj = getMemberObject(callee, 'subscribe')
        if (subObj !== null) {
          subscribeCalls.push({ arg, receiver: subObj })
          return
        }
        if (
          (callee.type === AST_NODE_TYPES.Identifier &&
            syncStoreNames.has(callee.name)) ||
          getMemberObject(callee, 'useSyncExternalStore') !== null
        ) {
          syncStoreCalls.push({ call: node, arg })
        }
      },

      'Program:exit'() {
        if (subscribeCalls.length === 0 && syncStoreCalls.length === 0) return

        for (const { call, arg } of syncStoreCalls) {
          if (!isHookCall(call, 'useSyncExternalStore')) continue

          let tearOff: CacheKind | null = null
          for (const target of collectTargets(arg)) {
            let sub = target
            if (sub.type === AST_NODE_TYPES.CallExpression) {
              const bindObj = getMemberObject(unwrapExpr(sub.callee), 'bind')
              if (bindObj !== null) sub = resolveExpr(bindObj, true)
            }
            const subObj = getMemberObject(sub, 'subscribe')
            if (subObj !== null) {
              const kind = getCacheKind(subObj)
              if (kind !== null) {
                tearOff ??= kind
                continue
              }
            }
            if (!isFunctionNode(target)) continue
            const first = getFirstRuntimeParam(target)
            const param = first !== undefined ? unwrapPattern(first) : null
            if (param?.type !== AST_NODE_TYPES.Identifier) continue
            const paramVar = findVar(param)
            if (paramVar !== null && !isReassigned(paramVar, param)) {
              syncStoreListeners.add(paramVar)
            }
          }

          if (tearOff !== null) {
            context.report({
              node: arg,
              messageId: 'missingEventFilter',
              data: { cacheName: tearOff },
            })
          }
        }

        for (const { arg, receiver } of subscribeCalls) {
          const cacheKind = getCacheKind(receiver)
          if (cacheKind === null) continue

          const resolved = resolveExpr(arg, true)
          const messageId: MessageIds | null = isBatchCalls(resolved)
            ? 'batchCallsSubscribe'
            : isSyncStoreListener(resolved) ||
                (isFunctionNode(resolved) && !isFilteredCallback(resolved))
              ? 'missingEventFilter'
              : null

          if (messageId !== null) {
            context.report({
              node: arg,
              messageId,
              data: { cacheName: cacheKind },
            })
          }
        }
      },
    }
  },
})
