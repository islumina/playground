/** The player asked the system for less motion. Views drop what only decorates. */
export const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion:reduce)').matches
