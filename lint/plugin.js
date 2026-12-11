const wholeLineRange = (text, [start, end]) => {
  const lineStart = text.lastIndexOf('\n', start - 1) + 1
  const lineEnd = text.indexOf('\n', end)
  const before = text.slice(lineStart, start)
  const after = text.slice(end, lineEnd === -1 ? text.length : lineEnd)
  if (before.trim() || after.trim()) return [start - (before.length - before.trimEnd().length), end]
  return [lineStart, lineEnd === -1 ? text.length : lineEnd + 1]
}

const rel = (context) => (context.filename ?? context.getFilename()).replace(/\\/g, '/').replace(/^.*?\/(src|scripts)\//, '$1/')
const inSrc = (context) => rel(context).startsWith('src/')
const owned = (context, owners) => owners.some((o) => (o.endsWith('/') ? rel(context).startsWith(o) : rel(context) === o))

const scoped = (owners, visitors) => ({
  create(context) {
    if (!inSrc(context) || owned(context, owners)) return {}
    return visitors(context)
  },
})

const DATE_METHODS = /^(toLocale(Date|Time)?String|get(UTC)?(FullYear|Month|Date|Day|Hours|Minutes|Seconds)|set(UTC)?(FullYear|Month|Date|Hours|Minutes|Seconds))$/
const MS_CONSTANTS = new Set([60000, 3600000, 86400000])
const TIME_MSG = 'Date/time math and formatting live in src/time.ts (dateOf, today, addDays, addMinutes, minutesBetween, timeOf, dayOf, dayLabel). Add a helper there instead of doing it inline.'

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
    'time-owner': scoped(['src/time.ts'], (context) => ({
      CallExpression(node) {
        const c = node.callee
        if (c.type === 'MemberExpression' && !c.computed && DATE_METHODS.test(c.property.name)) context.report({ node, message: TIME_MSG })
      },
      Property(node) {
        if (!node.computed && (node.key.name ?? node.key.value) === 'timeZone') context.report({ node, message: TIME_MSG })
      },
      Literal(node) {
        if (MS_CONSTANTS.has(node.value)) context.report({ node, message: TIME_MSG })
      },
    })),
    'react-query-owner': scoped(['src/queries.ts'], (context) => ({
      ImportDeclaration(node) {
        if (node.source.value !== '@tanstack/react-query') return
        const allowed = rel(context) === 'src/main.tsx' && node.specifiers.every((s) => s.imported?.name === 'QueryClientProvider')
        if (!allowed) context.report({ node, message: 'React Query is only used inside src/queries.ts. Add a hook there (like useClubSchedules or useWeek) and import it.' })
      },
    })),
    'storage-owner': scoped([], (context) => ({
      Identifier(node) {
        if (node.name === 'localStorage' || node.name === 'sessionStorage') {
          context.report({ node, message: 'The frontend keeps no state in browser storage. Users, sessions and bookings live in the backend; add a route in server/main.ts and call it through src/api.ts.' })
        }
      },
    })),
    'use-controls': scoped(['src/controls.tsx'], (context) => ({
      JSXOpeningElement(node) {
        if (node.name.type === 'JSXIdentifier' && node.name.name === 'select') {
          context.report({ node, message: 'Use <Select> from ./controls so every dropdown has the same height, border and chevron.' })
        }
      },
    })),
    'phone-via-digits': scoped([], (context) => ({
      Literal(node) {
        if (node.regex && /\\D|\[\^0-9\]|\[\^\\d\]/.test(node.regex.pattern)) {
          context.report({ node, message: 'The frontend sends phone numbers as typed. The backend normalizes them with digits() in server/clubs/util.ts.' })
        }
      },
    })),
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
