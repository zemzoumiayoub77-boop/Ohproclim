export const RESTORE_TABLES: string[];
export interface SnapshotFile {
  format: 'ohproclim-backup';
  version: 1;
  createdAt: string;
  migrations?: string[];
  counts?: Record<string, number>;
  tables: Record<string, Record<string, unknown>[]>;
}
export function parseSnapshot(text: string): SnapshotFile;
export function sqlValue(v: unknown): string;
export function snapshotToSql(s: SnapshotFile): string;
export function missingMigrations(backup: string[] | undefined, target: string[]): string[];
