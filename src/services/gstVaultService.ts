import { isSupabaseConfigured, supabase } from '../utils/supabaseClient';
import { createCorrelationId, reportOperationFailure } from '../lib/monitoring';

export interface GstIntegrationStatusRecord {
  id: string;
  orgId: string;
  gstin: string;
  integrationKind: 'eway_bill' | 'e_invoice';
  provider: 'sandbox' | 'cleartax' | 'mastersindia';
  environment: 'sandbox' | 'production';
  enabled: boolean;
  defaultDistanceKm: number;
  hasApiKey: boolean;
  hasClientId: boolean;
  hasClientSecret: boolean;
  hasNicUsername: boolean;
  hasNicPassword: boolean;
  credentialHint?: string;
  keyVersion: number;
  connectionStatus: 'disconnected' | 'configured' | 'verified' | 'error';
  lastConnectedAt?: string | null;
  lastErrorSummary?: string | null;
}

export async function fetchGstIntegrationStatuses(params: {
  orgId?: string;
  integrationKind?: 'eway_bill' | 'e_invoice';
}): Promise<{ ok: boolean; orgId?: string; configs: GstIntegrationStatusRecord[]; error?: string }> {
  if (!isSupabaseConfigured || !supabase) {
    return {
      ok: false,
      configs: [],
      error: 'Please sign in while online to view stored GST integration status.',
    };
  }
  const correlationId = createCorrelationId();
  const { data, error } = await supabase.functions.invoke('gst-integration-config', {
    headers: { 'x-correlation-id': correlationId },
    body: {
      action: 'status',
      orgId: params.orgId,
      integrationKind: params.integrationKind || 'eway_bill',
    },
  });
  if (error || !data?.ok) {
    const reported = reportOperationFailure({
      errorCode: 'API_REQUEST_FAILED',
      operation: 'gst_vault.fetch_statuses',
      error: new Error(data?.error || error?.message || 'Unable to load GST vault status'),
      severity: 'warning',
      correlationId,
    });
    return {
      ok: false,
      configs: [],
      error: `Unable to load GST integration status right now (Ref: ${reported.eventId}). Please check your connection.`,
    };
  }
  return {
    ok: true,
    orgId: data.orgId,
    configs: Array.isArray(data.configs) ? data.configs : [],
  };
}

export async function saveGstIntegrationCredentials(params: {
  orgId?: string;
  integrationKind?: 'eway_bill' | 'e_invoice';
  provider: 'sandbox' | 'cleartax' | 'mastersindia';
  environment: 'sandbox' | 'production';
  gstin?: string;
  enabled: boolean;
  defaultDistanceKm: number;
  credentials: {
    apiKey?: string;
    clientId?: string;
    clientSecret?: string;
    nicUsername?: string;
    nicPassword?: string;
  };
}): Promise<{ ok: boolean; config?: GstIntegrationStatusRecord; error?: string }> {
  if (!isSupabaseConfigured || !supabase) {
    return {
      ok: false,
      error: 'Please sign in while online to save GST integration credentials.',
    };
  }
  const correlationId = createCorrelationId();
  const { data, error } = await supabase.functions.invoke('gst-integration-config', {
    headers: { 'x-correlation-id': correlationId },
    body: {
      action: 'save',
      orgId: params.orgId,
      integrationKind: params.integrationKind || 'eway_bill',
      provider: params.provider,
      environment: params.environment,
      gstin: params.gstin || '',
      enabled: params.enabled,
      defaultDistanceKm: params.defaultDistanceKm,
      credentials: params.credentials,
    },
  });
  if (error || !data?.ok) {
    const reported = reportOperationFailure({
      errorCode: 'API_REQUEST_FAILED',
      operation: 'gst_vault.save_credentials',
      error: new Error(data?.error || error?.message || 'Failed saving encrypted GST credentials'),
      severity: 'warning',
      correlationId,
      metadata: { provider: params.provider, environment: params.environment },
    });
    return {
      ok: false,
      error: `Could not save GST integration credentials right now (Ref: ${reported.eventId}). Please verify your details and connection.`,
    };
  }
  return {
    ok: true,
    config: data.config,
  };
}

export async function disconnectGstIntegrationCredentials(params: {
  orgId?: string;
  integrationKind?: 'eway_bill' | 'e_invoice';
  provider: 'sandbox' | 'cleartax' | 'mastersindia';
  environment: 'sandbox' | 'production';
  gstin?: string;
  defaultDistanceKm?: number;
}): Promise<{ ok: boolean; config?: GstIntegrationStatusRecord; error?: string }> {
  if (!isSupabaseConfigured || !supabase) {
    return { ok: false, error: 'Please sign in while online to manage GST integration credentials.' };
  }
  const correlationId = createCorrelationId();
  const { data, error } = await supabase.functions.invoke('gst-integration-config', {
    headers: { 'x-correlation-id': correlationId },
    body: {
      action: 'disconnect',
      orgId: params.orgId,
      integrationKind: params.integrationKind || 'eway_bill',
      provider: params.provider,
      environment: params.environment,
      gstin: params.gstin || '',
      defaultDistanceKm: params.defaultDistanceKm || 25,
    },
  });
  if (error || !data?.ok) {
    const reported = reportOperationFailure({
      errorCode: 'API_REQUEST_FAILED',
      operation: 'gst_vault.disconnect',
      error: new Error(data?.error || error?.message || 'Failed clearing stored GST credentials'),
      severity: 'warning',
      correlationId,
    });
    return {
      ok: false,
      error: `Could not clear GST integration credentials right now (Ref: ${reported.eventId}).`,
    };
  }
  return { ok: true, config: data.config };
}
