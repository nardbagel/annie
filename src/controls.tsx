import type { ButtonHTMLAttributes, SelectHTMLAttributes } from 'react'

// One look for every toolbar control: same height, border, radius, text and chevron.
export const control = 'inline-flex h-10 items-center rounded-lg border border-stone-300 bg-white text-sm text-stone-900 disabled:text-stone-400'

export function Chevron() {
  return (
    <svg viewBox="0 0 16 16" className="pointer-events-none size-4 shrink-0 text-stone-500" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 6l4 4 4-4" />
    </svg>
  )
}

export function Select({ className = '', children, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <div className="relative">
      <select {...props} className={`${control} appearance-none pr-9 pl-3 ${className}`}>{children}</select>
      <span className="absolute inset-y-0 right-3 flex items-center"><Chevron /></span>
    </div>
  )
}

export function DropdownButton({ className = '', children, ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button {...props} className={`${control} gap-2 pr-3 pl-3 ${className}`}>
      {children}
      <Chevron />
    </button>
  )
}
