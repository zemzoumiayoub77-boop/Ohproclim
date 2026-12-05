export function newVapidSecret(): Promise<{ secret: string; publicKey: string }>;
export function secretNames(output: string): string[];
