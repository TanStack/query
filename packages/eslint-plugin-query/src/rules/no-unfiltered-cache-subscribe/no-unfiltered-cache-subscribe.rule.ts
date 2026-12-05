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
const DATA_EVENTS = ['added', 'removed', 'updated'] as const
const OBSERVER_EVENTS: Record<CacheKind, ReadonlyArray<string>> = {
  QueryCache: [
    'observerAdded',
    'observerRemoved',
    'observerOptionsUpdated',
    'observerResultsUpdated',
  ],
  MutationCache: ['observerAdded', 'observerRemoved', 'observerOptionsUpdated'],
}
const REACH_EXCLUDED = 0
const REACH_EXPLICIT = 1
const REACH_UNGUARDED = 2
type Reach =
  | typeof REACH_EXCLUDED
  | typeof REACH_EXPLICIT
  | typeof REACH_UNGUARDED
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
      u.operator !== 'delete' &&
      isPureExpr(u.argument)) ||
    ((u.type === AST_NODE_TYPES.BinaryExpression ||
      u.type === AST_NODE_TYPES.LogicalExpression) &&
      isPureExpr(u.left) &&
      isPureExpr(u.right))
  )
}

const getStaticStringArray = (
  node: TSESTree.Node,
): ReadonlyArray<string> | null => {
  const u = unwrapExpr(node)
  if (u.type !== AST_NODE_TYPES.ArrayExpression) return null
  const values: Array<string> = []
  for (const el of u.elements) {
    if (el === null || el.type === AST_NODE_TYPES.SpreadElement) return null
    const str = ASTUtils.getStringIfConstant(el)
    if (str === null) return null
    values.push(str)
  }
  return values
}

const alwaysExits = (stmt: TSESTree.Statement, allowBreak = true): boolean =>
  stmt.type === AST_NODE_TYPES.ReturnStatement ||
  stmt.type === AST_NODE_TYPES.ThrowStatement ||
  (allowBreak && stmt.type === AST_NODE_TYPES.BreakStatement) ||
  (stmt.type === AST_NODE_TYPES.BlockStatement &&
    stmt.body.some((s) => alwaysExits(s, allowBreak))) ||
  (stmt.type === AST_NODE_TYPES.IfStatement &&
    stmt.alternate !== null &&
    alwaysExits(stmt.consequent, allowBreak) &&
    alwaysExits(stmt.alternate, allowBreak))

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
      cacheKind: CacheKind,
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

      const isEventInCheck = (node: TSESTree.Node): boolean => {
        if (
          node.type !== AST_NODE_TYPES.BinaryExpression ||
          node.operator !== 'in' ||
          !isEventId(node.right)
        ) {
          return false
        }
        const prop = ASTUtils.getStringIfConstant(node.left)
        return prop === null || DISCRIMINATING_PROPS.has(prop)
      }

      const hasTypeRef = (root: TSESTree.Node): boolean => {
        const seen = new Set<TSESTree.Node>()
        const visit = (node: TSESTree.Node): boolean =>
          hasMatch(node, keys, (n) => {
            if (isTypeExpr(n) || isEventInCheck(n)) return true
            if (n.type !== AST_NODE_TYPES.Identifier) return false
            const init = getLocalInit(n)
            if (init === null || seen.has(init)) return false
            seen.add(init)
            return visit(init)
          })
        return visit(root)
      }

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

      const opaqueCache = new Map<TSESTree.Node, boolean>()
      const isOpaqueGuard = (node: TSESTree.Node): boolean => {
        let result = opaqueCache.get(node)
        if (result === undefined) {
          result = hasTypeRef(node) || delegatesEvent(node)
          opaqueCache.set(node, result)
        }
        return result
      }

      const observers = OBSERVER_EVENTS[cacheKind]
      const OTHER = observers.length
      const emptyState = (): Array<Reach> =>
        new Array<Reach>(OTHER + 1).fill(REACH_EXCLUDED)
      const isEmptyState = (state: ReadonlyArray<Reach>): boolean =>
        state.every((r) => r === REACH_EXCLUDED)
      const hasUnguardedObserver = (state: ReadonlyArray<Reach>): boolean => {
        for (let i = 0; i < OTHER; i++) {
          if (state[i] === REACH_UNGUARDED) return true
        }
        return false
      }
      const promoteIfMixed = (
        next: Array<Reach>,
        incoming: ReadonlyArray<Reach>,
      ): void => {
        if (next[OTHER] !== REACH_EXCLUDED && hasUnguardedObserver(incoming)) {
          for (let i = 0; i < OTHER; i++) {
            if (next[i] === REACH_EXPLICIT) next[i] = REACH_UNGUARDED
          }
        }
      }
      const mergeInto = (
        target: Array<Reach>,
        source: ReadonlyArray<Reach>,
      ): void => {
        for (let i = 0; i < target.length; i++) {
          if (source[i]! > target[i]!) target[i] = source[i]!
        }
      }

      const evalReach = (
        root: TSESTree.Node,
        onTrue: boolean,
        obs: string | null,
        opaqueFalseReach: Reach,
      ): Reach => {
        const memo = [
          new Map<TSESTree.Node, Reach>(),
          new Map<TSESTree.Node, Reach>(),
        ] as const
        const visiting = new Set<TSESTree.Node>()

        const opaqueResult = (polarity: boolean): Reach =>
          obs === null
            ? REACH_UNGUARDED
            : polarity
              ? REACH_EXCLUDED
              : opaqueFalseReach

        const matchResult = (polarity: boolean, matched: boolean): Reach =>
          polarity
            ? matched
              ? obs === null
                ? REACH_UNGUARDED
                : REACH_EXPLICIT
              : REACH_EXCLUDED
            : matched
              ? REACH_EXCLUDED
              : REACH_UNGUARDED

        const visit = (node: TSESTree.Node, polarity: boolean): Reach => {
          const u = unwrapExpr(node)
          if (u.type === AST_NODE_TYPES.Identifier) {
            if (typeIds.has(u)) return REACH_UNGUARDED
            const init = getLocalInit(u)
            if (init === null) return REACH_UNGUARDED
            const cache = memo[polarity ? 1 : 0]
            const cached = cache.get(init)
            if (cached !== undefined) return cached
            if (visiting.has(init)) return REACH_UNGUARDED
            visiting.add(init)
            const result = visit(init, polarity)
            visiting.delete(init)
            cache.set(init, result)
            return result
          }
          if (u.type === AST_NODE_TYPES.UnaryExpression && u.operator === '!') {
            return visit(u.argument, !polarity)
          }
          if (
            u.type === AST_NODE_TYPES.LogicalExpression &&
            (u.operator === '&&' || u.operator === '||')
          ) {
            const conj = u.operator === '&&' ? polarity : !polarity
            const left = visit(u.left, polarity)
            if (conj ? left === REACH_EXCLUDED : left === REACH_UNGUARDED) {
              return left
            }
            const right = visit(u.right, polarity)
            return (
              conj ? Math.min(left, right) : Math.max(left, right)
            ) as Reach
          }
          if (u.type === AST_NODE_TYPES.BinaryExpression) {
            if (
              u.operator === '===' ||
              u.operator === '==' ||
              u.operator === '!==' ||
              u.operator === '!='
            ) {
              const other = isTypeExpr(u.left)
                ? u.right
                : isTypeExpr(u.right)
                  ? u.left
                  : null
              if (other !== null) {
                const isEq = u.operator === '===' || u.operator === '=='
                const wantEq = polarity ? isEq : !isEq
                const lit = ASTUtils.getStringIfConstant(other)
                if (obs === null) {
                  return wantEq && lit !== null && observers.includes(lit)
                    ? REACH_EXCLUDED
                    : REACH_UNGUARDED
                }
                if (lit === null) {
                  return wantEq ? REACH_EXCLUDED : REACH_UNGUARDED
                }
                return matchResult(wantEq, obs === lit)
              }
            } else if (u.operator === 'in' && isEventId(u.right)) {
              const prop = ASTUtils.getStringIfConstant(u.left)
              if (prop === 'action') {
                return obs === null
                  ? REACH_UNGUARDED
                  : matchResult(polarity, false)
              }
              if (prop === 'observer') {
                return matchResult(
                  polarity,
                  obs !== null && obs !== 'observerResultsUpdated',
                )
              }
              return prop === null ? opaqueResult(polarity) : REACH_UNGUARDED
            }
          } else if (u.type === AST_NODE_TYPES.CallExpression) {
            const callee = unwrapExpr(u.callee)
            if (callee.type === AST_NODE_TYPES.MemberExpression) {
              const prop = ASTUtils.getPropertyName(callee)
              if (
                isTypeExpr(callee.object) &&
                (prop === 'startsWith' ||
                  prop === 'endsWith' ||
                  prop === 'includes') &&
                u.arguments[0] !== undefined
              ) {
                const arg = ASTUtils.getStringIfConstant(u.arguments[0])
                if (arg !== null) {
                  const matches = (value: string): boolean =>
                    prop === 'startsWith'
                      ? value.startsWith(arg)
                      : prop === 'endsWith'
                        ? value.endsWith(arg)
                        : value.includes(arg)
                  if (obs === null) {
                    return DATA_EVENTS.some((d) => matches(d) === polarity)
                      ? REACH_UNGUARDED
                      : REACH_EXCLUDED
                  }
                  return matchResult(polarity, matches(obs))
                }
              }
              if (
                prop === 'includes' &&
                u.arguments[0] !== undefined &&
                isTypeExpr(u.arguments[0])
              ) {
                const lits = getStaticStringArray(callee.object)
                if (lits !== null) {
                  if (obs === null) {
                    const allExcluded = polarity
                      ? lits.every((l) => observers.includes(l))
                      : DATA_EVENTS.every((d) => lits.includes(d))
                    return allExcluded ? REACH_EXCLUDED : REACH_UNGUARDED
                  }
                  return matchResult(polarity, lits.includes(obs))
                }
              }
            }
          }
          if (isTypeExpr(u)) return REACH_UNGUARDED
          return isOpaqueGuard(u) ? opaqueResult(polarity) : REACH_UNGUARDED
        }

        return visit(root, onTrue)
      }

      const checkIfChain = (
        stmt: TSESTree.IfStatement,
        state: ReadonlyArray<Reach>,
        strict: boolean,
        broken: Array<Reach> | null,
      ): ReadonlyArray<Reach> | null => {
        let cur: TSESTree.IfStatement | null = stmt
        let curState = state
        let hasTypeCheck = false
        let terminalElse: TSESTree.Statement | null = null
        const fallthrough = emptyState()

        while (cur !== null && !isEmptyState(curState)) {
          const test = cur.test
          const branch = cur.consequent
          if (!hasTypeCheck && hasTypeRef(test)) hasTypeCheck = true
          const branchStrict = strict || hasTypeCheck

          const falseOpaqueReach =
            isExitOnly(branch) || alwaysExits(branch)
              ? REACH_EXCLUDED
              : REACH_UNGUARDED
          const thenState = emptyState()
          const nextState = emptyState()

          for (let i = 0; i <= OTHER; i++) {
            const r = curState[i]!
            if (r === REACH_EXCLUDED) continue
            const obs = i < OTHER ? observers[i]! : null
            thenState[i] = Math.min(
              r,
              evalReach(test, true, obs, REACH_EXPLICIT),
            ) as Reach
            nextState[i] = Math.min(
              r,
              evalReach(test, false, obs, falseOpaqueReach),
            ) as Reach
          }

          if (!isEmptyState(thenState)) {
            const afterBranch = checkStatements(
              getStatements(branch),
              thenState,
              branchStrict,
              broken,
            )
            if (afterBranch === null) return null
            mergeInto(fallthrough, afterBranch)
          }

          curState = nextState
          if (cur.alternate?.type === AST_NODE_TYPES.IfStatement) {
            cur = cur.alternate
          } else {
            terminalElse = cur.alternate
            cur = null
          }
        }

        if (terminalElse !== null && !isEmptyState(curState)) {
          const afterElse = checkStatements(
            getStatements(terminalElse),
            curState,
            strict || hasTypeCheck,
            broken,
          )
          if (afterElse === null) return null
          mergeInto(fallthrough, afterElse)
        } else if (terminalElse === null) {
          mergeInto(fallthrough, curState)
        }

        promoteIfMixed(fallthrough, state)

        return fallthrough
      }

      const checkSwitch = (
        stmt: TSESTree.SwitchStatement,
        state: ReadonlyArray<Reach>,
      ): ReadonlyArray<Reach> | null => {
        const idx = stmt.cases.findIndex((c) => c.test === null)
        const handledLabels = new Set<string>()
        const returnedLabels = new Set<string>()
        const brokenLabels = new Set<string>()
        let hasDynamicHandledCase = false
        let groupLabels: Array<string | null> = []
        let groupHasBreak = false

        const flushGroup = (exitsFunction: boolean): boolean => {
          let sawDynamic = false
          for (const label of groupLabels) {
            if (label === null) sawDynamic = true
            else {
              handledLabels.add(label)
              if (exitsFunction) returnedLabels.add(label)
            }
          }
          groupLabels = []
          groupHasBreak = false
          return sawDynamic
        }

        for (const c of stmt.cases) {
          if (c.test === null) {
            if (groupHasBreak) {
              for (const label of groupLabels) {
                if (label === null) hasDynamicHandledCase = true
                else brokenLabels.add(label)
              }
            }
            groupLabels = []
            groupHasBreak = false
            continue
          }
          groupLabels.push(ASTUtils.getStringIfConstant(c.test))
          if (
            !groupHasBreak &&
            hasMatch(c, keys, (n) => n.type === AST_NODE_TYPES.BreakStatement)
          ) {
            groupHasBreak = true
          }
          if (c.consequent.some((s) => alwaysExits(s))) {
            const exitsFunction =
              !groupHasBreak && c.consequent.some((s) => alwaysExits(s, false))
            if (flushGroup(exitsFunction)) hasDynamicHandledCase = true
          }
        }
        if (flushGroup(false)) hasDynamicHandledCase = true

        const allDataHandled = DATA_EVENTS.every((d) => handledLabels.has(d))
        const allDataReturned = DATA_EVENTS.every((d) => returnedLabels.has(d))
        let hasNonObserverBreakCase = false
        for (const label of handledLabels) {
          if (!observers.includes(label) && !returnedLabels.has(label)) {
            hasNonObserverBreakCase = true
            break
          }
        }
        if (!hasNonObserverBreakCase) {
          for (const label of brokenLabels) {
            if (!observers.includes(label)) {
              hasNonObserverBreakCase = true
              break
            }
          }
        }

        let defaultExitState: ReadonlyArray<Reach> | null = null
        if (idx !== -1 && !hasDynamicHandledCase) {
          const defaultState = emptyState()
          for (let i = 0; i < OTHER; i++) {
            defaultState[i] = handledLabels.has(observers[i]!)
              ? REACH_EXCLUDED
              : state[i]!
          }
          defaultState[OTHER] = allDataHandled ? REACH_EXCLUDED : state[OTHER]!

          if (!isEmptyState(defaultState)) {
            const fallback: Array<TSESTree.Statement> = []
            for (let i = idx; i < stmt.cases.length; i++) {
              const raw = stmt.cases[i]!.consequent
              const caseStmts =
                raw.length === 1 &&
                raw[0]?.type === AST_NODE_TYPES.BlockStatement
                  ? raw[0].body
                  : raw
              fallback.push(...caseStmts)
              if (caseStmts.some((s) => alwaysExits(s))) break
            }
            const broken = emptyState()
            const afterDefault = checkStatements(
              fallback,
              defaultState,
              true,
              broken,
            )
            if (afterDefault === null) return null
            mergeInto(broken, afterDefault)
            defaultExitState = broken
          } else {
            defaultExitState = defaultState
          }
        }

        const outState = emptyState()
        for (let i = 0; i < OTHER; i++) {
          const obs = observers[i]!
          outState[i] = returnedLabels.has(obs)
            ? REACH_EXCLUDED
            : !hasDynamicHandledCase && handledLabels.has(obs)
              ? state[i]! === REACH_EXCLUDED
                ? REACH_EXCLUDED
                : REACH_EXPLICIT
              : defaultExitState !== null
                ? brokenLabels.has(obs) && state[i]! !== REACH_EXCLUDED
                  ? (Math.max(defaultExitState[i]!, REACH_EXPLICIT) as Reach)
                  : defaultExitState[i]!
                : state[i]!
        }
        outState[OTHER] =
          hasDynamicHandledCase || hasNonObserverBreakCase
            ? state[OTHER]!
            : defaultExitState !== null
              ? defaultExitState[OTHER]!
              : allDataReturned
                ? REACH_EXCLUDED
                : state[OTHER]!

        promoteIfMixed(outState, state)
        return outState
      }

      const checkStatements = (
        stmts: ReadonlyArray<TSESTree.Statement>,
        initialState: ReadonlyArray<Reach>,
        strict: boolean,
        broken: Array<Reach> | null,
      ): ReadonlyArray<Reach> | null => {
        let state = initialState
        for (const stmt of stmts) {
          if (isEmptyState(state)) return emptyState()
          if (stmt.type === AST_NODE_TYPES.BlockStatement) {
            const next = checkStatements(stmt.body, state, strict, broken)
            if (next === null) return null
            state = next
            continue
          }
          if (stmt.type === AST_NODE_TYPES.BreakStatement) {
            if (broken !== null) mergeInto(broken, state)
            return emptyState()
          }
          if (isExitOrNever(stmt)) {
            if (alwaysExits(stmt)) return emptyState()
            continue
          }
          if (stmt.type === AST_NODE_TYPES.IfStatement) {
            const next = checkIfChain(stmt, state, strict, broken)
            if (next === null) return null
            state = next
            continue
          }
          if (
            stmt.type === AST_NODE_TYPES.SwitchStatement &&
            isTypeExpr(stmt.discriminant)
          ) {
            const next = checkSwitch(stmt, state)
            if (next === null) return null
            state = next
            continue
          }
          if (stmt.type === AST_NODE_TYPES.TryStatement) {
            const afterTry = checkStatements(
              stmt.block.body,
              state,
              strict,
              broken,
            )
            if (afterTry === null) return null
            const next = [...afterTry]
            if (stmt.handler !== null) {
              const afterCatch = checkStatements(
                stmt.handler.body.body,
                state,
                false,
                broken,
              )
              if (afterCatch === null) return null
              mergeInto(next, afterCatch)
            }
            if (stmt.finalizer !== null) {
              const afterFinally = checkStatements(
                stmt.finalizer.body,
                state,
                strict,
                broken,
              )
              if (afterFinally === null) return null
              for (let i = 0; i < next.length; i++) {
                next[i] = Math.min(next[i]!, afterFinally[i]!) as Reach
              }
            }
            promoteIfMixed(next, state)
            state = next
            continue
          }
          if (!strict || !hasUnguardedObserver(state)) {
            if (alwaysExits(stmt)) return emptyState()
            continue
          }
          if (stmt.type === AST_NODE_TYPES.VariableDeclaration) {
            if (
              stmt.declarations.every(
                (d) =>
                  d.init === null ||
                  isPureExpr(d.init) ||
                  delegatesEvent(d.init),
              )
            ) {
              continue
            }
            return null
          }
          if (
            stmt.type === AST_NODE_TYPES.ReturnStatement &&
            delegatesEvent(stmt)
          ) {
            return emptyState()
          }
          if (
            stmt.type === AST_NODE_TYPES.ExpressionStatement &&
            delegatesEvent(stmt)
          ) {
            continue
          }
          return null
        }
        return state
      }

      return (
        checkStatements(
          body,
          new Array<Reach>(OTHER + 1).fill(REACH_UNGUARDED),
          false,
          null,
        ) === null
      )
    }

    const isFilteredCallback = (
      fn: FunctionNode,
      cacheKind: CacheKind,
    ): boolean => {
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
        hasUnguardedCatchAll(fn, cacheKind, eventVars, typeVars, fn.body.body)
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
                (isFunctionNode(resolved) &&
                  !isFilteredCallback(resolved, cacheKind))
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
