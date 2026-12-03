export interface LegacyDoc {
  updateTime: string;
  fields: Record<string, unknown>;
}
export function plain(v: unknown): unknown;
export function docs(raw: unknown[]): Map<string, LegacyDoc>;
export function compare(
  before: Map<string, LegacyDoc>,
  now: Map<string, LegacyDoc>,
): { added: (LegacyDoc & { id: string })[]; changed: (LegacyDoc & { id: string })[]; gone: (LegacyDoc & { id: string })[] };
