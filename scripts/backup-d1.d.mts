export function splitSchema(sql: string): [string, string];
export function fixSequences(sql: string): string;
export function insertCounts(sql: string): Record<string, number>;
