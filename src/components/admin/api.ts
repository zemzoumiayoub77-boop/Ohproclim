/**
 * Browser helpers for the admin API. Same-origin requests only; the Cloudflare
 * Access cookie is sent automatically by the browser.
 */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly fields: Record<string, string> = {},
  ) {
    super(message);
  }
}

const NETWORK = 'Connexion impossible. Vérifiez votre connexion Internet et réessayez.';

function toError(status: number, body: unknown): ApiError {
  const b = (body ?? {}) as { error?: unknown; fields?: unknown };
  const msg = typeof b.error === 'string' ? b.error : status === 401 ? 'Session expirée. Rechargez la page pour vous reconnecter.' : 'Une erreur est survenue. Réessayez.';
  return new ApiError(msg, status, (b.fields && typeof b.fields === 'object' ? b.fields : {}) as Record<string, string>);
}

export async function api<T>(method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', url: string, body?: unknown): Promise<T> {
  // POST/PUT/PATCH always send JSON (an empty object if no data): the server's
  // CSRF check refuses changes that are not JSON or file uploads.
  if (body === undefined && (method === 'POST' || method === 'PUT' || method === 'PATCH')) body = {};
  let res: Response;
  try {
    res = await fetch(url, {
      method,
      credentials: 'same-origin',
      headers: body === undefined ? {} : { 'content-type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  } catch {
    throw new ApiError(NETWORK, 0);
  }
  const data: unknown = await res.json().catch(() => null);
  if (!res.ok) throw toError(res.status, data);
  return data as T;
}

/** multipart upload with progress (fetch cannot report upload progress). */
export function uploadForm<T>(url: string, form: FormData, onProgress: (fraction: number) => void): Promise<T> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url);
    xhr.withCredentials = true;
    xhr.responseType = 'json';
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(e.loaded / e.total);
    };
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve(xhr.response as T) : reject(toError(xhr.status, xhr.response)));
    xhr.onerror = () => reject(new ApiError(NETWORK, 0));
    xhr.ontimeout = () => reject(new ApiError(NETWORK, 0));
    xhr.timeout = 120_000;
    xhr.send(form);
  });
}

/** POST that returns a file (e.g. a backup): saves it on the device. */
export async function downloadFile(url: string, body: unknown = {}): Promise<string> {
  let res: Response;
  try {
    res = await fetch(url, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  } catch {
    throw new ApiError(NETWORK, 0);
  }
  if (!res.ok) throw toError(res.status, await res.json().catch(() => null));
  const name = /filename="([^"]+)"/.exec(res.headers.get('content-disposition') ?? '')?.[1] ?? 'telechargement';
  const href = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = href;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 10_000);
  return name;
}
