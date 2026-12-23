import { apiRequest } from '../api/client';

export interface RepnexColumnMeta {
  type?: string;
  role?: 'dimension' | 'metric' | 'date' | string;
  is_numeric?: boolean;
  is_date?: boolean;
  label?: string;
  [key: string]: unknown;
}

export interface RepnexTenantInfo {
  external_tenant_id?: string;
  org_id?: string;
  company_name?: string;
  connection_id?: string;
  database?: string;
  db_type?: string;
  tables_count?: number;
  [key: string]: unknown;
}

export interface RepnexQueryResult {
  type?: string;
  message?: string;
  rows?: Record<string, unknown>[] | null;
  columns?: string[] | null;
  rows_returned?: number | null;
  execution_time_ms?: number | null;
  total_latency_ms?: number | null;
  cached?: boolean;
  summary?: string | null;
  insights?: string | string[] | null;
  suggestions?: string[] | null;
  generated_sql?: string | null;
  sql?: string | null;
  col_meta?: Record<string, RepnexColumnMeta> | null;
  tenant?: RepnexTenantInfo | null;
  session_id?: string | null;
  error?: string | null;
  [key: string]: unknown;
}

export interface RepnexUsageSummary {
  queries?: number;
  error_count?: number;
  prompt_tokens?: number;
  completion_tokens?: number;
  total_tokens?: number;
  cost_usd?: number;
  avg_latency_ms?: number;
  last_query_at?: string | null;
}

export interface RepnexUsageUser {
  user_id?: string;
  email?: string;
  name?: string;
  role?: string;
  queries?: number;
  error_count?: number;
  total_tokens?: number;
  cost_usd?: number;
  avg_latency_ms?: number;
  last_query_at?: string | null;
}

export interface RepnexUsageResult {
  org_id?: string;
  external_tenant_id?: string;
  company_name?: string;
  database?: string;
  company_id?: string;
  days?: number;
  summary?: RepnexUsageSummary;
  total_queries?: number;
  total_tokens?: number;
  total_cost?: number;
  users?: RepnexUsageUser[];
  [key: string]: unknown;
}

export interface ChatMessage {
  id: string;
  sender: 'user' | 'repnex';
  text: string;
  question?: string;
  timestamp: string;
  status?: 'sending' | 'sent' | 'error';
  result?: RepnexQueryResult;
  animate?: boolean;
  savedState?: 'saved' | 'dismissed';
  feedback?: 'helpful' | 'partial' | 'not_helpful';
}

export const repnexService = {
  /**
   * Sends a natural-language analytics question to Procnex's backend /api/ai/query.
   * Tenant (companyId/tenantId) and user attribution are derived strictly from the server-side JWT.
   */
  async askQuery(
    question: string,
    sessionId?: string,
    options?: { refresh?: boolean }
  ): Promise<RepnexQueryResult> {
    return apiRequest<RepnexQueryResult>('/ai/query', {
      method: 'POST',
      timeoutMs: 60000,
      cacheTtlMs: 0,
      body: JSON.stringify({
        question,
        ...(sessionId ? { sessionId } : {}),
        ...(options?.refresh ? { refresh: true } : {}),
      }),
    });
  },

  /**
   * Fetches Repnex AI usage metrics for the logged-in user's company.
   */
  async getUsage(days = 30): Promise<RepnexUsageResult> {
    return apiRequest<RepnexUsageResult>(`/ai/usage?days=${encodeURIComponent(String(days))}`, {
      method: 'GET',
      cacheTtlMs: 0,
    });
  },

  /**
   * Admin-only: refresh/sync the company DB schema in Repnex.
   */
  async syncSchema(discover = false): Promise<{ tenantId?: string; schemaSynced?: boolean; tablesCount?: number }> {
    return apiRequest<{ tenantId?: string; schemaSynced?: boolean; tablesCount?: number }>('/ai/sync', {
      method: 'POST',
      body: JSON.stringify({ discover }),
    });
  },

  /**
   * Admin-only: manually sync/register the company tenant in Repnex.
   */
  async syncTenant(): Promise<{ companyId: string; orgId?: string; synced: boolean }> {
    return apiRequest<{ companyId: string; orgId?: string; synced: boolean }>('/ai/tenant/sync', {
      method: 'POST',
    });
  },
};
