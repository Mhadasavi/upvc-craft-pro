/**
 * Generic Business Core: Multi-Tenant Organization Roles & GST Integration Vault Service.
 */
export type { OrgRole, AuthUser, AuditEvent } from '../../types';

export {
  fetchGstIntegrationStatuses,
  saveGstIntegrationCredentials,
  disconnectGstIntegrationCredentials,
} from '../../services/gstVaultService';

export function canPerformBillingOperations(role?: string): boolean {
  return role === 'owner' || role === 'admin' || role === 'accountant';
}

export function canManageOrgSecrets(role?: string): boolean {
  return role === 'owner' || role === 'admin';
}

export function canViewCostAndMargins(role?: string): boolean {
  return role !== 'staff';
}
