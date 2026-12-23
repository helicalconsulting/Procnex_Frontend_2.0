import { USE_MOCK } from '../config/mock';

function getApiBase(): string {
  if (typeof window !== 'undefined') {
    const host = window.location.hostname.toLowerCase();

    // Check if it's localhost or local network IP (192.168.x.x, 10.x.x.x, 172.16-31.x.x, 127.0.0.1)
    const isLocalOrLan =
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host.endsWith('.local') ||
      /^192\.168\.\d+\.\d+$/.test(host) ||
      /^10\.\d+\.\d+\.\d+$/.test(host) ||
      /^172\.(1[6-9]|2\d|3[0-1])\.\d+\.\d+$/.test(host);

    if (isLocalOrLan) {
      const envUrl = import.meta.env.VITE_API_URL;
      if (envUrl) {
        let url = envUrl.trim().replace(/\/+$/, '');
        return url.endsWith('/api') ? url : `${url}/api`;
      }
      return `${window.location.protocol}//${window.location.hostname}:3000/api`;
    }

    // Remote Procnex domains
    if (host.includes('test')) {
      return 'https://procnexapi-test.procnex.com/api';
    }
    if (host.includes('procnex.com')) {
      return 'https://procnexapi.procnex.com/api';
    }
  }

  let envUrl = import.meta.env.VITE_API_URL;
  let url = (envUrl || 'http://localhost:3000/api').trim().replace(/\/+$/, '');
  return url.endsWith('/api') ? url : `${url}/api`;
}

export const API_BASE = getApiBase();
const TOKEN_KEY = 'heliflow_token';
const CLIENT_INSTANCE_KEY = 'heliflow_client_instance_id';

export interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  message?: string;
  error?: string;
  code?: string;
}

export class ApiError extends Error {
  code?: string;
  status?: number;

  constructor(message: string, code?: string, status?: number) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
  }
}

type ApiRequestOptions = RequestInit & {
  timeoutMs?: number;
  cacheTtlMs?: number;
  // Optional: skip surgical cache bust for fire-and-forget mutations
  skipCacheBust?: boolean;
};

type CacheEntry = {
  expiresAt: number;
  value: unknown;
};

// Default GET caching (15 seconds) so repeated page visits and tab switches are instant (0ms)
const DEFAULT_GET_CACHE_TTL_MS = Number(import.meta.env.VITE_API_CACHE_TTL_MS || 15000);
const apiCache = new Map<string, CacheEntry>();
const inFlightRequests = new Map<string, Promise<unknown>>();

export function getClientInstanceId(): string {
  const existing = localStorage.getItem(CLIENT_INSTANCE_KEY);
  if (existing) return existing;

  const id =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  localStorage.setItem(CLIENT_INSTANCE_KEY, id);
  return id;
}

import { getTenantCompanyCode } from '../utils/tenantResolver';

export function authHeaders(extra?: Record<string, string>, targetPath?: string): HeadersInit {
  const isVendorContext =
    (targetPath && (targetPath.startsWith('/vendors') || targetPath.startsWith('/v/'))) ||
    (typeof window !== 'undefined' && (window.location.pathname.startsWith('/v/') || window.location.pathname.startsWith('/vendor')));

  const vendorToken = localStorage.getItem('heliflow_vendor_token');
  const userToken = localStorage.getItem(TOKEN_KEY);
  const token = isVendorContext
    ? (vendorToken || userToken)
    : (userToken || vendorToken);

  const companyCode = getTenantCompanyCode();
  const activeBranchId = typeof window !== 'undefined' ? localStorage.getItem('heliflow_active_branch_id') : null;
  return {
    'Content-Type': 'application/json',
    'X-Client-Instance-Id': getClientInstanceId(),
    ...(companyCode ? { 'X-Company-Code': companyCode } : {}),
    ...(activeBranchId ? { 'X-Branch-Id': activeBranchId } : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...extra,
  };
}

function methodOf(options: RequestInit): string {
  return String(options.method || 'GET').toUpperCase();
}

function buildCacheKey(path: string, options: RequestInit): string {
  const isVendorContext = path.startsWith('/vendors') || (typeof window !== 'undefined' && (window.location.pathname.startsWith('/v/') || window.location.pathname.startsWith('/vendor')));
  const token = isVendorContext
    ? (localStorage.getItem('heliflow_vendor_token') || localStorage.getItem(TOKEN_KEY) || '')
    : (localStorage.getItem(TOKEN_KEY) || localStorage.getItem('heliflow_vendor_token') || '');
  const companyCode = getTenantCompanyCode() || '';
  const activeBranchId = typeof window !== 'undefined' ? (localStorage.getItem('heliflow_active_branch_id') || '') : '';
  return [methodOf(options), path, token, companyCode, activeBranchId, getClientInstanceId()].join('|');
}

// FIX 3: Surgical bust — only invalidate GET entries for the mutated path.
// Old clearApiCache() wiped everything including unrelated endpoints and
// in-flight promises, causing every hook to re-fetch after any POST/PUT/DELETE.
function bustRelatedCache(mutatedPath: string): void {
  const basePath = mutatedPath.split('?')[0];
  const ancestors = [basePath];
  let current = basePath;
  while (current.includes('/')) {
    current = current.replace(/\/[^/]+$/, '');
    if (current && current !== '/admin' && current !== '/api' && current !== '/v1') {
      ancestors.push(current);
    } else {
      break;
    }
  }

  // Cross-invalidation for user/role mutations so counts update instantly
  if (basePath.startsWith('/admin/users') || basePath.startsWith('/admin/roles')) {
    ancestors.push('/admin/users', '/admin/roles');
  }

  // Cross-invalidation for vendor approvals/rejections so Vendors list updates instantly
  if (basePath.startsWith('/procurement/approve-vendor') || basePath.startsWith('/procurement/reject-vendor')) {
    ancestors.push('/vendors', '/procurement/vendor-approval-queue');
  }

  for (const key of apiCache.keys()) {
    const parts = key.split('|');
    if (parts[0] !== 'GET') continue;

    const requestPath = parts[1];
    const requestBase = requestPath.split('?')[0];

    if (ancestors.some((ancestor) =>
      requestBase === ancestor || requestBase.startsWith(`${ancestor}/`)
    )) {
      apiCache.delete(key);
    }
  }
  // Do NOT touch inFlightRequests — in-flight GETs should still resolve normally
}

export function invalidateApiCache(path: string): void {
  bustRelatedCache(path);
}

/** Clear ALL cached API responses — call on logout to prevent stale data across sessions */
export function clearAllApiCache(): void {
  apiCache.clear();
  inFlightRequests.clear();
}

export async function apiRequest<T>(
  path: string,
  options: ApiRequestOptions = {}
): Promise<T> {
  const { timeoutMs: requestTimeoutMs, cacheTtlMs, skipCacheBust, ...fetchOptions } = options;
  const method = methodOf(fetchOptions);
  const isGet = method === 'GET';
  const key = isGet ? buildCacheKey(path, fetchOptions) : '';
  const useCache = isGet && cacheTtlMs !== 0;
  const ttlMs = cacheTtlMs ?? DEFAULT_GET_CACHE_TTL_MS;

  if (isGet) {
    if (useCache && ttlMs > 0) {
      const cached = apiCache.get(key);
      if (cached && cached.expiresAt > Date.now()) {
        return cached.value as T;
      }
    }

    const pending = inFlightRequests.get(key);
    if (pending) {
      return pending as Promise<T>;
    }
  } else if (!skipCacheBust) {
    // FIX 3 applied: only bust cache entries related to this path
    bustRelatedCache(path);
  }

  const request = fetchApi<T>(path, fetchOptions, requestTimeoutMs)
    .then((result) => {
      if (useCache && ttlMs > 0) {
        apiCache.set(key, { expiresAt: Date.now() + ttlMs, value: result });
      }
      return result;
    })
    .finally(() => {
      if (isGet) inFlightRequests.delete(key);
    });

  if (isGet) inFlightRequests.set(key, request);
  return request;
}

async function fetchApi<T>(
  path: string,
  fetchOptions: RequestInit,
  requestTimeoutMs?: number
): Promise<T> {
  let res: Response;
  const timeoutMs = requestTimeoutMs ?? Number(import.meta.env.VITE_API_TIMEOUT_MS || 45000);
  const controller = new AbortController();
  const t = setTimeout(() => controller.abort(), timeoutMs);
  const isFormData = typeof FormData !== 'undefined' && fetchOptions.body instanceof FormData;
  const baseHeaders = authHeaders(undefined, path);
  if (isFormData) {
    delete baseHeaders['Content-Type'];
  }
  try {
    res = await fetch(`${API_BASE}${path}`, {
      ...fetchOptions,
      cache: 'no-store',
      credentials: 'include',
      signal: controller.signal,
      headers: {
        ...baseHeaders,
        ...(fetchOptions.headers as Record<string, string> | undefined),
      },
    });
  } catch (err) {
    clearTimeout(t);
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new ApiError(
        `Request timed out after ${timeoutMs}ms. Backend may be slow or unreachable. Please try again.`,
        'TIMEOUT'
      );
    }
    const isDev = Boolean(import.meta.env?.DEV);
    const devHint = isDev ? ' (Start the server: cd Heliflow_Client_Backend && npm run dev)' : '';
    throw new ApiError(
      `Cannot reach server at ${API_BASE}. Please check your connection or try again.${devHint}`,
      'NETWORK_ERROR'
    );
  } finally {
    clearTimeout(t);
  }

  let json: ApiResponse<T> & Record<string, unknown>;
  try {
    json = await res.json();
  } catch {
    json = {} as ApiResponse<T> & Record<string, unknown>;
  }

  // Auth endpoints return flat body (no wrapper)
  if (res.ok && json.user && json.token) {
    return json as T;
  }

  if (!res.ok) {
    const message =
      (json as ApiResponse).error ||
      (json as { message?: string }).message ||
      `Request failed (${res.status})`;
    throw new ApiError(message, (json as ApiResponse).code, res.status);
  }

  if (typeof json.success === 'boolean') {
    if (!json.success) {
      throw new ApiError(json.error || 'Request failed', json.code, res.status);
    }
    return (json.data !== undefined ? json.data : json) as T;
  }

  return json as T;
}

/** Log when a module has no backend API and mock is forced */
export function warnNoBackend(module: string): void {
  if (!USE_MOCK) {
    let name = 'Module';
    try {
      name = typeof module === 'string' ? module : String(module);
    } catch {
      name = 'Module';
    }
    console.warn(`[Heliflow] ${name}: no backend API — using local mock data`);
  }
}