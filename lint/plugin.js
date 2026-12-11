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
    'time-owner': scoped(['src/time.ts', 'src/clubs/'], (context) => ({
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
    'storage-owner': scoped(['src/booking.ts', 'src/profile.ts'], (context) => ({
      Identifier(node) {
        if (node.name === 'localStorage' || node.name === 'sessionStorage') {
          context.report({ node, message: 'Browser storage has two owners: src/booking.ts (bookings) and src/profile.ts (useProfile). Go through them; do not add new keys elsewhere.' })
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
    'phone-via-digits': scoped(['src/clubs/util.ts'], (context) => ({
      Literal(node) {
        if (node.regex && /\\D|\[\^0-9\]|\[\^\\d\]/.test(node.regex.pattern)) {
          context.report({ node, message: 'Normalize phone numbers with digits() from src/clubs/util.ts so every comparison uses the same form.' })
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
