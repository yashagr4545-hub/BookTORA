export type ClassValue = string | false | null | undefined | ClassValue[];

/** Join class names and drop falsy values. */
export function cn(...values: ClassValue[]): string {
  const result: string[] = [];
  for (const value of values) {
    if (!value) continue;
    if (Array.isArray(value)) {
      const nested = cn(...value);
      if (nested) result.push(nested);
    } else {
      result.push(value);
    }
  }
  return result.join(' ');
}

export default cn;
