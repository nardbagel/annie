const wholeLineRange = (text, [start, end]) => {
  const lineStart = text.lastIndexOf('\n', start - 1) + 1
  const lineEnd = text.indexOf('\n', end)
  const before = text.slice(lineStart, start)
  const after = text.slice(end, lineEnd === -1 ? text.length : lineEnd)
  if (before.trim() || after.trim()) return [start - (before.length - before.trimEnd().length), end]
  return [lineStart, lineEnd === -1 ? text.length : lineEnd + 1]
}

export default {
  meta: { name: 'annie' },
  rules: {
    'backend-only-fetch': {
      create(context) {
        const message = "Frontend calls go to our backend only: fetch(`/api/...`) from src/api.ts. Add the club call as a backend route in server/main.ts."
        const head = (arg) => {
          if (arg?.type === 'Literal' && typeof arg.value === 'string') return arg.value
          if (arg?.type === 'TemplateLiteral') return arg.quasis[0].value.cooked
          return null
        }
        const isFetch = (callee) =>
          (callee.type === 'Identifier' && callee.name === 'fetch') ||
          (callee.type === 'MemberExpression' && !callee.computed && callee.property.name === 'fetch')
        return {
          CallExpression(node) {
            if (!isFetch(node.callee)) return
            if (!head(node.arguments[0])?.startsWith('/api/')) context.report({ node, message })
          },
          NewExpression(node) {
            if (node.callee.type === 'Identifier' && ['WebSocket', 'EventSource', 'XMLHttpRequest'].includes(node.callee.name)) context.report({ node, message })
          },
        }
      },
    },
    'no-effect-member': {
      create(context) {
        const effects = new Set(['useEffect', 'useLayoutEffect', 'useInsertionEffect'])
        return {
          MemberExpression(node) {
            if (!node.computed && effects.has(node.property.name)) {
              context.report({ node, message: 'No effects. Derive during render, handle it in the event, use useSyncExternalStore, or put the fetch in a React Query hook in src/queries.ts.' })
            }
          },
        }
      },
    },
    'no-comments': {
      meta: { fixable: 'code' },
      create(context) {
        const text = context.sourceCode.text
        return {
          Program() {
            for (const c of context.sourceCode.getAllComments()) {
              context.report({
                loc: c.loc,
                message: 'No comments. Name things so the code says it, or encode the rule in types or tests.',
                fix: (fixer) => fixer.removeRange(wholeLineRange(text, c.range)),
              })
            }
          },
        }
      },
    },
  },
}
