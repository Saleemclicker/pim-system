/** Returns a user-facing error if `value` is not valid for the field definition, else null. "" (unset) is always valid. */
export function customFieldValueError(
  def: { label: string; type: string; options: string[] },
  value: string,
): string | null {
  const v = value.trim();
  if (v === "") return null;
  switch (def.type) {
    case "number":
      return /^-?\d+(\.\d+)?$/.test(v) ? null : `${def.label} must be a number`;
    case "boolean":
      return v === "yes" || v === "no" ? null : `${def.label} must be yes or no`;
    case "select":
      return def.options.includes(v) ? null : `${def.label} must be one of: ${def.options.join(", ")}`;
    default:
      return v.length <= 1000 ? null : `${def.label} must be at most 1000 characters`;
  }
}
