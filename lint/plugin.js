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
