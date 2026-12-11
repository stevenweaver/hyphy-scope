/**
 * Escape a value for interpolation into an HTML string.
 *
 * Result JSON is untrusted (it can be shared by other people), so any value taken from it that
 * is placed into markup built as a string must go through this function. Markup that comes from
 * constants stays as it is; only the interpolated values are escaped.
 */
export function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
