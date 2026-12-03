export const FORBIDDEN: [string, RegExp][];
export function devVarValues(text: string): { name: string; value: string }[];
export function scanDir(dir: string, values?: { name: string; value: string }[]): string[];
export function scanText(text: string, where: string, values?: { name: string; value: string }[]): string[];
export const PUBLIC_PAGES: string[];
