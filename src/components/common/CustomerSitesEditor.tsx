import React, { useState } from 'react';
import { CustomerSiteAddress } from '../../types';
import { PLACE_OF_SUPPLY_OPTIONS } from '../../utils/gstLookup';
import { MapPin, Plus, Trash2, Check } from 'lucide-react';

interface CustomerSitesEditorProps {
  sites: CustomerSiteAddress[];
  onChange: (sites: CustomerSiteAddress[]) => void;
}

export const CustomerSitesEditor: React.FC<CustomerSitesEditorProps> = ({ sites, onChange }) => {
  const [showAdd, setShowAdd] = useState(false);
  const [label, setLabel] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [stateName, setStateName] = useState('');
  const [pinCode, setPinCode] = useState('');
  const [gstin, setGstin] = useState('');

  const handleAddSite = () => {
    if (!label.trim() || !address.trim()) return;
    const newSite: CustomerSiteAddress = {
      id: `site-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      label: label.trim(),
      address: address.trim(),
      city: city.trim() || 'Site City',
      state: stateName.trim() || undefined,
      pinCode: pinCode.replace(/[^0-9]/g, '').slice(0, 6) || undefined,
      gstin: gstin.trim().toUpperCase().slice(0, 15) || undefined,
      isDefault: sites.length === 0,
    };
    onChange([...sites, newSite]);
    setLabel('');
    setAddress('');
    setCity('');
    setStateName('');
    setPinCode('');
    setGstin('');
    setShowAdd(false);
  };

  const handleSetDefault = (id: string) => {
    onChange(sites.map((s) => ({ ...s, isDefault: s.id === id })));
  };

  const handleDelete = (id: string) => {
    const remaining = sites.filter((s) => s.id !== id);
    if (remaining.length > 0 && !remaining.some((s) => s.isDefault)) {
      remaining[0] = { ...remaining[0], isDefault: true };
    }
    onChange(remaining);
  };

  return (
    <div className="pt-2.5 border-t border-slate-200 flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <span className="font-bold text-slate-800 text-xs flex items-center gap-1.5">
          <MapPin className="w-3.5 h-3.5 text-emerald-700" />
          <span>Saved Project / Delivery Sites ({sites.length})</span>
        </span>
        <button
          type="button"
          onClick={() => setShowAdd((v) => !v)}
          className="px-2 py-1 rounded-md bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
        >
          <Plus className="w-3 h-3" />
          <span>{showAdd ? 'Cancel' : 'Add Site'}</span>
        </button>
      </div>

      {sites.length > 0 && (
        <div className="space-y-1.5">
          {sites.map((s) => (
            <div
              key={s.id}
              className={`p-2 rounded-lg border text-[11px] flex items-center justify-between gap-2 ${
                s.isDefault ? 'bg-emerald-50/70 border-emerald-300' : 'bg-slate-50 border-slate-200'
              }`}
            >
              <div className="min-w-0">
                <div className="font-bold text-slate-900 flex items-center gap-1.5">
                  <span>{s.label}</span>
                  {s.isDefault && (
                    <span className="text-[9.5px] font-mono bg-emerald-600 text-white px-1.5 py-0.2 rounded font-bold">
                      DEFAULT SITE
                    </span>
                  )}
                  {s.gstin && (
                    <span className="text-[9.5px] font-mono bg-blue-100 text-blue-800 px-1.5 py-0.2 rounded font-semibold">
                      GSTIN: {s.gstin}
                    </span>
                  )}
                </div>
                <div className="text-slate-600 truncate">
                  {s.address}, {s.city}
                  {s.state ? `, ${s.state}` : ''}
                  {s.pinCode ? ` - ${s.pinCode}` : ''}
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {!s.isDefault && (
                  <button
                    type="button"
                    onClick={() => handleSetDefault(s.id)}
                    className="p-1 rounded hover:bg-emerald-100 text-slate-500 hover:text-emerald-700 cursor-pointer"
                    title="Set as default delivery site"
                  >
                    <Check className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleDelete(s.id)}
                  className="p-1 rounded hover:bg-red-100 text-slate-400 hover:text-red-600 cursor-pointer"
                  title="Remove site"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {showAdd && (
        <div className="p-2.5 rounded-xl border border-emerald-200 bg-emerald-50/40 grid grid-cols-1 sm:grid-cols-6 gap-2 text-xs">
          <div className="sm:col-span-2">
            <input
              type="text"
              placeholder="Site Label (e.g. Tower B - Noida) *"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              className="w-full h-8 px-2 rounded-lg border border-slate-300 bg-white text-slate-900"
            />
          </div>
          <div className="sm:col-span-4">
            <input
              type="text"
              placeholder="Delivery Site Address *"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full h-8 px-2 rounded-lg border border-slate-300 bg-white text-slate-900"
            />
          </div>
          <div className="sm:col-span-2">
            <input
              type="text"
              placeholder="Site City"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className="w-full h-8 px-2 rounded-lg border border-slate-300 bg-white text-slate-900"
            />
          </div>
          <div className="sm:col-span-2">
            <select
              value={stateName}
              onChange={(e) => setStateName(e.target.value)}
              className="w-full h-8 px-2 rounded-lg border border-slate-300 bg-white text-slate-900"
            >
              <option value="">-- Site State --</option>
              {PLACE_OF_SUPPLY_OPTIONS.map((opt) => (
                <option key={opt.code} value={opt.state}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-1">
            <input
              type="text"
              maxLength={6}
              placeholder="PIN (6)"
              value={pinCode}
              onChange={(e) => setPinCode(e.target.value.replace(/[^0-9]/g, '').slice(0, 6))}
              className="w-full h-8 px-2 rounded-lg border border-slate-300 bg-white font-mono text-slate-900"
            />
          </div>
          <div className="sm:col-span-1">
            <button
              type="button"
              onClick={handleAddSite}
              disabled={!label.trim() || !address.trim()}
              className="w-full h-8 px-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-300 text-white font-bold text-[11px] cursor-pointer"
            >
              Save Site
            </button>
          </div>
          <div className="sm:col-span-6">
            <input
              type="text"
              maxLength={15}
              placeholder="Optional Site / Ship-To GSTIN (e.g. if project site uses branch GSTIN)"
              value={gstin}
              onChange={(e) => setGstin(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 15))}
              className="w-full h-7 px-2 rounded-lg border border-slate-200 bg-white font-mono text-[11px] uppercase text-slate-800"
            />
          </div>
        </div>
      )}
    </div>
  );
};
