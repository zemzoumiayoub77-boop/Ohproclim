/**
 * In-memory R2 bucket for tests (the subset used by the app).
 */
import type { Bucket } from '@/lib/server/media-store';

export class MemBucket implements Bucket {
  readonly files = new Map<string, { bytes: Uint8Array<ArrayBuffer>; contentType?: string; cacheControl?: string; uploaded: Date }>();
  now = Date.now();
  async get(key: string) {
    const f = this.files.get(key);
    if (!f) return null;
    return {
      body: new Blob([f.bytes]).stream(),
      arrayBuffer: async () => f.bytes.slice().buffer,
      httpMetadata: f.contentType ? { contentType: f.contentType } : {},
      size: f.bytes.byteLength,
    };
  }
  async put(key: string, value: ArrayBuffer | ArrayBufferView | ReadableStream, options?: { httpMetadata?: { contentType?: string; cacheControl?: string } }) {
    let bytes: Uint8Array<ArrayBuffer>;
    if (value instanceof ArrayBuffer) bytes = new Uint8Array(value);
    else {
      const view = value as ArrayBufferView;
      bytes = new Uint8Array(view.byteLength);
      bytes.set(new Uint8Array(view.buffer, view.byteOffset, view.byteLength));
    }
    this.files.set(key, { bytes, ...options?.httpMetadata, uploaded: new Date(this.now) });
  }
  async delete(keys: string | string[]) {
    for (const k of Array.isArray(keys) ? keys : [keys]) this.files.delete(k);
  }
  async list(o: { prefix?: string } = {}) {
    const objects = [...this.files].filter(([k]) => k.startsWith(o.prefix ?? '')).map(([key, f]) => ({ key, size: f.bytes.byteLength, uploaded: f.uploaded }));
    return { objects, truncated: false };
  }
}

