import React, { useState, useEffect, useRef } from 'react';
import {
  AppSettings,
  AuditEvent,
  BusinessProfile,
  Customer,
  EInvoiceApplicabilityMode,
  EInvoiceConfig,
  EInvoiceEnforcementPolicy,
  EInvoiceGenerationMode,
  EWayBillGspProvider,
  IndustryType,
  Invoice,
  InvoiceEditPolicy,
  OrgGstinRecord,
  OrgMemberRecord,
  OrgRole,
  Quotation,
  QuotationNumberFormat,
  MeasurementUnit,
  ProfileBrandOption,
  ProfileFoilColor,
  SubscriptionTier,
  TaxpayerScheme,
  WorkspaceMode,
} from '../../types';
import { DEFAULT_PROFILE_BRANDS } from '../../data/initialData';
import {
  canAccessFeature,
  FREE_TIER_QUOTATION_MONTHLY_LIMIT,
  getMonthlyAiLimit,
  SubscriptionHealth,
} from '../../utils/subscription';
import {
  Settings,
  Save,
  Check,
  Building,
  CreditCard,
  ShieldCheck,
  FileText,
  Receipt,
  Package,
  Users,
  Calendar,
  Sparkles,
  HelpCircle,
  Clock,
  Percent,
  Plus,
  Trash2,
  RefreshCw,
  Database,
  Download,
  RotateCcw,
  Sun,
  Moon,
  Upload,
  Camera,
  Printer,
  Languages,
  Truck,
  ExternalLink,
  QrCode,
  Zap,
  Wrench,
  Crown,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { useAuth } from '../../context/AuthContext';
import {
  formatQuotationNumber,
  getNextQuotationNumber,
  dateStringToIso,
  isoToDisplayDate,
  calculateValidUntilDate,
  getFinancialYearString,
  resolveEInvoiceConfig,
} from '../../utils/calculations';
import { exportDatabaseBackup, clearAllStorageData, setStoredWorkspaceMode } from '../../utils/storage';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { ErrorAlert } from '../common/ErrorAlert';
import { ThemeMode } from '../../utils/theme';
import { parseGstinStructure } from '../../utils/gstLookup';
import { sanitizePhoneInput, validateIndianMobile } from '../../utils/phoneValidation';
import { uploadOrEncodeProfileMedia } from '../../services/mediaStorageService';
import {
  dbAddOrgMemberByEmail,
  dbDeleteOrgGstin,
  dbFetchOrgGstins,
  dbFetchOrgMembers,
  dbSaveOrgGstin,
  dbUpdateOrgMember,
} from '../../services/supabaseService';
import {
  disconnectGstIntegrationCredentials,
  fetchGstIntegrationStatuses,
  GstIntegrationStatusRecord,
  saveGstIntegrationCredentials,
} from '../../services/gstVaultService';
import {
  getMonitoringConfig,
  isMonitoringTestModeEnabled,
  triggerControlledMonitoringTest,
} from '../../lib/monitoring';

type SettingsTab = 'quotation' | 'invoice' | 'product' | 'customer' | 'shop';

interface SettingsViewProps {
  orgId?: string;
  userId?: string;
  orgRole?: OrgRole;
  profile: BusinessProfile;
  appSettings: AppSettings;
  quotations: Quotation[];
  invoices: Invoice[];
  customers?: Customer[];
  auditLogs?: AuditEvent[];
  onUpdateProfile: (p: BusinessProfile) => void;
  onUpdateAppSettings: (s: AppSettings) => void;
  onRestoreBackup?: (jsonText: string, mode?: 'replace' | 'merge') => { success: boolean; error?: string };
  initialTab?: SettingsTab;
  theme?: ThemeMode;
  onSelectTheme?: (t: ThemeMode) => void;
  workspaceMode?: WorkspaceMode;
  onChangeWorkspaceMode?: (mode: WorkspaceMode) => void;
  subscriptionTier?: SubscriptionTier;
  subscriptionHealth?: SubscriptionHealth;
  quotesUsedThisMonth?: number;
  aiUsedThisMonth?: number;
  onRefreshPlan?: () => Promise<void>;
  onOpenBillingModal?: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  orgId,
  userId = '',
  orgRole = 'owner',
  profile,
  appSettings,
  quotations,
  invoices,
  customers,
  auditLogs = [],
  onUpdateProfile,
  onUpdateAppSettings,
  onRestoreBackup,
  initialTab = 'quotation',
  theme = 'light',
  onSelectTheme,
  workspaceMode = 'pro',
  onChangeWorkspaceMode,
  subscriptionTier = 'business',
  subscriptionHealth,
  quotesUsedThisMonth = 0,
  aiUsedThisMonth = 0,
  onRefreshPlan,
  onOpenBillingModal,
}) => {
  const [activeTab, setActiveTab] = useState<SettingsTab>(initialTab);
  const [profileData, setProfileData] = useState<BusinessProfile>(profile);
  const [settingsData, setSettingsData] = useState<AppSettings>(appSettings);
  const effectiveWorkspaceMode = settingsData.workspaceMode || workspaceMode || 'pro';
  const [isSaved, setIsSaved] = useState(false);
  const { language, setLanguage, t } = useLanguage();
  const { organizations, switchOrganization } = useAuth();
  const isProfileDirtyRef = useRef(false);
  const isSettingsDirtyRef = useRef(false);
  const profileDataRef = useRef<BusinessProfile>(profileData);
  profileDataRef.current = profileData;
  const [newBrandInput, setNewBrandInput] = useState('');
  const [newBrandFoil, setNewBrandFoil] = useState<ProfileFoilColor>('white');
  // Ephemeral credential fields (never hydrated from localStorage or settings JSONB; sent only to server vault)
  const [vaultApiKey, setVaultApiKey] = useState('');
  const [vaultClientId, setVaultClientId] = useState('');
  const [vaultClientSecret, setVaultClientSecret] = useState('');
  const [vaultNicUsername, setVaultNicUsername] = useState('');
  const [vaultNicPassword, setVaultNicPassword] = useState('');
  const [vaultStatuses, setVaultStatuses] = useState<GstIntegrationStatusRecord[]>([]);
  const [vaultBusy, setVaultBusy] = useState(false);
  const [vaultMsg, setVaultMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [orgMembers, setOrgMembers] = useState<OrgMemberRecord[]>([]);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<OrgRole>('staff');
  const [teamMsg, setTeamMsg] = useState<string | null>(null);
  const [orgGstins, setOrgGstins] = useState<OrgGstinRecord[]>([]);
  const [newBranchGstin, setNewBranchGstin] = useState('');
  const [newBranchTradeName, setNewBranchTradeName] = useState('');
  const [showAdvancedTeamSection, setShowAdvancedTeamSection] = useState(false);

  const loadVaultStatus = async () => {
    const res = await fetchGstIntegrationStatuses({ orgId, integrationKind: 'eway_bill' });
    if (res.ok) setVaultStatuses(res.configs);
  };

  const loadTeamAndBranches = async () => {
    if (!orgId) return;
    const [mems, gstins] = await Promise.all([dbFetchOrgMembers(orgId), dbFetchOrgGstins(orgId)]);
    setOrgMembers(mems);
    setOrgGstins(gstins);
  };

  useEffect(() => {
    if (activeTab === 'invoice') {
      void loadVaultStatus();
    } else if (activeTab === 'shop') {
      void loadTeamAndBranches();
    }
  }, [activeTab, orgId]);

  const configuredBrands: ProfileBrandOption[] =
    settingsData.product.profileBrands && settingsData.product.profileBrands.length > 0
      ? settingsData.product.profileBrands
      : DEFAULT_PROFILE_BRANDS;

  const handleAddBrandInSettings = () => {
    const trimmed = newBrandInput.trim();
    if (!trimmed) return;
    if (configuredBrands.some((b) => b.name.toLowerCase() === trimmed.toLowerCase())) {
      handleProductSettingChange('defaultProfileBrand', trimmed);
      setNewBrandInput('');
      return;
    }
    const created: ProfileBrandOption = {
      id: `brand-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: trimmed,
      series: '60mm Series',
      foilColor: newBrandFoil,
    };
    setSettingsData((prev) => ({
      ...prev,
      product: {
        ...prev.product,
        profileBrands: [...configuredBrands, created],
        defaultProfileBrand: created.name,
        defaultColorFoil: created.foilColor,
      },
    }));
    setNewBrandInput('');
  };

  useEffect(() => {
    if (initialTab) setActiveTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (!isProfileDirtyRef.current) {
      setProfileData(profile);
    }
  }, [profile]);

  useEffect(() => {
    if (!isSettingsDirtyRef.current) {
      setSettingsData(appSettings);
    }
  }, [appSettings]);

  const handleExportBackup = () => {
    const jsonStr = exportDatabaseBackup();
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `upvc_craft_pro_backup_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const restoreInputRef = useRef<HTMLInputElement | null>(null);
  const [restoreMode, setRestoreMode] = useState<'merge' | 'replace'>('merge');
  const [restoreFeedback, setRestoreFeedback] = useState<string | null>(null);
  const [showResetConfirm, setShowResetConfirm] = useState(false);

  const handleRestoreFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const content = String(ev.target?.result || '');
      if (onRestoreBackup) {
        const res = onRestoreBackup(content, restoreMode);
        setRestoreFeedback(
          res.success
            ? `Backup restored (${restoreMode} mode) successfully!`
            : res.error || 'Could not restore backup file.'
        );
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleResetData = () => {
    setShowResetConfirm(true);
  };

  const confirmResetData = () => {
    clearAllStorageData();
    window.location.reload();
  };

  // Test date picker state for quotation date exploration
  const [testDateIso, setTestDateIso] = useState<string>(() => {
    const today = new Date();
    return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  });

  const handleProfileChange = (field: keyof BusinessProfile, value: any) => {
    isProfileDirtyRef.current = true;
    setProfileData((prev) => {
      const next = { ...prev, [field]: value };
      profileDataRef.current = next;
      return next;
    });
  };

  const handleCompanyLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setRestoreFeedback('Logo file size exceeds 5MB limit. Please choose a smaller image.');
      return;
    }
    const res = await uploadOrEncodeProfileMedia({
      file,
      bucket: 'company-logos',
      userId,
      maxDimension: 480,
    });
    if (res.url) {
      const updated = { ...profileDataRef.current, companyLogoUrl: res.url };
      isProfileDirtyRef.current = false;
      profileDataRef.current = updated;
      setProfileData(updated);
      onUpdateProfile(updated);
    }
  };

  const handleRemoveCompanyLogo = () => {
    const updated = { ...profileDataRef.current, companyLogoUrl: undefined };
    isProfileDirtyRef.current = false;
    profileDataRef.current = updated;
    setProfileData(updated);
    onUpdateProfile(updated);
  };

  const handleUserAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setRestoreFeedback('Avatar file size exceeds 5MB limit. Please choose a smaller image.');
      return;
    }
    const res = await uploadOrEncodeProfileMedia({
      file,
      bucket: 'user-avatars',
      userId,
      maxDimension: 320,
    });
    if (res.url) {
      const updated = { ...profileDataRef.current, avatarUrl: res.url, logoUrl: res.url };
      isProfileDirtyRef.current = false;
      profileDataRef.current = updated;
      setProfileData(updated);
      onUpdateProfile(updated);
    }
  };

  const handleRemoveUserAvatar = () => {
    const updated = { ...profileDataRef.current, avatarUrl: undefined, logoUrl: undefined };
    isProfileDirtyRef.current = false;
    profileDataRef.current = updated;
    setProfileData(updated);
    onUpdateProfile(updated);
  };

  const handleQuotationSettingChange = (field: keyof AppSettings['quotation'], value: any) => {
    isSettingsDirtyRef.current = true;
    setSettingsData((prev) => ({
      ...prev,
      quotation: {
        ...prev.quotation,
        [field]: value,
      },
    }));
  };

  const handleInvoiceSettingChange = (field: keyof AppSettings['invoice'], value: any) => {
    isSettingsDirtyRef.current = true;
    setSettingsData((prev) => ({
      ...prev,
      invoice: {
        ...prev.invoice,
        [field]: value,
      },
    }));
  };

  const activeScheme: TaxpayerScheme =
    settingsData.invoice.taxpayerScheme || profileData.taxpayerScheme || 'regular';
  const activeEInvoiceConfig: EInvoiceConfig = resolveEInvoiceConfig(
    profileData,
    settingsData.invoice
  );

  const handleUpdateEInvoiceConfig = (patch: Partial<EInvoiceConfig>) => {
    const nextCfg: EInvoiceConfig = {
      ...activeEInvoiceConfig,
      ...patch,
    };
    const isEnabled = nextCfg.mode !== 'disabled';
    isSettingsDirtyRef.current = true;
    setSettingsData((prev) => ({
      ...prev,
      invoice: {
        ...prev.invoice,
        eInvoiceEnabled: isEnabled,
        eInvoiceConfig: nextCfg,
      },
    }));
    isProfileDirtyRef.current = true;
    setProfileData((prev) => {
      const next = {
        ...prev,
        eInvoiceEnabled: isEnabled,
        eInvoiceConfig: nextCfg,
      };
      profileDataRef.current = next;
      return next;
    });
  };

  const handleProductSettingChange = (field: keyof AppSettings['product'], value: any) => {
    isSettingsDirtyRef.current = true;
    setSettingsData((prev) => ({
      ...prev,
      product: {
        ...prev.product,
        [field]: value,
      },
    }));
  };

  const handleCustomerSettingChange = (field: keyof AppSettings['customer'], value: any) => {
    isSettingsDirtyRef.current = true;
    setSettingsData((prev) => ({
      ...prev,
      customer: {
        ...prev.customer,
        [field]: value,
      },
    }));
  };

  const handleSave = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    isProfileDirtyRef.current = false;
    isSettingsDirtyRef.current = false;
    onUpdateProfile(profileDataRef.current);
    onUpdateAppSettings(settingsData);
    setIsSaved(true);
    setTimeout(() => setIsSaved(false), 2500);
  };

  const handleCustomTemplateChange = (val: string) => {
    // If user enters an example like JS-26-27-100, auto-detect the prefix and starting sequence
    const trailingNum = val.match(/^(.*?)(\d+)$/);
    if (trailingNum && !/{SEQ/i.test(val)) {
      const detectedSeq = parseInt(trailingNum[2], 10);
      const prefixMatch = trailingNum[1].match(/^[A-Za-z0-9]+/);
      setSettingsData((prev) => ({
        ...prev,
        quotation: {
          ...prev.quotation,
          customTemplate: val,
          startingSequence: detectedSeq,
          prefix: prefixMatch ? prefixMatch[0] : prev.quotation.prefix,
        },
      }));
    } else {
      handleQuotationSettingChange('customTemplate', val);
    }
  };

  // Real-time sequential preview of the next quotation numbers based on selected settings and test date
  const testDate = new Date(testDateIso);
  const { fullFY, shortFY } = getFinancialYearString(testDate);
  const startSeq = settingsData.quotation.startingSequence || 100;
  const quotePreview1 = formatQuotationNumber(
    startSeq,
    settingsData.quotation.numberFormat,
    settingsData.quotation.prefix,
    settingsData.quotation.customTemplate,
    testDate
  );
  const quotePreview2 = formatQuotationNumber(
    startSeq + 1,
    settingsData.quotation.numberFormat,
    settingsData.quotation.prefix,
    settingsData.quotation.customTemplate,
    testDate
  );
  const quotePreview3 = formatQuotationNumber(
    startSeq + 2,
    settingsData.quotation.numberFormat,
    settingsData.quotation.prefix,
    settingsData.quotation.customTemplate,
    testDate
  );

  const testValidUntil = calculateValidUntilDate(
    isoToDisplayDate(testDateIso),
    settingsData.quotation.defaultValidityDays || 30
  );

  const navTabs = [
    {
      id: 'quotation' as SettingsTab,
      label: language === 'hi' ? 'कोटेशन सेटिंग्स' : 'Quotation Settings',
      icon: FileText,
      badge: language === 'hi' ? 'क्रमांकन एवं तिथियां' : 'Numbering & Dates',
    },
    {
      id: 'invoice' as SettingsTab,
      label: language === 'hi' ? 'इनवॉइस एवं जीएसटी' : 'Invoice & GST',
      icon: Receipt,
      badge: language === 'hi' ? '18% जीएसटी / HSN' : '18% GST / HSN',
    },
    {
      id: 'product' as SettingsTab,
      label: language === 'hi' ? 'उत्पाद एवं दरें' : 'Product & Rates',
      icon: Package,
      badge: language === 'hi' ? 'डिफ़ॉल्ट विनिर्देश' : 'Defaults & Specs',
    },
    {
      id: 'customer' as SettingsTab,
      label: language === 'hi' ? 'ग्राहक डिफ़ॉल्ट्स' : 'Customer Defaults',
      icon: Users,
      badge: language === 'hi' ? 'शहर एवं व्हाट्सएप' : 'City & WhatsApp',
    },
    {
      id: 'shop' as SettingsTab,
      label: language === 'hi' ? 'दुकान की पहचान' : 'Shop Identity',
      icon: Building,
      badge: language === 'hi' ? 'जीएसटी एवं बैंक' : 'GSTIN & Bank',
    },
  ];

  return (
    <div className="max-w-[1520px] w-full mx-auto p-6 flex flex-col gap-6">
      {/* Top Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Settings className="w-5 h-5 text-blue-600" />
            <h2 className="text-xl font-bold text-slate-900 tracking-tight">{t('settings.title')}</h2>
          </div>
          <p className="text-xs text-slate-500 font-medium mt-0.5">
            {language === 'hi'
              ? 'कोटेशन क्रमांकन, कैलेंडर तिथियां, इनवॉइस नियम, उत्पाद डिफ़ॉल्ट्स एवं दुकान विवरण कॉन्फ़िगर करें'
              : 'Configure quotation numbering schemes, calendar dates, invoice rules, product defaults, and shop details'}
          </p>
        </div>

        <button
          onClick={() => handleSave()}
          className="h-10 px-5 rounded-xl bg-blue-600 text-white font-bold text-xs flex items-center gap-1.5 hover:bg-blue-700 transition-colors shadow-md cursor-pointer"
          type="button"
        >
          {isSaved ? <Check className="w-4 h-4 stroke-[3]" /> : <Save className="w-4 h-4" />}
          <span>
            {isSaved
              ? (language === 'hi' ? 'सभी सेटिंग्स सहेजी गईं!' : 'All Settings Saved!')
              : (language === 'hi' ? 'बदलाव सहेजें' : 'Save Changes')}
          </span>
        </button>
      </div>

      {/* Navigation Sub-Tabs */}
      <div className="bg-white rounded-xl p-1.5 border border-slate-200 shadow-2xs flex flex-wrap gap-1.5">
        {navTabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex-1 min-w-[160px] py-2.5 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-2 transition-all cursor-pointer ${
                isActive
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'bg-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
              type="button"
            >
              <Icon className={`w-4 h-4 ${isActive ? 'text-white' : 'text-slate-500'}`} />
              <div className="flex flex-col text-left">
                <span>{tab.label}</span>
                <span className={`text-[10px] font-normal leading-tight ${isActive ? 'text-blue-100' : 'text-slate-400'}`}>
                  {tab.badge}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Sub-view Content */}
      <div className="text-xs">
        {/* ========================================================= */}
        {/* VIEW 1: QUOTATION SETTINGS */}
        {/* ========================================================= */}
        {activeTab === 'quotation' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Numbering Format Config */}
            <div className="bg-white rounded-xl p-5 border border-slate-200 shadow-xs flex flex-col gap-5">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center font-bold">
                    #
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">Quotation Numbering Format</h3>
                    <p className="text-[11px] text-slate-500">Choose predefined sequential patterns or design your own</p>
                  </div>
                </div>
              </div>

              {/* Predefined Format Options */}
              <div className="flex flex-col gap-2.5">
                <label className="font-bold text-slate-800">Select Number Format Style</label>

                {/* Option 1: Calendar Year */}
                <label
                  className={`p-3 rounded-xl border flex items-center justify-between cursor-pointer transition-all ${
                    settingsData.quotation.numberFormat === 'calendar-year'
                      ? 'border-blue-600 bg-blue-50/50 shadow-2xs ring-1 ring-blue-600'
                      : 'border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <input
                      type="radio"
                      name="quoteFormat"
                      checked={settingsData.quotation.numberFormat === 'calendar-year'}
                      onChange={() => handleQuotationSettingChange('numberFormat', 'calendar-year')}
                      className="text-blue-600 focus:ring-blue-500"
                    />
                    <div>
                      <div className="font-bold text-slate-900 flex items-center gap-2">
                        <span>Calendar Year (Current)</span>
                        <span className="font-mono text-xs px-2 py-0.5 rounded bg-blue-100 text-blue-800 font-bold">
                          {settingsData.quotation.prefix}-{new Date().getFullYear()}-1049
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Prefix + Full 4-digit Year + Serial Number (e.g., QUO-2026-1049)
                      </p>
                    </div>
                  </div>
                </label>

                {/* Option 2: Short Financial Year */}
                <label
                  className={`p-3 rounded-xl border flex items-center justify-between cursor-pointer transition-all ${
                    settingsData.quotation.numberFormat === 'short-fy'
                      ? 'border-blue-600 bg-blue-50/50 shadow-2xs ring-1 ring-blue-600'
                      : 'border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <input
                      type="radio"
                      name="quoteFormat"
                      checked={settingsData.quotation.numberFormat === 'short-fy'}
                      onChange={() => handleQuotationSettingChange('numberFormat', 'short-fy')}
                      className="text-blue-600 focus:ring-blue-500"
                    />
                    <div>
                      <div className="font-bold text-slate-900 flex items-center gap-2">
                        <span>Indian Short FY</span>
                        <span className="font-mono text-xs px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold">
                          {settingsData.quotation.prefix}-{shortFY}-1049
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Prefix + 2-digit FY (April-March) + Serial (e.g., QUO-25-26-1049 or QUO-26-27-1049)
                      </p>
                    </div>
                  </div>
                </label>

                {/* Option 3: Full Financial Year */}
                <label
                  className={`p-3 rounded-xl border flex items-center justify-between cursor-pointer transition-all ${
                    settingsData.quotation.numberFormat === 'full-fy'
                      ? 'border-blue-600 bg-blue-50/50 shadow-2xs ring-1 ring-blue-600'
                      : 'border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <input
                      type="radio"
                      name="quoteFormat"
                      checked={settingsData.quotation.numberFormat === 'full-fy'}
                      onChange={() => handleQuotationSettingChange('numberFormat', 'full-fy')}
                      className="text-blue-600 focus:ring-blue-500"
                    />
                    <div>
                      <div className="font-bold text-slate-900 flex items-center gap-2">
                        <span>Indian Full FY</span>
                        <span className="font-mono text-xs px-2 py-0.5 rounded bg-purple-100 text-purple-800 font-bold">
                          {settingsData.quotation.prefix}-{fullFY}-1049
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Prefix + Full 4-digit FY + Serial (e.g., QUO-2025-26-1049 or QUO-2026-27-1049)
                      </p>
                    </div>
                  </div>
                </label>

                {/* Option 4: Custom Pattern */}
                <label
                  className={`p-3 rounded-xl border flex flex-col gap-2.5 cursor-pointer transition-all ${
                    settingsData.quotation.numberFormat === 'custom'
                      ? 'border-blue-600 bg-blue-50/50 shadow-2xs ring-1 ring-blue-600'
                      : 'border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <input
                      type="radio"
                      name="quoteFormat"
                      checked={settingsData.quotation.numberFormat === 'custom'}
                      onChange={() => handleQuotationSettingChange('numberFormat', 'custom')}
                      className="text-blue-600 focus:ring-blue-500"
                    />
                    <div>
                      <div className="font-bold text-slate-900 flex items-center gap-2">
                        <span>Custom Format (User Defined)</span>
                        <span className="font-mono text-xs px-2 py-0.5 rounded bg-amber-100 text-amber-900 font-bold">
                          Custom Template
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Define your own company-specific pattern using tags like &#123;PREFIX&#125;, &#123;FY&#125;, &#123;SEQ&#125;
                      </p>
                    </div>
                  </div>

                  {settingsData.quotation.numberFormat === 'custom' && (
                    <div className="pt-2 pl-7 border-t border-slate-200/80 flex flex-col gap-2">
                      <label className="font-bold text-slate-800 text-[11px]">Template String</label>
                      <input
                        type="text"
                        value={settingsData.quotation.customTemplate}
                        onChange={(e) => handleCustomTemplateChange(e.target.value)}
                        placeholder="e.g. JS-26-27-100 or {PREFIX}-{FY_SHORT}-{SEQ:3}"
                        className="w-full h-8 px-2.5 rounded-lg border border-slate-300 font-mono text-xs font-bold text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                      <div className="text-[10px] text-slate-500 flex flex-wrap gap-1.5">
                        <span className="bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200">&#123;PREFIX&#125;</span>
                        <span className="bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200">&#123;YYYY&#125;</span>
                        <span className="bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200">&#123;FY&#125; (2025-26)</span>
                        <span className="bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200">&#123;FY_SHORT&#125; (25-26)</span>
                        <span className="bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200">&#123;SEQ&#125;</span>
                        <span className="bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200">&#123;SEQ:3&#125; (100)</span>
                      </div>
                      <p className="text-[10px] text-emerald-700 bg-emerald-50 p-2 rounded border border-emerald-200 font-medium">
                        💡 <strong>Smart Sequential Detection:</strong> Typing an example like <code className="font-bold bg-white px-1 py-0.5 rounded">JS-26-27-100</code> automatically sets the prefix to <strong>JS</strong> and starting sequence to <strong>100</strong>. Each new quote advances sequentially (100 → 101 → 102).
                      </p>
                    </div>
                  )}
                </label>
              </div>

              {/* Prefix and Starting Sequence */}
              <div className="grid grid-cols-2 gap-3 pt-2">
                <div>
                  <label className="font-bold text-slate-800 block mb-1">Quotation Prefix</label>
                  <input
                    type="text"
                    value={settingsData.quotation.prefix}
                    onChange={(e) => handleQuotationSettingChange('prefix', e.target.value.toUpperCase())}
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 font-mono font-bold text-slate-900 uppercase focus:outline-none focus:ring-2 focus:ring-blue-600"
                    placeholder="QUO"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-800 block mb-1">Starting Sequence #</label>
                  <input
                    type="number"
                    value={settingsData.quotation.startingSequence}
                    onChange={(e) => handleQuotationSettingChange('startingSequence', parseInt(e.target.value, 10) || 1)}
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 font-mono font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    placeholder="100"
                  />
                </div>
              </div>

              {/* Live Sequential Progression Preview Box */}
              <div className="p-3.5 rounded-xl bg-slate-900 text-white flex flex-col gap-2 shadow-md">
                <div className="flex items-center justify-between text-[11px] text-slate-400">
                  <span className="flex items-center gap-1.5 font-semibold uppercase tracking-wider text-amber-300">
                    <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                    Sequential Auto-Increment Preview
                  </span>
                  <span className="text-[10px] text-emerald-400 font-mono flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
                    Database Isolated Series
                  </span>
                </div>
                
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <div className="flex items-center gap-1.5 bg-slate-800/90 border border-slate-700/80 px-2.5 py-1.5 rounded-lg">
                    <span className="text-[10px] text-slate-400 uppercase font-semibold">1st Quote:</span>
                    <span className="font-mono text-sm font-bold text-blue-400">{quotePreview1}</span>
                  </div>
                  <span className="text-slate-500 font-bold">&rarr;</span>
                  <div className="flex items-center gap-1.5 bg-slate-800/90 border border-slate-700/80 px-2.5 py-1.5 rounded-lg">
                    <span className="text-[10px] text-slate-400 uppercase font-semibold">2nd Quote:</span>
                    <span className="font-mono text-sm font-bold text-emerald-400">{quotePreview2}</span>
                  </div>
                  <span className="text-slate-500 font-bold">&rarr;</span>
                  <div className="flex items-center gap-1.5 bg-slate-800/90 border border-slate-700/80 px-2.5 py-1.5 rounded-lg">
                    <span className="text-[10px] text-slate-400 uppercase font-semibold">3rd Quote:</span>
                    <span className="font-mono text-sm font-bold text-amber-400">{quotePreview3}</span>
                  </div>
                </div>

                <div className="text-[11px] text-slate-400 leading-relaxed border-t border-slate-800 pt-1.5">
                  Every time you hit <span className="text-white font-semibold">"Save Quote"</span>, the next quotation created automatically receives the incremented number without duplicate conflicts.
                </div>
              </div>
            </div>

            {/* Quotation Dates & Calendar Configuration */}
            <div className="flex flex-col gap-6">
              {/* Date & Validity Picker Section */}
              <div className="bg-white rounded-xl p-5 border border-slate-200 shadow-xs flex flex-col gap-4">
                <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center font-bold">
                      <Calendar className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">Quotation Date &amp; Validity</h3>
                      <p className="text-[11px] text-slate-500">Pick any date with calendar popup and configure validity days</p>
                    </div>
                  </div>
                </div>

                <div className="flex flex-col gap-3.5">
                  {/* Calendar Date Exploration */}
                  <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-col gap-2.5">
                    <div className="flex items-center justify-between">
                      <label className="font-bold text-slate-800 flex items-center gap-1.5">
                        <Calendar className="w-3.5 h-3.5 text-blue-600" />
                        <span>Interactive Calendar Date Picker</span>
                      </label>
                      <span className="text-[11px] font-mono text-slate-500">Click to open calendar</span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="text-[10px] uppercase font-bold text-slate-500 block mb-1">
                          Select Date (Calendar View)
                        </label>
                        <input
                          type="date"
                          value={testDateIso}
                          onChange={(e) => setTestDateIso(e.target.value)}
                          className="w-full h-10 px-3 rounded-lg border border-slate-300 font-mono text-xs font-bold text-slate-900 bg-white shadow-2xs focus:outline-none focus:ring-2 focus:ring-blue-600 cursor-pointer"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] uppercase font-bold text-slate-500 block mb-1">
                          Formatted Display
                        </label>
                        <div className="h-10 px-3 rounded-lg border border-slate-200 bg-white flex items-center font-bold text-slate-800 text-xs">
                          {isoToDisplayDate(testDateIso)}
                        </div>
                      </div>
                    </div>

                    {/* Quick Preset Buttons */}
                    <div className="flex items-center gap-2 pt-1">
                      <span className="text-[10px] text-slate-400 font-medium">Quick Dates:</span>
                      <button
                        type="button"
                        onClick={() => {
                          const today = new Date();
                          setTestDateIso(`${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`);
                        }}
                        className="px-2 py-0.5 rounded bg-white hover:bg-slate-200 border border-slate-200 text-[10px] font-bold text-slate-700 cursor-pointer"
                      >
                        Today
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const yesterday = new Date(Date.now() - 86400000);
                          setTestDateIso(`${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, '0')}-${String(yesterday.getDate()).padStart(2, '0')}`);
                        }}
                        className="px-2 py-0.5 rounded bg-white hover:bg-slate-200 border border-slate-200 text-[10px] font-bold text-slate-700 cursor-pointer"
                      >
                        Yesterday
                      </button>
                    </div>
                  </div>

                  {/* Validity Period in Days */}
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="font-bold text-slate-800 block mb-1 flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5 text-slate-500" />
                        <span>Default Validity (Days)</span>
                      </label>
                      <select
                        value={settingsData.quotation.defaultValidityDays}
                        onChange={(e) => handleQuotationSettingChange('defaultValidityDays', parseInt(e.target.value, 10))}
                        className="w-full h-9 px-3 rounded-lg border border-slate-300 font-bold text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                      >
                        <option value={15}>15 Days</option>
                        <option value={30}>30 Days (Standard)</option>
                        <option value={45}>45 Days</option>
                        <option value={60}>60 Days</option>
                        <option value={90}>90 Days</option>
                      </select>
                    </div>

                    <div>
                      <label className="font-bold text-slate-800 block mb-1">Calculated Valid Until</label>
                      <div className="h-9 px-3 rounded-lg border border-slate-200 bg-emerald-50/70 text-emerald-900 font-bold flex items-center">
                        {testValidUntil}
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="font-bold text-slate-800 block mb-1">Default Delivery Timeline</label>
                    <input
                      type="text"
                      value={settingsData.quotation.defaultDeliveryTimeline}
                      onChange={(e) => handleQuotationSettingChange('defaultDeliveryTimeline', e.target.value)}
                      className="w-full h-9 px-3 rounded-lg border border-slate-300 text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>

                  <div>
                    <label className="font-bold text-slate-800 block mb-1">Default Payment Milestone Terms</label>
                    <input
                      type="text"
                      value={settingsData.quotation.defaultPaymentTerms}
                      onChange={(e) => handleQuotationSettingChange('defaultPaymentTerms', e.target.value)}
                      className="w-full h-9 px-3 rounded-lg border border-slate-300 text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>

                  <div>
                    <label className="font-bold text-slate-800 block mb-1 flex items-center gap-1.5">
                      <Printer className="w-3.5 h-3.5 text-blue-600" />
                      <span>Default Print Template</span>
                    </label>
                    <select
                      value={settingsData.quotation.defaultTemplate || 'architectural'}
                      onChange={(e) => handleQuotationSettingChange('defaultTemplate', e.target.value)}
                      className="w-full h-9 px-3 rounded-lg border border-slate-300 font-bold text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                    >
                      <option value="architectural">📐 Architectural CAD Specification (Vector Elevations &amp; Dimensions)</option>
                      <option value="compact">📋 Executive B2B Schedule (Dense Table for Contractors &amp; BOQs)</option>
                      <option value="builder_boq">📐 Builder / Architect BOQ Schedule (Landscape HSN/UQC/GST Table)</option>
                      <option value="premium">✨ Luxury Client Proposal (Navy &amp; Gold Presentation with Badges)</option>
                      <option value="workshop">🔨 Workshop Fabrication &amp; Site Slip (Cutting Specs &amp; Zero Pricing)</option>
                    </select>
                  </div>

                  {/* Maker-Checker Approval Toggle */}
                  <label className="sm:col-span-2 flex items-start gap-2.5 p-3 rounded-xl bg-amber-50/70 border border-amber-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(settingsData.quotation.requireApprovalForStaffQuotes)}
                      onChange={(e) =>
                        handleQuotationSettingChange('requireApprovalForStaffQuotes', e.target.checked)
                      }
                      className="mt-0.5 w-4 h-4 rounded accent-amber-600"
                    />
                    <div className="text-xs">
                      <div className="font-bold text-amber-950">
                        Maker-Checker: Require Owner/Admin approval before staff can share/send quotations
                      </div>
                      <div className="text-[11px] text-amber-800 mt-0.5">
                        When enabled, quotations saved by staff enter Pending Approval status and cannot be shared via WhatsApp or Client Portal until an Owner or Admin clicks Approve Quote.
                      </div>
                    </div>
                  </label>
                </div>
              </div>

              {/* Warranty & Terms Clauses */}
              <div className="bg-white rounded-xl p-5 border border-slate-200 shadow-xs flex flex-col gap-3">
                <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-blue-600" />
                    <h3 className="text-sm font-bold text-slate-900">Standard Warranty &amp; Site Clauses</h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const newTerms = [...profileData.termsAndConditions, 'New warranty or scope clause'];
                      handleProfileChange('termsAndConditions', newTerms);
                    }}
                    className="h-7 px-2.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 font-bold text-[11px] flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Clause</span>
                  </button>
                </div>

                <div className="space-y-2">
                  {profileData.termsAndConditions.map((term, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <span className="font-mono text-slate-400 font-bold w-4 shrink-0">{idx + 1}.</span>
                      <input
                        type="text"
                        className="flex-1 h-8 px-2.5 rounded border border-slate-300 text-xs text-slate-800 focus:outline-none focus:ring-1 focus:ring-blue-600"
                        value={term}
                        onChange={(e) => {
                          const newTerms = [...profileData.termsAndConditions];
                          newTerms[idx] = e.target.value;
                          handleProfileChange('termsAndConditions', newTerms);
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const newTerms = profileData.termsAndConditions.filter((_, i) => i !== idx);
                          handleProfileChange('termsAndConditions', newTerms);
                        }}
                        className="w-7 h-7 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 flex items-center justify-center cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Local Database & Persistent Storage Card */}
            <div className="col-span-full bg-white rounded-xl p-5 border border-slate-200 shadow-xs flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center font-bold">
                    <Database className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">Database &amp; Persistent Offline Storage</h3>
                    <p className="text-[11px] text-slate-500">Quotations, invoices, custom templates, and sequence counters survive browser refreshes</p>
                  </div>
                </div>
                <span className="flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                  <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
                  Persistent Database Active
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-center">
                  <div className="text-xl font-bold font-mono text-slate-900">{quotations.length}</div>
                  <div className="text-[10px] text-slate-500 font-semibold uppercase">Quotations in Database</div>
                </div>
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-center">
                  <div className="text-xl font-bold font-mono text-slate-900">{invoices.length}</div>
                  <div className="text-[10px] text-slate-500 font-semibold uppercase">Invoices in Database</div>
                </div>
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-center">
                  <div className="text-xl font-bold font-mono text-slate-900">{customers ? customers.length : '10+'}</div>
                  <div className="text-[10px] text-slate-500 font-semibold uppercase">Customers in Database</div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
                <p className="text-[11px] text-slate-500 max-w-lg">
                  Every quote you save is automatically indexed. When you create your next quotation, the system increments the sequence without duplicate collision.
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={restoreInputRef}
                    type="file"
                    accept=".json,application/json"
                    className="hidden"
                    onChange={handleRestoreFileChange}
                  />
                  <button
                    type="button"
                    onClick={handleExportBackup}
                    className="h-8 px-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-bold text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 text-blue-600" />
                    <span>Export Backup (JSON)</span>
                  </button>
                  {onRestoreBackup && (
                    <>
                      <select
                        aria-label="Backup restore mode"
                        value={restoreMode}
                        onChange={(e) => setRestoreMode(e.target.value as 'merge' | 'replace')}
                        className="h-8 px-2 rounded-lg border border-slate-300 bg-white text-slate-800 text-xs font-semibold"
                      >
                        <option value="merge">Merge (Safe)</option>
                        <option value="replace">Replace All</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => restoreInputRef.current?.click()}
                        className="h-8 px-3 rounded-lg border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 font-bold text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <Upload className="w-3.5 h-3.5 text-emerald-700" />
                        <span>Restore Backup (JSON)</span>
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={handleResetData}
                    className="h-8 px-3 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset to Demo Data</span>
                  </button>
                </div>
                {restoreFeedback && (
                  <p className="w-full text-xs font-semibold text-blue-700 mt-1">{restoreFeedback}</p>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ========================================================= */}
        {/* VIEW 2: INVOICE & GST SETTINGS */}
        {/* ========================================================= */}
        {activeTab === 'invoice' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white rounded-xl p-5 border border-slate-200 shadow-xs flex flex-col gap-4">
              <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
                <Receipt className="w-4 h-4 text-emerald-700" />
                <h3 className="text-sm font-bold text-slate-900">Tax Invoice Numbering &amp; Defaults</h3>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-800 block mb-1">Invoice Prefix</label>
                  <input
                    type="text"
                    value={settingsData.invoice.prefix}
                    onChange={(e) => handleInvoiceSettingChange('prefix', e.target.value.toUpperCase())}
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 font-mono font-bold text-slate-900 uppercase focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-800 block mb-1">Next Sequence #</label>
                  <input
                    type="number"
                    value={settingsData.invoice.startingSequence}
                    onChange={(e) => handleInvoiceSettingChange('startingSequence', parseInt(e.target.value, 10) || 1)}
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 font-mono font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-800 block mb-1 flex items-center gap-1">
                    <Percent className="w-3.5 h-3.5 text-slate-500" />
                    <span>Default GST Rate (%)</span>
                  </label>
                  <input
                    type="number"
                    value={settingsData.invoice.defaultGstRate}
                    onChange={(e) => handleInvoiceSettingChange('defaultGstRate', parseFloat(e.target.value) || 18)}
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 font-mono font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-800 block mb-1">Default HSN / SAC Code</label>
                  <input
                    type="text"
                    value={settingsData.invoice.hsnCode}
                    onChange={(e) => handleInvoiceSettingChange('hsnCode', e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 font-mono font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="font-bold text-slate-800 block mb-1 text-[11px]">Credit Note Prefix</label>
                  <input
                    type="text"
                    value={settingsData.invoice.creditNotePrefix || 'CN'}
                    onChange={(e) => handleInvoiceSettingChange('creditNotePrefix', e.target.value.toUpperCase())}
                    className="w-full h-8 px-2.5 rounded-lg border border-slate-300 font-mono font-bold text-slate-900 uppercase text-xs"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-800 block mb-1 text-[11px]">Debit Note Prefix</label>
                  <input
                    type="text"
                    value={settingsData.invoice.debitNotePrefix || 'DN'}
                    onChange={(e) => handleInvoiceSettingChange('debitNotePrefix', e.target.value.toUpperCase())}
                    className="w-full h-8 px-2.5 rounded-lg border border-slate-300 font-mono font-bold text-slate-900 uppercase text-xs"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-800 block mb-1 text-[11px]">Note Start Seq #</label>
                  <input
                    type="number"
                    min="1"
                    value={settingsData.invoice.startingNoteSequence ?? 1}
                    onChange={(e) => handleInvoiceSettingChange('startingNoteSequence', parseInt(e.target.value, 10) || 1)}
                    className="w-full h-8 px-2.5 rounded-lg border border-slate-300 font-mono font-bold text-slate-900 text-xs"
                  />
                </div>
              </div>

              <div className="flex flex-col gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="font-bold text-slate-800 block mb-1 text-xs">Shop GST Taxpayer Scheme</label>
                    <select
                      value={activeScheme}
                      onChange={(e) => {
                        const val = e.target.value as TaxpayerScheme;
                        handleInvoiceSettingChange('taxpayerScheme', val);
                        handleProfileChange('taxpayerScheme', val);
                      }}
                      className="w-full h-9 px-2.5 rounded-lg border border-slate-300 font-bold text-xs text-slate-900 bg-white"
                    >
                      <option value="regular">Regular Taxpayer (Tax Invoice + GST)</option>
                      <option value="composition">Composition Dealer (Bill of Supply, 0 GST)</option>
                      <option value="unregistered">Unregistered Shop (Commercial Bill)</option>
                    </select>
                  </div>

                  {effectiveWorkspaceMode !== 'quick' && (
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <label className="font-bold text-slate-800 text-xs">E-Invoicing (IRN &amp; QR) Applicability</label>
                      <a
                        href="https://einvoice1.gst.gov.in/Others/TaxpayerSearch"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[10.5px] font-bold text-blue-700 hover:underline"
                      >
                        <span>Check GSTIN Status</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                    <select
                      disabled={activeScheme !== 'regular' || !canAccessFeature(subscriptionTier, 'e_invoicing')}
                      value={
                        activeScheme !== 'regular' || !canAccessFeature(subscriptionTier, 'e_invoicing')
                          ? 'disabled'
                          : activeEInvoiceConfig.mode
                      }
                      onChange={(e) =>
                        handleUpdateEInvoiceConfig({
                          mode: e.target.value as EInvoiceApplicabilityMode,
                        })
                      }
                      className="w-full h-9 px-2.5 rounded-lg border border-slate-300 font-bold text-xs text-slate-900 bg-white disabled:bg-slate-100 disabled:text-slate-400"
                    >
                      <option value="disabled">Disabled / Not Applicable (AATO &lt; ₹5 Cr)</option>
                      <option value="voluntary">Voluntary Enabled (AATO &lt; ₹5 Cr on IRP)</option>
                      <option value="mandatory">Mandatory (AATO ≥ ₹5 Cr Statutory IRN)</option>
                    </select>
                    {!canAccessFeature(subscriptionTier, 'e_invoicing') && onOpenBillingModal && (
                      <div className="mt-1.5 flex items-center justify-between gap-2 rounded-lg bg-purple-50 border border-purple-200 px-2.5 py-1.5 text-[11px] text-purple-900">
                        <span>E-Invoicing (IRN/QR) requires Business Plan (₹2,499/mo).</span>
                        <button
                          type="button"
                          onClick={onOpenBillingModal}
                          className="font-bold text-purple-700 underline cursor-pointer shrink-0"
                        >
                          Upgrade
                        </button>
                      </div>
                    )}
                  </div>
                  )}
                </div>

                {effectiveWorkspaceMode === 'quick' ? null : activeScheme !== 'regular' ? (
                  <div className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5 font-medium">
                    IRP E-Invoicing applies only to Regular GST Taxpayers issuing Tax Invoices.{' '}
                    {activeScheme === 'composition' ? 'Composition Bills of Supply' : 'Unregistered Commercial Bills'} automatically skip IRN.
                  </div>
                ) : activeEInvoiceConfig.mode !== 'disabled' ? (
                  <div className="pt-2.5 border-t border-slate-200 flex flex-col gap-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="font-bold text-slate-800 block mb-1 text-[11px]">IRN Generation Workflow</label>
                        <select
                          value={activeEInvoiceConfig.generationMode || 'manual'}
                          onChange={(e) =>
                            handleUpdateEInvoiceConfig({
                              generationMode: e.target.value as EInvoiceGenerationMode,
                            })
                          }
                          className="w-full h-8 px-2.5 rounded-lg border border-slate-300 font-semibold text-xs text-slate-900 bg-white"
                        >
                          <option value="manual">Manual Entry (Paste IRN / Ack / Signed QR)</option>
                          <option value="nic_json">NIC Offline JSON v1.1 Export (Free Portal Upload)</option>
                          <option value="gsp_api">Live IRP / GSP API (Phase 2 Edge Proxy)</option>
                        </select>
                      </div>

                      <div>
                        <label className="font-bold text-slate-800 block mb-1 text-[11px]">Finalization Policy</label>
                        <select
                          value={activeEInvoiceConfig.enforcement || 'flexible'}
                          onChange={(e) =>
                            handleUpdateEInvoiceConfig({
                              enforcement: e.target.value as EInvoiceEnforcementPolicy,
                            })
                          }
                          className="w-full h-8 px-2.5 rounded-lg border border-slate-300 font-semibold text-xs text-slate-900 bg-white"
                        >
                          <option value="flexible">Flexible (Allow issuing as Pending IRN &amp; update later)</option>
                          <option value="strict">Strict (Require IRN before finalizing B2B / SEZ Tax Invoice)</option>
                        </select>
                      </div>
                    </div>

                    <div>
                      <span className="font-bold text-slate-700 text-[11px] block mb-1.5">
                        Transaction Scope Rules (Choose what requires IRN):
                      </span>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                        <label className="inline-flex items-center gap-2 font-medium text-slate-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={activeEInvoiceConfig.includeB2B !== false}
                            onChange={(e) => handleUpdateEInvoiceConfig({ includeB2B: e.target.checked })}
                            className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                          />
                          <span>B2B Supplies (Registered GSTIN buyers)</span>
                        </label>
                        <label className="inline-flex items-center gap-2 font-medium text-slate-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={activeEInvoiceConfig.includeSezExport !== false}
                            onChange={(e) => handleUpdateEInvoiceConfig({ includeSezExport: e.target.checked })}
                            className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                          />
                          <span>SEZ &amp; Export Supplies</span>
                        </label>
                        <label className="inline-flex items-center gap-2 font-medium text-slate-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={activeEInvoiceConfig.includeCreditDebitNotes !== false}
                            onChange={(e) =>
                              handleUpdateEInvoiceConfig({ includeCreditDebitNotes: e.target.checked })
                            }
                            className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                          />
                          <span>B2B Credit &amp; Debit Notes</span>
                        </label>
                        <label className="inline-flex items-center gap-2 font-medium text-slate-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={activeEInvoiceConfig.autoSkipB2C !== false}
                            onChange={(e) => handleUpdateEInvoiceConfig({ autoSkipB2C: e.target.checked })}
                            className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                          />
                          <span>Auto-skip B2C Retail Invoices (Recommended)</span>
                        </label>
                      </div>
                    </div>

                    {activeEInvoiceConfig.mode === 'voluntary' && (
                      <div className="text-[10.5px] text-blue-900 bg-blue-50 border border-blue-200 rounded-lg px-2.5 py-1.5">
                        <strong>Voluntary Mode Tip:</strong> If your GSTIN is voluntarily enabled on{' '}
                        <code className="font-mono">einvoice1.gst.gov.in</code>, B2B Tax Invoices require IRN + Signed QR until you deactivate voluntary e-Invoicing on the GST portal.
                      </div>
                    )}
                  </div>
                ) : (
                  <span className="text-[10.5px] text-slate-500">
                    Enable only if your business turnover exceeds ₹5 Cr (Mandatory) or your GSTIN is voluntarily enabled on the IRP portal.
                  </span>
                )}

                <div className="pt-2 border-t border-slate-200 flex items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-2 text-[11px] font-bold text-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(activeEInvoiceConfig.showUpiQrOnB2C)}
                      onChange={(e) => handleUpdateEInvoiceConfig({ showUpiQrOnB2C: e.target.checked })}
                      className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                    />
                    <QrCode className="w-3.5 h-3.5 text-emerald-700" />
                    <span>Print UPI Scan &amp; Pay QR Code on Invoices (when no IRP Signed QR is present)</span>
                  </label>
                </div>
              </div>

              {/* A7: Issued-Invoice Edit Lock Policy & Period Lock + A6 Receipt Prefix */}
              <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div>
                  <label className="font-bold text-slate-800 block mb-1">Issued-Invoice Edit Policy (Audit Control)</label>
                  <select
                    value={settingsData.invoice.invoiceEditPolicy || 'flexible'}
                    onChange={(e) => {
                      const val = e.target.value as InvoiceEditPolicy;
                      handleInvoiceSettingChange('invoiceEditPolicy', val);
                      handleProfileChange('invoiceEditPolicy', val);
                    }}
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white font-bold text-slate-900"
                  >
                    <option value="flexible">Flexible Single-Owner Mode (Editable + Audit Log)</option>
                    <option value="strict_lock">Strict CA Audit Lock (Lock Issued Invoices)</option>
                  </select>
                  <span className="text-[10.5px] text-slate-600 mt-1 block">
                    Strict Lock freezes tax/items once issued (use Credit/Debit Note or Cancel instead). Drafts always stay editable.
                  </span>
                </div>
                <div>
                  <label className="font-bold text-slate-800 block mb-1">GST Period Lock Date (Filed Through)</label>
                  <input
                    type="date"
                    value={settingsData.invoice.periodLockDate || ''}
                    onChange={(e) => {
                      handleInvoiceSettingChange('periodLockDate', e.target.value || undefined);
                      handleProfileChange('periodLockDate', e.target.value || undefined);
                    }}
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white font-mono text-slate-900"
                  />
                  <span className="text-[10.5px] text-slate-600 mt-1 block">
                    Optional: locks all invoices on or before this filing date.
                  </span>
                </div>
                <div>
                  <label className="font-bold text-slate-800 block mb-1">Receipt Voucher Prefix (A6)</label>
                  <input
                    type="text"
                    value={settingsData.invoice.receiptPrefix || 'RCT'}
                    onChange={(e) => handleInvoiceSettingChange('receiptPrefix', e.target.value.toUpperCase())}
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white font-mono font-bold uppercase text-slate-900"
                  />
                  <span className="text-[10.5px] text-slate-600 mt-1 block">
                    Used on Payment Receipt Voucher PDFs (e.g. RCT-26-27-001).
                  </span>
                </div>
              </div>

              <div>
                <label className="font-bold text-slate-800 block mb-1">Payment Credit Due Period</label>
                <select
                  value={settingsData.invoice.defaultDueDays}
                  onChange={(e) => handleInvoiceSettingChange('defaultDueDays', parseInt(e.target.value, 10))}
                  className="w-full h-9 px-3 rounded-lg border border-slate-300 font-bold text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  <option value={7}>7 Days from Invoice Date</option>
                  <option value={14}>14 Days (Standard)</option>
                  <option value={30}>30 Days Net</option>
                  <option value={0}>Immediate Payment on Handover</option>
                </select>
              </div>

              <div>
                <label className="font-bold text-slate-800 block mb-1 flex items-center gap-1.5">
                  <Printer className="w-3.5 h-3.5 text-blue-600" />
                  <span>Default Invoice Print Template</span>
                </label>
                <select
                  value={settingsData.invoice.defaultTemplate || 'standard'}
                  onChange={(e) => handleInvoiceSettingChange('defaultTemplate', e.target.value)}
                  className="w-full h-9 px-3 rounded-lg border border-slate-300 font-bold text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  <option value="standard">📄 Standard Official GST Tax Invoice (Statutory Layout)</option>
                  <option value="compact">📋 Executive B2B Commercial Invoice (High-Density Corporate)</option>
                  <option value="premium">✨ Luxury Branded Tax Bill (Emblem Banner &amp; Warranty Seal)</option>
                </select>
              </div>

              <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                <span className="text-[11px] font-bold text-slate-700 block mb-1">Sample Next Invoice:</span>
                <span className="font-mono text-sm font-bold text-emerald-800">
                  {settingsData.invoice.prefix}-{new Date().getFullYear()}-{String(settingsData.invoice.startingSequence).padStart(3, '0')}
                </span>
              </div>
            </div>

            <div className="bg-white rounded-xl p-5 border border-slate-200 shadow-xs flex flex-col gap-4">
              <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
                <ShieldCheck className="w-4 h-4 text-blue-600" />
                <h3 className="text-sm font-bold text-slate-900">Tax Invoice Declaration</h3>
              </div>

              <div>
                <label className="font-bold text-slate-800 block mb-1">Statutory Invoice Declaration</label>
                <textarea
                  rows={4}
                  value={settingsData.invoice.declaration}
                  onChange={(e) => handleInvoiceSettingChange('declaration', e.target.value)}
                  className="w-full p-2.5 rounded-lg border border-slate-300 text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div className="p-3 bg-blue-50 rounded-lg border border-blue-200 text-blue-900 text-[11px]">
                <strong>Note:</strong> Under Indian GST rules, <strong>uPVC windows &amp; doors</strong> use <strong>HSN 39252000</strong> and <strong>Aluminium windows &amp; doors</strong> use <strong>HSN 76101000</strong> (both 18% GST). You can also customize individual item HSN/SAC codes directly on mixed-item invoices.
              </div>
            </div>

            {/* E-Way Bill Live GSP API Configuration (Encrypted Server Vault) */}
            <div className="md:col-span-2 bg-white rounded-xl p-5 border border-slate-200 shadow-xs flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <Truck className="w-4 h-4 text-amber-600" />
                  <h3 className="text-sm font-bold text-slate-900">E-Way Bill Live API Integration (Encrypted Server Vault)</h3>
                </div>
                <div className="flex items-center gap-3">
                  <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(settingsData.invoice.ewayGsp?.enabled)}
                      onChange={(e) =>
                        handleInvoiceSettingChange('ewayGsp', {
                          ...(settingsData.invoice.ewayGsp || { provider: 'sandbox' }),
                          enabled: e.target.checked,
                        })
                      }
                      className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                    />
                    <span>Enable Authenticated Edge Proxy</span>
                  </label>
                  <span className="text-[10.5px] font-mono font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
                    AES-256-GCM Server Vault
                  </span>
                </div>
              </div>

              {(() => {
                const activeProv =
                  settingsData.invoice.ewayGsp?.provider && settingsData.invoice.ewayGsp.provider !== 'custom'
                    ? settingsData.invoice.ewayGsp.provider
                    : 'sandbox';
                const activeEnv = settingsData.invoice.ewayGsp?.environment === 'production' ? 'production' : 'sandbox';
                const matchedStatus = vaultStatuses.find(
                  (s) => s.provider === activeProv && s.environment === activeEnv
                );
                return (
                  <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`px-2 py-0.5 rounded font-mono font-bold text-[10.5px] uppercase ${
                          matchedStatus?.connectionStatus === 'verified'
                            ? 'bg-emerald-100 text-emerald-800'
                            : matchedStatus?.connectionStatus === 'configured'
                            ? 'bg-blue-100 text-blue-800'
                            : matchedStatus?.connectionStatus === 'error'
                            ? 'bg-red-100 text-red-800'
                            : 'bg-slate-200 text-slate-700'
                        }`}
                      >
                        {matchedStatus?.connectionStatus || 'disconnected'}
                      </span>
                      <span className="text-slate-700 font-medium">
                        {matchedStatus?.hasApiKey || matchedStatus?.hasClientSecret || matchedStatus?.hasNicPassword
                          ? `Encrypted secrets stored (Key v${matchedStatus.keyVersion}${matchedStatus.credentialHint ? ` • Hint: ${matchedStatus.credentialHint}` : ''})`
                          : 'No secrets stored in server vault for this provider/environment.'}
                      </span>
                    </div>
                    {matchedStatus?.lastConnectedAt && (
                      <span className="text-[10.5px] font-mono text-slate-500">
                        Last Verified: {new Date(matchedStatus.lastConnectedAt).toLocaleString()}
                      </span>
                    )}
                  </div>
                );
              })()}

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                <div>
                  <label className="font-bold text-slate-800 block mb-1">Allowlisted GSP Provider</label>
                  <select
                    value={
                      settingsData.invoice.ewayGsp?.provider && settingsData.invoice.ewayGsp.provider !== 'custom'
                        ? settingsData.invoice.ewayGsp.provider
                        : 'sandbox'
                    }
                    onChange={(e) =>
                      handleInvoiceSettingChange('ewayGsp', {
                        ...(settingsData.invoice.ewayGsp || { provider: 'sandbox' }),
                        provider: e.target.value as EWayBillGspProvider,
                      })
                    }
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 font-bold text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    <option value="sandbox">Sandbox GST API (api.sandbox.co.in)</option>
                    <option value="cleartax">ClearTax E-Way Bill API</option>
                    <option value="mastersindia">Masters India GSP API</option>
                  </select>
                </div>

                <div>
                  <label className="font-bold text-slate-800 block mb-1">API Environment</label>
                  <select
                    value={settingsData.invoice.ewayGsp?.environment || 'sandbox'}
                    onChange={(e) =>
                      handleInvoiceSettingChange('ewayGsp', {
                        ...(settingsData.invoice.ewayGsp || { provider: 'sandbox' }),
                        environment: e.target.value as 'sandbox' | 'production',
                      })
                    }
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 font-bold text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    <option value="sandbox">Sandbox / Testing</option>
                    <option value="production">Production (Live EBN)</option>
                  </select>
                </div>

                <div>
                  <label className="font-bold text-slate-800 block mb-1">Default Transit Distance (km)</label>
                  <input
                    type="number"
                    min="1"
                    value={settingsData.invoice.ewayGsp?.defaultDistanceKm ?? 25}
                    onChange={(e) =>
                      handleInvoiceSettingChange('ewayGsp', {
                        ...(settingsData.invoice.ewayGsp || { provider: 'sandbox' }),
                        defaultDistanceKm: parseInt(e.target.value, 10) || 25,
                      })
                    }
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 font-mono font-bold text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="font-bold text-slate-800 block mb-1">GSP API Key / Auth Token (Write-Only)</label>
                  <input
                    type="password"
                    autoComplete="new-password"
                    placeholder="Enter new API Key or leave blank to keep existing"
                    value={vaultApiKey}
                    onChange={(e) => setVaultApiKey(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 font-mono text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                <div>
                  <label className="font-bold text-slate-800 block mb-1">GSP Client Secret (Write-Only)</label>
                  <input
                    type="password"
                    autoComplete="new-password"
                    placeholder="Enter new API Secret or leave blank to keep existing"
                    value={vaultClientSecret}
                    onChange={(e) => setVaultClientSecret(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 font-mono text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                <div>
                  <label className="font-bold text-slate-800 block mb-1">GSP Client ID (Optional / Masters India)</label>
                  <input
                    type="text"
                    autoComplete="off"
                    placeholder="Enter Client ID if required by provider"
                    value={vaultClientId}
                    onChange={(e) => setVaultClientId(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 font-mono text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="font-bold text-slate-800 block mb-1">NIC Portal Username</label>
                    <input
                      type="text"
                      autoComplete="off"
                      placeholder="API sub-user"
                      value={vaultNicUsername}
                      onChange={(e) => setVaultNicUsername(e.target.value)}
                      className="w-full h-9 px-2.5 rounded-lg border border-slate-300 font-mono text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-800 block mb-1">NIC Portal Password</label>
                    <input
                      type="password"
                      autoComplete="new-password"
                      placeholder="Write-only"
                      value={vaultNicPassword}
                      onChange={(e) => setVaultNicPassword(e.target.value)}
                      className="w-full h-9 px-2.5 rounded-lg border border-slate-300 font-mono text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  disabled={vaultBusy}
                  onClick={async () => {
                    setVaultBusy(true);
                    setVaultMsg(null);
                    const provider =
                      settingsData.invoice.ewayGsp?.provider && settingsData.invoice.ewayGsp.provider !== 'custom'
                        ? settingsData.invoice.ewayGsp.provider
                        : 'sandbox';
                    const environment =
                      settingsData.invoice.ewayGsp?.environment === 'production' ? 'production' : 'sandbox';
                    const res = await saveGstIntegrationCredentials({
                      orgId,
                      integrationKind: 'eway_bill',
                      provider,
                      environment,
                      gstin: profileData.gstin || '',
                      enabled: Boolean(settingsData.invoice.ewayGsp?.enabled),
                      defaultDistanceKm: settingsData.invoice.ewayGsp?.defaultDistanceKm ?? 25,
                      credentials: {
                        apiKey: vaultApiKey || undefined,
                        clientId: vaultClientId || undefined,
                        clientSecret: vaultClientSecret || undefined,
                        nicUsername: vaultNicUsername || undefined,
                        nicPassword: vaultNicPassword || undefined,
                      },
                    });
                    setVaultBusy(false);
                    if (res.ok) {
                      setVaultApiKey('');
                      setVaultClientId('');
                      setVaultClientSecret('');
                      setVaultNicUsername('');
                      setVaultNicPassword('');
                      setVaultMsg({
                        type: 'success',
                        text: 'Credentials encrypted and saved in server vault (cleared from browser memory).',
                      });
                      await loadVaultStatus();
                    } else {
                      setVaultMsg({ type: 'error', text: res.error || 'Failed updating server vault.' });
                    }
                  }}
                  className="h-9 px-4 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white font-bold text-xs cursor-pointer"
                >
                  {vaultBusy ? 'Encrypting...' : 'Encrypt & Save to Server Vault'}
                </button>

                <button
                  type="button"
                  disabled={vaultBusy}
                  onClick={async () => {
                    const provider =
                      settingsData.invoice.ewayGsp?.provider && settingsData.invoice.ewayGsp.provider !== 'custom'
                        ? settingsData.invoice.ewayGsp.provider
                        : 'sandbox';
                    const environment =
                      settingsData.invoice.ewayGsp?.environment === 'production' ? 'production' : 'sandbox';
                    setVaultBusy(true);
                    setVaultMsg(null);
                    const res = await disconnectGstIntegrationCredentials({
                      orgId,
                      integrationKind: 'eway_bill',
                      provider,
                      environment,
                      gstin: profileData.gstin || '',
                    });
                    setVaultBusy(false);
                    if (res.ok) {
                      setVaultMsg({ type: 'success', text: 'Cleared stored server vault credentials.' });
                      await loadVaultStatus();
                    } else {
                      setVaultMsg({ type: 'error', text: res.error || 'Failed clearing credentials.' });
                    }
                  }}
                  className="h-9 px-3 rounded-lg bg-white border border-red-300 text-red-700 hover:bg-red-50 font-bold text-xs cursor-pointer"
                >
                  Rotate / Clear Vault
                </button>
              </div>

              {vaultMsg && (
                <div
                  className={`p-2.5 rounded-lg border text-xs font-medium ${
                    vaultMsg.type === 'success'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                      : 'bg-red-50 border-red-200 text-red-900'
                  }`}
                >
                  {vaultMsg.text}
                </div>
              )}

              <div className="p-3 bg-blue-50 rounded-lg border border-blue-200 text-blue-900 text-[11px]">
                <strong>Security Notice:</strong> API keys and NIC portal credentials are encrypted securely on the server and never stored in browser settings. Offline NIC JSON export on <code className="font-mono">ewaybillgst.gov.in</code> always remains available.
              </div>
            </div>
          </div>
        )}

        {/* ========================================================= */}
        {/* VIEW 3: PRODUCT & FABRICATION DEFAULTS */}
        {/* ========================================================= */}
        {activeTab === 'product' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white rounded-xl p-5 border border-slate-200 shadow-xs flex flex-col gap-4">
              <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
                <Package className="w-4 h-4 text-blue-600" />
                <h3 className="text-sm font-bold text-slate-900">Studio &amp; CAD Measurement Defaults</h3>
              </div>

              <div>
                <label className="font-bold text-slate-800 block mb-1">Default Measurement Unit</label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {(['in', 'in-soot', 'soot', 'mm', 'cm', 'ft'] as MeasurementUnit[]).map((u) => (
                    <button
                      key={u}
                      type="button"
                      onClick={() => handleProductSettingChange('defaultUnit', u)}
                      className={`h-9 rounded-lg border font-bold text-xs uppercase cursor-pointer transition-all ${
                        settingsData.product.defaultUnit === u
                          ? 'border-blue-600 bg-blue-600 text-white shadow-xs'
                          : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {u === 'in'
                        ? 'Inches (in)'
                        : u === 'in-soot'
                        ? 'In + Soot'
                        : u === 'soot'
                        ? 'Soot (1/8 in)'
                        : u === 'mm'
                        ? 'Millimeters (mm)'
                        : u === 'cm'
                        ? 'Centimeters (cm)'
                        : 'Feet (ft)'}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="font-bold text-slate-800 block mb-1">Default Profile Brand</label>
                <select
                  value={settingsData.product.defaultProfileBrand}
                  onChange={(e) => {
                    const selectedName = e.target.value;
                    const match = configuredBrands.find((b) => b.name === selectedName);
                    setSettingsData((prev) => ({
                      ...prev,
                      product: {
                        ...prev.product,
                        defaultProfileBrand: selectedName,
                        defaultColorFoil: match ? match.foilColor : prev.product.defaultColorFoil,
                      },
                    }));
                  }}
                  className="w-full h-9 px-3 rounded-lg border border-slate-300 font-bold text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-blue-600 cursor-pointer"
                >
                  {configuredBrands.map((b) => (
                    <option key={b.id} value={b.name}>
                      {b.name}
                    </option>
                  ))}
                  {!configuredBrands.some((b) => b.name === settingsData.product.defaultProfileBrand) && (
                    <option value={settingsData.product.defaultProfileBrand}>
                      {settingsData.product.defaultProfileBrand}
                    </option>
                  )}
                </select>
                <div className="flex flex-wrap items-center gap-1.5 mt-2">
                  <input
                    type="text"
                    placeholder="Add new brand (e.g. Rehau Euro 60)"
                    value={newBrandInput}
                    onChange={(e) => setNewBrandInput(e.target.value)}
                    className="flex-1 min-w-[160px] h-8 px-2.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                  <select
                    value={newBrandFoil}
                    onChange={(e) => setNewBrandFoil(e.target.value as ProfileFoilColor)}
                    className="h-8 px-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-800 bg-white focus:outline-none cursor-pointer"
                  >
                    <option value="white">White</option>
                    <option value="wooden">Wooden</option>
                    <option value="grey">Grey</option>
                  </select>
                  <button
                    type="button"
                    onClick={handleAddBrandInSettings}
                    className="h-8 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add</span>
                  </button>
                </div>
              </div>

              <div>
                <label className="font-bold text-slate-800 block mb-1">Default Glass Specification</label>
                <input
                  type="text"
                  value={settingsData.product.defaultGlassPackage}
                  onChange={(e) => handleProductSettingChange('defaultGlassPackage', e.target.value)}
                  className="w-full h-9 px-3 rounded-lg border border-slate-300 text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label className="font-bold text-slate-800 block mb-1">Default Profile Foil Color</label>
                <select
                  value={settingsData.product.defaultColorFoil}
                  onChange={(e) => handleProductSettingChange('defaultColorFoil', e.target.value as ProfileFoilColor)}
                  className="w-full h-9 px-3 rounded-lg border border-slate-300 font-bold text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  <option value="white">High Gloss White</option>
                  <option value="wooden">Golden Oak / Walnut Wooden</option>
                  <option value="grey">Anthracite Grey</option>
                </select>
              </div>
            </div>

            {/* Accessory Unit Rates (hidden for staff role) */}
            <div className="bg-white rounded-xl p-5 border border-slate-200 shadow-xs flex flex-col gap-4">
              <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
                <Percent className="w-4 h-4 text-emerald-700" />
                <h3 className="text-sm font-bold text-slate-900">Standard Add-On Fabrication Surcharges</h3>
              </div>

              {orgRole === 'staff' ? (
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600 font-medium">
                  Fabrication surcharge &amp; cost rate settings are hidden for the <strong>staff</strong> role. Contact an Owner or Admin to adjust rates.
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="font-bold text-slate-800 block mb-1">GI Reinforcement (₹/sq.ft)</label>
                    <input
                      type="number"
                      value={settingsData.product.reinforcementRatePerSqFt}
                      onChange={(e) => handleProductSettingChange('reinforcementRatePerSqFt', parseFloat(e.target.value) || 0)}
                      className="w-full h-9 px-3 rounded-lg border border-slate-300 font-mono font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>

                  <div>
                    <label className="font-bold text-slate-800 block mb-1">Georgian Bars (₹/sq.ft)</label>
                    <input
                      type="number"
                      value={settingsData.product.georgianBarsRatePerSqFt}
                      onChange={(e) => handleProductSettingChange('georgianBarsRatePerSqFt', parseFloat(e.target.value) || 0)}
                      className="w-full h-9 px-3 rounded-lg border border-slate-300 font-mono font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>

                  <div>
                    <label className="font-bold text-slate-800 block mb-1">Installation Charges (₹/sq.ft)</label>
                    <input
                      type="number"
                      value={settingsData.product.siteFittingRatePerSqFt}
                      onChange={(e) => handleProductSettingChange('siteFittingRatePerSqFt', parseFloat(e.target.value) || 0)}
                      className="w-full h-9 px-3 rounded-lg border border-slate-300 font-mono font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>

                  <div>
                    <label className="font-bold text-slate-800 block mb-1">SS304 Mosquito Mesh (₹/sq.ft)</label>
                    <input
                      type="number"
                      value={settingsData.product.mosquitoMeshRatePerSqFt}
                      onChange={(e) => handleProductSettingChange('mosquitoMeshRatePerSqFt', parseFloat(e.target.value) || 0)}
                      className="w-full h-9 px-3 rounded-lg border border-slate-300 font-mono font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="font-bold text-slate-800 block mb-1">Corner Welding Burn-off Allowance (mm)</label>
                <input
                  type="number"
                  value={settingsData.product.weldAllowanceMm}
                  onChange={(e) => handleProductSettingChange('weldAllowanceMm', parseInt(e.target.value, 10) || 6)}
                  className="w-full h-9 px-3 rounded-lg border border-slate-300 font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                <p className="text-[10px] text-slate-500 mt-1">Standard deduction added to cut-list for mitre welding (typically 6mm: 3mm per side).</p>
              </div>
            </div>
          </div>
        )}

        {/* ========================================================= */}
        {/* VIEW 4: CUSTOMER DEFAULTS & WHATSAPP */}
        {/* ========================================================= */}
        {activeTab === 'customer' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white rounded-xl p-5 border border-slate-200 shadow-xs flex flex-col gap-4">
              <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
                <Users className="w-4 h-4 text-blue-600" />
                <h3 className="text-sm font-bold text-slate-900">Regional &amp; Customer Defaults</h3>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-800 block mb-1">Default City</label>
                  <input
                    type="text"
                    value={settingsData.customer.defaultCity}
                    onChange={(e) => handleCustomerSettingChange('defaultCity', e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-800 block mb-1">Default State</label>
                  <input
                    type="text"
                    value={settingsData.customer.defaultState}
                    onChange={(e) => handleCustomerSettingChange('defaultState', e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between p-3 rounded-lg border border-slate-200 bg-slate-50">
                <div>
                  <span className="font-bold text-slate-900 block">Automatic GSTIN Verification</span>
                  <span className="text-[11px] text-slate-500">Auto-detect state, entity type and PAN during customer entry</span>
                </div>
                <input
                  type="checkbox"
                  checked={settingsData.customer.autoVerifyGst}
                  onChange={(e) => handleCustomerSettingChange('autoVerifyGst', e.target.checked)}
                  className="w-4 h-4 text-blue-600 rounded cursor-pointer"
                />
              </div>
            </div>

            {/* WhatsApp Template */}
            <div className="bg-white rounded-xl p-5 border border-slate-200 shadow-xs flex flex-col gap-4">
              <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
                <span className="text-base">💬</span>
                <h3 className="text-sm font-bold text-slate-900">WhatsApp Notification Template</h3>
              </div>

              <div>
                <label className="font-bold text-slate-800 block mb-1">Default Sharing Message</label>
                <textarea
                  rows={4}
                  value={settingsData.customer.whatsappTemplate}
                  onChange={(e) => handleCustomerSettingChange('whatsappTemplate', e.target.value)}
                  className="w-full p-2.5 rounded-lg border border-slate-300 text-slate-900 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                <div className="text-[10px] text-slate-500 mt-1 flex flex-wrap gap-1.5">
                  <span className="bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200">&#123;NAME&#125;</span>
                  <span className="bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200">&#123;QUOTE_NO&#125;</span>
                  <span className="bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200">&#123;AMOUNT&#125;</span>
                </div>
              </div>
            </div>

            {/* Local Database & Persistent Storage Card */}
            <div className="col-span-full bg-white rounded-xl p-5 border border-slate-200 shadow-xs flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center font-bold">
                    <Database className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">Database &amp; Persistent Offline Storage</h3>
                    <p className="text-[11px] text-slate-500">Quotations, invoices, custom templates, and sequence counters survive browser refreshes</p>
                  </div>
                </div>
                <span className="flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                  <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
                  Persistent Database Active
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-center">
                  <div className="text-xl font-bold font-mono text-slate-900">{quotations.length}</div>
                  <div className="text-[10px] text-slate-500 font-semibold uppercase">Quotations in Database</div>
                </div>
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-center">
                  <div className="text-xl font-bold font-mono text-slate-900">{invoices.length}</div>
                  <div className="text-[10px] text-slate-500 font-semibold uppercase">Invoices in Database</div>
                </div>
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-center">
                  <div className="text-xl font-bold font-mono text-slate-900">{customers ? customers.length : '10+'}</div>
                  <div className="text-[10px] text-slate-500 font-semibold uppercase">Customers in Database</div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
                <p className="text-[11px] text-slate-500 max-w-lg">
                  Every quote you save is automatically indexed. When you create your next quotation, the system increments the sequence without duplicate collision.
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={restoreInputRef}
                    type="file"
                    accept=".json,application/json"
                    className="hidden"
                    onChange={handleRestoreFileChange}
                  />
                  <button
                    type="button"
                    onClick={handleExportBackup}
                    className="h-8 px-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-bold text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 text-blue-600" />
                    <span>Export Backup (JSON)</span>
                  </button>
                  {onRestoreBackup && (
                    <>
                      <select
                        aria-label="Backup restore mode"
                        value={restoreMode}
                        onChange={(e) => setRestoreMode(e.target.value as 'merge' | 'replace')}
                        className="h-8 px-2 rounded-lg border border-slate-300 bg-white text-slate-800 text-xs font-semibold"
                      >
                        <option value="merge">Merge (Safe)</option>
                        <option value="replace">Replace All</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => restoreInputRef.current?.click()}
                        className="h-8 px-3 rounded-lg border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 font-bold text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <Upload className="w-3.5 h-3.5 text-emerald-700" />
                        <span>Restore Backup (JSON)</span>
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={handleResetData}
                    className="h-8 px-3 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset to Demo Data</span>
                  </button>
                </div>
                {restoreFeedback && (
                  <p className="w-full text-xs font-semibold text-blue-700 mt-1">{restoreFeedback}</p>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ========================================================= */}
        {/* VIEW 5: SHOP IDENTITY & TAX */}
        {/* ========================================================= */}
        {activeTab === 'shop' && (
          <form onSubmit={handleSave} className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Business Identity */}
            <div className="bg-white rounded-xl p-5 border border-slate-200 shadow-xs flex flex-col gap-4">
              <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
                <Building className="w-4 h-4 text-blue-600" />
                <h3 className="text-sm font-bold text-slate-900">Shop Identity &amp; Tax Registration</h3>
              </div>

              <div className="flex flex-col gap-4">
                {/* 1. Official Company Logo (For Print & Invoices) */}
                <div className="p-4 rounded-xl bg-blue-50/40 dark:bg-blue-950/20 border border-blue-200/80 dark:border-blue-900/50 flex flex-col sm:flex-row items-center gap-4">
                  <div className="relative group shrink-0">
                    <div className="w-20 h-16 rounded-xl bg-white dark:bg-slate-900 border-2 border-dashed border-blue-300 dark:border-blue-700 flex items-center justify-center overflow-hidden shadow-xs">
                      {profileData.companyLogoUrl ? (
                        <img
                          src={profileData.companyLogoUrl}
                          alt="Company Logo"
                          className="w-full h-full object-contain p-1"
                        />
                      ) : (
                        <div className="flex flex-col items-center justify-center text-blue-500 text-center p-1">
                          <Building className="w-5 h-5 opacity-70 mb-0.5" />
                          <span className="text-[9.5px] font-bold uppercase tracking-wider">No Logo</span>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex-1 text-center sm:text-left min-w-0">
                    <div className="flex items-center justify-center sm:justify-start gap-1.5 mb-0.5">
                      <h4 className="text-xs font-bold text-slate-900 dark:text-slate-100">
                        Company Logo / Brand Emblem
                      </h4>
                      <span className="px-1.5 py-0.2 rounded text-[10px] font-bold bg-blue-100 text-blue-800 dark:bg-blue-500/20 dark:text-blue-300">
                        Prints on Documents
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mb-2.5">
                      {profileData.companyLogoUrl
                        ? 'Official company emblem active. Printed on all quotation sheets, bills, and PDF downloads.'
                        : 'Upload your fabrication shop emblem or brand logo. This will be printed on all Quotations, Tax Invoices, and PDFs.'}
                    </p>
                    <div className="flex items-center justify-center sm:justify-start gap-2 flex-wrap">
                      <label className="h-8 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs flex items-center gap-1.5 cursor-pointer shadow-xs transition-colors">
                        <Upload className="w-3.5 h-3.5" />
                        <span>{profileData.companyLogoUrl ? 'Change Company Logo' : 'Upload Company Logo'}</span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={handleCompanyLogoUpload}
                        />
                      </label>

                      {profileData.companyLogoUrl && (
                        <button
                          type="button"
                          onClick={handleRemoveCompanyLogo}
                          className="h-8 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-red-50 dark:hover:bg-red-950/30 text-slate-600 dark:text-slate-400 hover:text-red-600 text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                          title="Remove company logo from printed documents"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Remove</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* 2. User Profile Picture (In-App Only) */}
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row items-center gap-4">
                  <div className="relative group shrink-0">
                    <div className="w-14 h-14 rounded-full bg-blue-600 text-white flex items-center justify-center font-bold text-lg shadow-md overflow-hidden border-2 border-white dark:border-slate-700">
                      {profileData.avatarUrl || profileData.logoUrl ? (
                        <img
                          src={profileData.avatarUrl || profileData.logoUrl}
                          alt={profileData.ownerName || 'User Avatar'}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        profileData.ownerName
                          .split(' ')
                          .map((n) => n[0])
                          .join('')
                          .toUpperCase() || 'SB'
                      )}
                    </div>
                  </div>

                  <div className="flex-1 text-center sm:text-left min-w-0">
                    <div className="flex items-center justify-center sm:justify-start gap-1.5 mb-0.5">
                      <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200">
                        User Profile Picture
                      </h4>
                      <span className="px-1.5 py-0.2 rounded text-[10px] font-bold bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                        In-App Only
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mb-2.5">
                      {profileData.avatarUrl || profileData.logoUrl
                        ? 'Displays in the top blue navigation circle. Never printed on quotations or bills.'
                        : 'Currently displaying initials (' +
                          (profileData.ownerName
                            .split(' ')
                            .map((n) => n[0])
                            .join('')
                            .toUpperCase() || 'SB') +
                          '). Visible only in the app header, never printed on customer documents.'}
                    </p>
                    <div className="flex items-center justify-center sm:justify-start gap-2 flex-wrap">
                      <label className="h-8 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-semibold text-xs flex items-center gap-1.5 cursor-pointer shadow-xs transition-colors">
                        <Upload className="w-3.5 h-3.5" />
                        <span>{profileData.avatarUrl || profileData.logoUrl ? 'Change Photo' : 'Upload Photo'}</span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={handleUserAvatarUpload}
                        />
                      </label>

                      {(profileData.avatarUrl || profileData.logoUrl) && (
                        <button
                          type="button"
                          onClick={handleRemoveUserAvatar}
                          className="h-8 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-red-50 dark:hover:bg-red-950/30 text-slate-600 dark:text-slate-400 hover:text-red-600 text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                          title="Remove photo and revert to initials in app"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Remove</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                <div>
                  <label className="font-bold text-slate-800 block mb-1">Fabrication Shop Name</label>
                  <input
                    type="text"
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    value={profileData.shopName}
                    onChange={(e) => handleProfileChange('shopName', e.target.value)}
                  />
                </div>

                <div>
                  <label className="font-bold text-slate-800 block mb-1">Tagline / Business Subtitle</label>
                  <input
                    type="text"
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    value={profileData.tagline}
                    onChange={(e) => handleProfileChange('tagline', e.target.value)}
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="font-bold text-slate-800 block mb-1">Owner / Estimator Name</label>
                    <input
                      type="text"
                      className="w-full h-9 px-3 rounded-lg border border-slate-300 font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                      value={profileData.ownerName}
                      onChange={(e) => handleProfileChange('ownerName', e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-800 block mb-1">Role Title</label>
                    <input
                      type="text"
                      className="w-full h-9 px-3 rounded-lg border border-slate-300 font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                      value={profileData.role}
                      onChange={(e) => handleProfileChange('role', e.target.value)}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="font-bold text-slate-800 block mb-1">Mobile / WhatsApp Number</label>
                    {(() => {
                      const liveCheck = validateIndianMobile(profileData.mobile);
                      const showInvalid = Boolean(profileData.mobile.trim() && !liveCheck.valid);
                      return (
                        <>
                          <div className="relative flex items-center">
                            <span className="absolute left-2.5 font-mono text-[11px] font-bold text-slate-400 select-none pointer-events-none">
                              +91
                            </span>
                            <input
                              type="tel"
                              inputMode="numeric"
                              maxLength={16}
                              placeholder="9876543210"
                              className={`w-full h-9 pl-10 pr-3 rounded-lg border font-mono text-slate-900 focus:outline-none focus:ring-2 ${
                                showInvalid
                                  ? 'border-red-400 focus:ring-red-500 bg-red-50/40'
                                  : 'border-slate-300 focus:ring-blue-600'
                              }`}
                              value={profileData.mobile}
                              onChange={(e) => handleProfileChange('mobile', sanitizePhoneInput(e.target.value))}
                            />
                          </div>
                          {showInvalid && (
                            <ErrorAlert variant="inline" message={liveCheck.error} />
                          )}
                        </>
                      );
                    })()}
                  </div>
                  <div>
                    <label className="font-bold text-slate-800 block mb-1">Official GSTIN Number</label>
                    <input
                      type="text"
                      maxLength={15}
                      placeholder="e.g. 09ABCDE1234F1Z5"
                      className="w-full h-9 px-3 rounded-lg border border-slate-300 font-mono font-bold uppercase text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                      value={profileData.gstin}
                      onChange={(e) => {
                        const cleanGstin = e.target.value.toUpperCase().replace(/\s+/g, '').slice(0, 15);
                        const gstStruct = cleanGstin.length >= 2 ? parseGstinStructure(cleanGstin) : null;
                        isProfileDirtyRef.current = true;
                        setProfileData((prev) => {
                          const next = {
                            ...prev,
                            gstin: cleanGstin,
                            state:
                              gstStruct && (!prev.state || prev.state === 'Maharashtra') && gstStruct.stateCode !== '27'
                                ? gstStruct.stateName
                                : prev.state,
                          };
                          profileDataRef.current = next;
                          return next;
                        });
                      }}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-lg bg-slate-50 border border-slate-200">
                  <div>
                    <label className="font-bold text-slate-800 block mb-1">GST Taxpayer Scheme</label>
                    <select
                      className="w-full h-9 px-3 rounded-lg border border-slate-300 font-bold text-xs text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                      value={profileData.taxpayerScheme || 'regular'}
                      onChange={(e) => {
                        const val = e.target.value as TaxpayerScheme;
                        handleProfileChange('taxpayerScheme', val);
                        handleInvoiceSettingChange('taxpayerScheme', val);
                      }}
                    >
                      <option value="regular">Regular GST Taxpayer (Issues Tax Invoice)</option>
                      <option value="composition">Composition Scheme (Issues Bill of Supply)</option>
                      <option value="unregistered">Unregistered Dealer (Non-GST Bill)</option>
                    </select>
                  </div>
                  {effectiveWorkspaceMode !== 'quick' && (
                  <div className="flex flex-col justify-center">
                    <label className="font-bold text-slate-800 block mb-1 text-xs">E-Invoicing (IRN &amp; QR) Mode</label>
                    <select
                      disabled={activeScheme !== 'regular'}
                      value={activeScheme !== 'regular' ? 'disabled' : activeEInvoiceConfig.mode}
                      onChange={(e) =>
                        handleUpdateEInvoiceConfig({
                          mode: e.target.value as EInvoiceApplicabilityMode,
                        })
                      }
                      className="w-full h-9 px-3 rounded-lg border border-slate-300 font-bold text-xs text-slate-900 bg-white disabled:bg-slate-100 disabled:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    >
                      <option value="disabled">Disabled / Not Applicable</option>
                      <option value="voluntary">Voluntary Enabled (AATO &lt; ₹5 Cr)</option>
                      <option value="mandatory">Mandatory (AATO ≥ ₹5 Cr)</option>
                    </select>
                    <span className="text-[10.5px] text-slate-500 mt-1">
                      Configure B2B/B2C rules &amp; NIC JSON workflow in <strong>Invoice Rules</strong> tab ({auditLogs.length} audit events logged)
                    </span>
                  </div>
                  )}
                </div>

                <div>
                  <label className="font-bold text-slate-800 block mb-1">Factory / Workshop Address</label>
                  <textarea
                    rows={2}
                    className="w-full p-2.5 rounded-lg border border-slate-300 text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    value={profileData.address}
                    onChange={(e) => handleProfileChange('address', e.target.value)}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="font-bold text-slate-800 block mb-1">City</label>
                    <input
                      type="text"
                      placeholder="e.g. Ghaziabad / Noida"
                      className="w-full h-9 px-3 rounded-lg border border-slate-300 text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                      value={profileData.city}
                      onChange={(e) => handleProfileChange('city', e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-800 block mb-1">State</label>
                    <input
                      type="text"
                      placeholder="e.g. Uttar Pradesh"
                      className="w-full h-9 px-3 rounded-lg border border-slate-300 text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                      value={profileData.state}
                      onChange={(e) => handleProfileChange('state', e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-800 block mb-1">PIN Code</label>
                    <input
                      type="text"
                      maxLength={10}
                      placeholder="e.g. 201009"
                      className="w-full h-9 px-3 rounded-lg border border-slate-300 font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                      value={profileData.pinCode}
                      onChange={(e) => handleProfileChange('pinCode', e.target.value)}
                    />
                  </div>
                </div>

                <div>
                  <label className="font-bold text-slate-800 block mb-1">Shop Email Address</label>
                  <input
                    type="email"
                    placeholder="e.g. workshop@company.com"
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    value={profileData.email}
                    onChange={(e) => handleProfileChange('email', e.target.value)}
                  />
                </div>
              </div>
            </div>

            {/* Banking Details */}
            <div className="bg-white rounded-xl p-5 border border-slate-200 shadow-xs flex flex-col gap-4">
              <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
                <CreditCard className="w-4 h-4 text-emerald-700" />
                <h3 className="text-sm font-bold text-slate-900">Bank Accounts &amp; UPI VPA</h3>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-800 block mb-1">Bank Name</label>
                  <input
                    type="text"
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    value={profileData.bankName}
                    onChange={(e) => handleProfileChange('bankName', e.target.value)}
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-800 block mb-1">Account Number</label>
                  <input
                    type="text"
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    value={profileData.accountNo}
                    onChange={(e) => handleProfileChange('accountNo', e.target.value)}
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-800 block mb-1">IFSC Code</label>
                  <input
                    type="text"
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 font-mono uppercase text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    value={profileData.ifscCode}
                    onChange={(e) => handleProfileChange('ifscCode', e.target.value.toUpperCase())}
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-800 block mb-1">UPI VPA Handle</label>
                  <input
                    type="text"
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 font-mono text-emerald-700 font-bold focus:outline-none focus:ring-2 focus:ring-blue-600"
                    value={profileData.upiId}
                    onChange={(e) => handleProfileChange('upiId', e.target.value)}
                  />
                </div>
              </div>
            </div>

            {/* Visual Theme & Appearance Card */}
            <div className="bg-white rounded-xl p-5 border border-slate-200 shadow-xs flex flex-col gap-4 lg:col-span-2">
              <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  {theme === 'dark' ? <Moon className="w-4 h-4 text-blue-500" /> : <Sun className="w-4 h-4 text-amber-500" />}
                  <h3 className="text-sm font-bold text-slate-900">Application Theme &amp; Visual Appearance</h3>
                </div>
                <span className="text-[11px] font-semibold text-slate-500">
                  Currently active: <strong className="text-blue-600 uppercase">{theme} Mode</strong>
                </span>
              </div>
              <p className="text-xs text-slate-500">
                Choose your preferred workspace display mode. You can also toggle light/dark mode at any time using the button in the top header or the bottom of the sidebar.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                <button
                  type="button"
                  onClick={() => onSelectTheme && onSelectTheme('light')}
                  className={`p-4 rounded-xl border text-left transition-all flex items-start gap-3.5 cursor-pointer ${
                    theme === 'light'
                      ? 'border-blue-600 bg-blue-50/50 shadow-xs ring-2 ring-blue-600/20'
                      : 'border-slate-200 hover:border-slate-300 bg-white'
                  }`}
                >
                  <div className="p-2.5 rounded-lg bg-amber-100 text-amber-700 shrink-0">
                    <Sun className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-slate-900 text-sm">Light Mode</span>
                      {theme === 'light' && (
                        <span className="text-[10px] font-bold text-blue-700 bg-blue-100 px-1.5 py-0.2 rounded font-mono">
                          Active
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">
                      Clean high-contrast interface tailored for bright daytime workshop offices and estimation.
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => onSelectTheme && onSelectTheme('dark')}
                  className={`p-4 rounded-xl border text-left transition-all flex items-start gap-3.5 cursor-pointer ${
                    theme === 'dark'
                      ? 'border-blue-500 bg-slate-800 text-white shadow-xs ring-2 ring-blue-500/20'
                      : 'border-slate-200 hover:border-slate-300 bg-white'
                  }`}
                >
                  <div className="p-2.5 rounded-lg bg-slate-800 text-blue-400 shrink-0 border border-slate-700">
                    <Moon className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-slate-900 text-sm">Dark Mode</span>
                      {theme === 'dark' && (
                        <span className="text-[10px] font-bold text-blue-400 bg-blue-950 px-1.5 py-0.2 rounded font-mono">
                          Active
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">
                      Deep navy workspace reducing glare and eye strain during evening fabrication management.
                    </p>
                  </div>
                </button>
              </div>
            </div>

            {/* Application Language / भाषा Card */}
            <div className="bg-white rounded-xl p-5 border border-slate-200 shadow-xs flex flex-col gap-4 lg:col-span-2">
              <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <Languages className="w-4 h-4 text-blue-600" />
                  <h3 className="text-sm font-bold text-slate-900">{t('settings.languageTitle')}</h3>
                </div>
                <span className="text-[11px] font-semibold text-slate-500">
                  {language === 'hi' ? 'वर्तमान में सक्रिय: ' : 'Currently active: '}
                  <strong className="text-blue-600 uppercase">{language === 'hi' ? 'हिंदी (Hindi)' : 'English'}</strong>
                </span>
              </div>
              <p className="text-xs text-slate-500">
                {t('settings.languageDesc')}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                <button
                  type="button"
                  onClick={() => setLanguage('en')}
                  className={`p-4 rounded-xl border text-left transition-all flex items-start gap-3.5 cursor-pointer ${
                    language === 'en'
                      ? 'border-blue-600 bg-blue-50/50 shadow-xs ring-2 ring-blue-600/20'
                      : 'border-slate-200 hover:border-slate-300 bg-white'
                  }`}
                >
                  <div className="p-2.5 rounded-lg bg-blue-100 text-blue-700 shrink-0 font-bold font-mono text-xs">
                    EN
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-slate-900 text-sm">English</span>
                      {language === 'en' && (
                        <span className="text-[10px] font-bold text-blue-700 bg-blue-100 px-1.5 py-0.2 rounded font-mono">
                          Active
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">
                      {t('settings.langEnDesc')}
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setLanguage('hi')}
                  className={`p-4 rounded-xl border text-left transition-all flex items-start gap-3.5 cursor-pointer ${
                    language === 'hi'
                      ? 'border-blue-600 bg-amber-50/50 shadow-xs ring-2 ring-amber-500/20'
                      : 'border-slate-200 hover:border-slate-300 bg-white'
                  }`}
                >
                  <div className="p-2.5 rounded-lg bg-amber-100 text-amber-800 shrink-0 font-bold font-mono text-xs">
                    हिं
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-slate-900 text-sm">हिंदी (Hindi)</span>
                      {language === 'hi' && (
                        <span className="text-[10px] font-bold text-amber-800 bg-amber-100 px-1.5 py-0.2 rounded font-mono">
                          सक्रिय (Active)
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">
                      {t('settings.langHiDesc')}
                    </p>
                  </div>
                </button>
              </div>
            </div>

            {/* Subscription Plan & Razorpay Billing */}
            <div className="bg-white rounded-xl p-5 border border-slate-200 shadow-xs flex flex-col gap-3 lg:col-span-2">
              {subscriptionHealth?.noticeLevel !== 'none' && subscriptionHealth?.noticeTitle && (
                <div
                  role="alert"
                  className={`p-3 rounded-xl border text-xs ${
                    subscriptionHealth.noticeLevel === 'danger'
                      ? 'bg-red-50 border-red-300 text-red-900'
                      : subscriptionHealth.noticeLevel === 'warning'
                      ? 'bg-amber-50 border-amber-300 text-amber-950'
                      : 'bg-blue-50 border-blue-200 text-blue-900'
                  }`}
                >
                  <strong className="font-bold">{subscriptionHealth.noticeTitle}:</strong>{' '}
                  <span>{subscriptionHealth.noticeMessage}</span>
                </div>
              )}
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                    <Crown className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-bold text-slate-900">Subscription Plan &amp; Billing</h3>
                      <span
                        className={`px-2 py-0.5 rounded-full font-mono text-[10.5px] font-extrabold uppercase ${
                          subscriptionHealth?.noticeLevel === 'danger'
                            ? 'bg-red-100 text-red-800'
                            : subscriptionHealth?.noticeLevel === 'warning'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-emerald-100 text-emerald-800'
                        }`}
                      >
                        {subscriptionHealth ? subscriptionHealth.badgeLabel : subscriptionTier}
                      </span>
                      {subscriptionHealth?.status &&
                        subscriptionHealth.status !== 'active' &&
                        (subscriptionHealth.assignedTier !== 'free' || subscriptionHealth.status === 'cancelled') && (
                        <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-mono text-[10px] font-bold uppercase">
                          {subscriptionHealth.status}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {subscriptionTier === 'free'
                        ? `Effective Free Plan (${quotesUsedThisMonth}/${FREE_TIER_QUOTATION_MONTHLY_LIMIT} quotations/mo • ${aiUsedThisMonth}/${getMonthlyAiLimit(subscriptionTier)} AI/mo).`
                        : `Active ${subscriptionTier.toUpperCase()} Plan • Unlimited quotes • ${aiUsedThisMonth}/${getMonthlyAiLimit(subscriptionTier)} AI estimates used this month.`}
                      {subscriptionHealth?.assignedTier !== 'free' && subscriptionHealth?.formattedExpiry && (
                        <span className={subscriptionHealth.isExpired ? ' text-red-600 font-semibold' : ' text-slate-600 font-medium'}>
                          {subscriptionHealth.isExpired
                            ? ` Expired on ${subscriptionHealth.formattedExpiry}.`
                            : ` Valid until ${subscriptionHealth.formattedExpiry}${
                                subscriptionHealth.daysRemaining !== null
                                  ? ` (${subscriptionHealth.daysRemaining}d left)`
                                  : ''
                              }.`}
                        </span>
                      )}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {onRefreshPlan && (
                    <button
                      type="button"
                      onClick={() => void onRefreshPlan()}
                      className="h-10 px-3.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Refresh Plan</span>
                    </button>
                  )}
                  {onOpenBillingModal && (
                    <button
                      type="button"
                      onClick={onOpenBillingModal}
                      className="h-10 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs inline-flex items-center gap-2 cursor-pointer"
                    >
                      <Crown className="w-4 h-4 text-amber-300" />
                      <span>View Plans / Upgrade (₹799 – ₹2,499)</span>
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Workspace UI Mode (Quick Shop vs Workshop Pro ERP) */}
            <div className="bg-white rounded-xl p-5 border border-slate-200 shadow-xs flex flex-col gap-4 lg:col-span-2">
              <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <Zap className="w-4 h-4 text-blue-600" />
                  <h3 className="text-sm font-bold text-slate-900">{t('mode.title')}</h3>
                </div>
                <span className="text-[11px] font-semibold text-slate-500">
                  {language === 'hi' ? 'वर्तमान सक्रिय मोड: ' : 'Currently active: '}
                  <strong className="text-blue-700 uppercase">
                    {effectiveWorkspaceMode === 'quick' ? t('mode.quickTitle') : t('mode.proTitle')}
                  </strong>
                </span>
              </div>
              <p className="text-xs text-slate-500">{t('mode.subtitle')}</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    const next: AppSettings = { ...settingsData, workspaceMode: 'quick' };
                    setSettingsData(next);
                    setStoredWorkspaceMode('quick', userId);
                    if (onChangeWorkspaceMode) {
                      onChangeWorkspaceMode('quick');
                    } else {
                      onUpdateAppSettings(next);
                    }
                  }}
                  className={`p-4 rounded-xl border text-left transition-all flex items-start gap-3.5 cursor-pointer ${
                    effectiveWorkspaceMode === 'quick'
                      ? 'border-blue-600 bg-blue-50/60 shadow-xs ring-2 ring-blue-600/20'
                      : 'border-slate-200 hover:border-slate-300 bg-white'
                  }`}
                >
                  <div className="p-2.5 rounded-lg bg-blue-100 text-blue-700 shrink-0">
                    <Zap className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-slate-900 text-sm">{t('mode.quickTitle')}</span>
                      {effectiveWorkspaceMode === 'quick' && (
                        <span className="text-[10px] font-bold text-blue-700 bg-blue-100 px-1.5 py-0.2 rounded font-mono">
                          {t('mode.activeBadge')}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">{t('mode.quickDesc')}</p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const next: AppSettings = { ...settingsData, workspaceMode: 'pro' };
                    setSettingsData(next);
                    setStoredWorkspaceMode('pro', userId);
                    if (onChangeWorkspaceMode) {
                      onChangeWorkspaceMode('pro');
                    } else {
                      onUpdateAppSettings(next);
                    }
                  }}
                  className={`p-4 rounded-xl border text-left transition-all flex items-start gap-3.5 cursor-pointer ${
                    effectiveWorkspaceMode === 'pro'
                      ? 'border-indigo-600 bg-indigo-50/60 shadow-xs ring-2 ring-indigo-600/20'
                      : 'border-slate-200 hover:border-slate-300 bg-white'
                  }`}
                >
                  <div className="p-2.5 rounded-lg bg-indigo-100 text-indigo-700 shrink-0">
                    <Wrench className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-slate-900 text-sm">{t('mode.proTitle')}</span>
                      {effectiveWorkspaceMode === 'pro' && (
                        <span className="text-[10px] font-bold text-indigo-700 bg-indigo-100 px-1.5 py-0.2 rounded font-mono">
                          {t('mode.activeBadge')}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">{t('mode.proDesc')}</p>
                  </div>
                </button>
              </div>
            </div>

            {/* Team Accounts, Roles (RBAC), Multi-GSTIN Branches & Industry Profile (Collapsible for clarity) */}
            <div className="bg-white rounded-xl p-5 border border-slate-200 shadow-xs flex flex-col gap-4 lg:col-span-2">
              <button
                type="button"
                onClick={() => setShowAdvancedTeamSection((v) => !v)}
                aria-expanded={showAdvancedTeamSection}
                className="w-full flex flex-wrap items-center justify-between gap-2 text-left cursor-pointer"
              >
                <div className="flex items-center gap-2">
                  <Users className="w-4 h-4 text-blue-600" />
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      Team Access, Multi-GSTIN Branches &amp; Industry Module
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      {orgMembers.length} team {orgMembers.length === 1 ? 'member' : 'members'} • {orgGstins.length} branch GSTINs • Role: {orgRole.toUpperCase()}
                    </p>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 text-xs font-bold">
                  <span>{showAdvancedTeamSection ? 'Hide' : 'Manage'}</span>
                  {showAdvancedTeamSection ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                </span>
              </button>

              {showAdvancedTeamSection && (
              <>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                <div className="flex flex-wrap items-center gap-2">
                  {organizations.length > 1 && (
                    <select
                      value={orgId || organizations[0]?.orgId || ''}
                      onChange={(e) => switchOrganization(e.target.value)}
                      className="h-7 px-2 rounded border border-blue-300 bg-blue-50 text-[11px] font-bold text-blue-900"
                      title="Switch Active Workspace Organization"
                    >
                      {organizations.map((org) => (
                        <option key={org.orgId} value={org.orgId}>
                          {org.orgName} ({org.role})
                        </option>
                      ))}
                    </select>
                  )}
                  <span className="text-[10.5px] font-mono font-bold px-2 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-200 uppercase">
                    Active Role: {orgRole}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                  <label className="font-bold text-slate-800 block">Primary Business Industry Module</label>
                  <select
                    value={settingsData.industryType || 'upvc_fenestration'}
                    onChange={(e) => {
                      const next: AppSettings = { ...settingsData, industryType: e.target.value as IndustryType };
                      setSettingsData(next);
                      onUpdateAppSettings(next);
                    }}
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white font-semibold text-slate-900"
                  >
                    <option value="upvc_fenestration">uPVC Fenestration (CAD + 6m Cut-Lists)</option>
                    <option value="aluminium">Aluminium Windows &amp; Doors (Powder Coated / Anodised / Wood-Grain)</option>
                    <option value="wooden_doors">Wooden Doors &amp; Frames</option>
                    <option value="architectural_gates">Architectural Gates, Railings &amp; Metal Fabrication</option>
                    <option value="interiors_services">Interior Design &amp; Site Contracting</option>
                  </select>
                  <p className="text-[11px] text-slate-500">
                    Core invoicing, GST compliance, and multi-tenant vault remain shared across all industry verticals.
                  </p>
                </div>

                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                  <label className="font-bold text-slate-800 block">Additional Organization GSTINs / Branches ({orgGstins.length})</label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      maxLength={15}
                      placeholder="15-char Branch GSTIN"
                      value={newBranchGstin}
                      onChange={(e) => setNewBranchGstin(e.target.value.toUpperCase())}
                      className="flex-1 h-8 px-2 rounded border border-slate-300 bg-white font-mono uppercase"
                    />
                    <input
                      type="text"
                      placeholder="Branch Label"
                      value={newBranchTradeName}
                      onChange={(e) => setNewBranchTradeName(e.target.value)}
                      className="w-32 h-8 px-2 rounded border border-slate-300 bg-white"
                    />
                    <button
                      type="button"
                      disabled={!orgId || newBranchGstin.length !== 15}
                      onClick={async () => {
                        if (!orgId) return;
                        const ok = await dbSaveOrgGstin(orgId, {
                          gstin: newBranchGstin,
                          tradeName: newBranchTradeName || profileData.shopName,
                          isDefault: orgGstins.length === 0,
                          environment: 'sandbox',
                        });
                        if (ok) {
                          setNewBranchGstin('');
                          setNewBranchTradeName('');
                          await loadTeamAndBranches();
                        }
                      }}
                      className="h-8 px-3 rounded bg-slate-900 text-white font-bold cursor-pointer disabled:opacity-40"
                    >
                      Add
                    </button>
                  </div>
                  <div className="space-y-1 max-h-24 overflow-y-auto">
                    {orgGstins.map((g) => {
                      const isActiveBranch = profileData.gstin?.trim().toUpperCase() === g.gstin.trim().toUpperCase();
                      return (
                        <div key={g.id} className="flex items-center justify-between gap-2 text-[11px] bg-white px-2 py-1 rounded border border-slate-200">
                          <span className="font-mono font-bold text-slate-800 truncate">
                            {g.gstin} {g.tradeName ? `(${g.tradeName})` : ''}
                          </span>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                const gstStruct = parseGstinStructure(g.gstin);
                                const updatedProfile: BusinessProfile = {
                                  ...profileData,
                                  gstin: g.gstin,
                                  state: gstStruct ? gstStruct.stateName : profileData.state,
                                  shopName: g.tradeName || profileData.shopName,
                                };
                                setProfileData(updatedProfile);
                                profileDataRef.current = updatedProfile;
                                isProfileDirtyRef.current = false;
                                onUpdateProfile(updatedProfile);
                              }}
                              className={`px-2 py-0.5 rounded text-[10px] font-bold cursor-pointer ${
                                isActiveBranch
                                  ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                                  : 'bg-blue-50 text-blue-700 hover:bg-blue-100 border border-blue-200'
                              }`}
                            >
                              {isActiveBranch ? 'Active Billing GSTIN' : 'Use for Billing'}
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                if (!orgId) return;
                                await dbDeleteOrgGstin(g.id, orgId);
                                await loadTeamAndBranches();
                              }}
                              className="text-slate-400 hover:text-red-600 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {isMonitoringTestModeEnabled() && (
                <div className="p-3.5 rounded-xl bg-slate-50 border border-dashed border-slate-300 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-slate-800 text-xs">
                      Staging Diagnostics Verification (Dev / Testing Only)
                    </span>
                    <span className="text-[10.5px] font-mono text-slate-500">
                      {getMonitoringConfig().release} ({getMonitoringConfig().environment})
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600">
                    Trigger controlled synthetic events to verify Sentry DSN delivery. Automatically hidden in default production builds.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const res = triggerControlledMonitoringTest('handled');
                        setTeamMsg(`Synthetic handled error recorded (Ref: ${res.eventId}, Corr: ${res.correlationId}).`);
                      }}
                      className="h-8 px-3 rounded-lg bg-slate-900 text-white text-xs font-semibold cursor-pointer"
                    >
                      Test Handled Diagnostic Event
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const res = triggerControlledMonitoringTest('promise');
                        setTeamMsg(`Synthetic promise rejection dispatched (Ref: ${res.eventId}).`);
                      }}
                      className="h-8 px-3 rounded-lg bg-amber-700 text-white text-xs font-semibold cursor-pointer"
                    >
                      Test Unhandled Rejection
                    </button>
                  </div>
                </div>
              )}

              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-slate-800">Workspace Team Members ({orgMembers.length})</span>
                  {(orgRole === 'owner' || orgRole === 'admin') && orgId && (
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="email"
                        placeholder="Staff registered email"
                        value={inviteEmail}
                        onChange={(e) => setInviteEmail(e.target.value)}
                        className="h-8 px-2.5 rounded border border-slate-300 bg-white w-52"
                      />
                      <select
                        value={inviteRole}
                        onChange={(e) => setInviteRole(e.target.value as OrgRole)}
                        className="h-8 px-2 rounded border border-slate-300 bg-white font-semibold"
                      >
                        <option value="staff">Staff / Workshop</option>
                        <option value="accountant">Accountant</option>
                        <option value="admin">Admin</option>
                      </select>
                      <button
                        type="button"
                        onClick={async () => {
                          setTeamMsg(null);
                          const res = await dbAddOrgMemberByEmail(orgId, inviteEmail, inviteRole);
                          if (res.success) {
                            setInviteEmail('');
                            setTeamMsg('Team member added to workspace.');
                            await loadTeamAndBranches();
                          } else {
                            setTeamMsg(res.error || 'Could not add team member.');
                          }
                        }}
                        className="h-8 px-3 rounded bg-blue-600 text-white font-bold cursor-pointer"
                      >
                        Add Member
                      </button>
                    </div>
                  )}
                </div>
                {teamMsg && <div className="text-[11px] font-semibold text-blue-800">{teamMsg}</div>}
                {orgMembers.length === 0 ? (
                  <p className="text-[11px] text-slate-500">
                    Sign in online with your shop workspace account to invite and manage team members.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-200 bg-white rounded-lg border border-slate-200">
                    {orgMembers.map((m) => (
                      <div key={m.id} className="px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <span className="font-mono text-slate-700">{m.userId.slice(0, 12)}...</span>
                        <div className="flex items-center gap-2">
                          <select
                            disabled={orgRole !== 'owner' && orgRole !== 'admin'}
                            value={m.role}
                            onChange={async (e) => {
                              if (!orgId) return;
                              await dbUpdateOrgMember(m.id, orgId, { role: e.target.value as OrgRole });
                              await loadTeamAndBranches();
                            }}
                            className="h-7 px-2 rounded border border-slate-300 bg-white font-bold"
                          >
                            <option value="owner">owner</option>
                            <option value="admin">admin</option>
                            <option value="accountant">accountant</option>
                            <option value="staff">staff</option>
                          </select>
                          <select
                            disabled={orgRole !== 'owner' && orgRole !== 'admin'}
                            value={m.status}
                            onChange={async (e) => {
                              if (!orgId) return;
                              await dbUpdateOrgMember(m.id, orgId, { status: e.target.value as OrgMemberRecord['status'] });
                              await loadTeamAndBranches();
                            }}
                            className="h-7 px-2 rounded border border-slate-300 bg-white font-semibold"
                          >
                            <option value="active">active</option>
                            <option value="suspended">suspended</option>
                          </select>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              </>
              )}
            </div>
          </form>
        )}
      </div>

      <ConfirmDialog
        isOpen={showResetConfirm}
        onClose={() => setShowResetConfirm(false)}
        onConfirm={confirmResetData}
        title="Reset Local Demo Data?"
        message="This clears locally stored custom quotations, invoices, customers, and settings in this browser and restores default sample data."
        confirmLabel="Reset Data"
        tone="danger"
      />
    </div>
  );
};
