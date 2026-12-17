import { isSupabaseConfigured, supabase } from '../utils/supabaseClient';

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
      error: 'Supabase authentication is required to manage encrypted server GST credentials.',
    };
  }
  const { data, error } = await supabase.functions.invoke('gst-integration-config', {
    body: {
      action: 'status',
      orgId: params.orgId,
      integrationKind: params.integrationKind || 'eway_bill',
    },
  });
  if (error || !data?.ok) {
    return {
      ok: false,
      configs: [],
      error: data?.error || error?.message || 'Unable to load GST integration vault status.',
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
      error: 'Encrypted server vault requires Supabase Cloud configuration.',
    };
  }
  const { data, error } = await supabase.functions.invoke('gst-integration-config', {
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
    return {
      ok: false,
      error: data?.error || error?.message || 'Failed saving encrypted GST credentials.',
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
    return { ok: false, error: 'Supabase Cloud configuration is required.' };
  }
  const { data, error } = await supabase.functions.invoke('gst-integration-config', {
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
    return {
      ok: false,
      error: data?.error || error?.message || 'Failed clearing stored GST credentials.',
    };
  }
  return { ok: true, config: data.config };
}
