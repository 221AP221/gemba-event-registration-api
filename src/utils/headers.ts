/**
 * Express lowercases header names and returns `string | string[] |
 * undefined` depending on whether a header was repeated. Every header this
 * API reads (X-Admin-Key, X-Cancellation-Token, X-Participant-Email,
 * X-My-Email) is meant to be a single value, so this normalizes to "first
 * value, or undefined" in one place instead of repeating the ternary at
 * every call site.
 */
export function headerValue(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}
