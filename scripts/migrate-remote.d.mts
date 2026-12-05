export function localMigrations(dir: string): string[];
export function appliedFromJson(output: string): string[];
export function pending(local: string[], applied: string[]): string[];
export function backupKey(d?: Date): string;
