import React, { useMemo, useState } from 'react';
import { vendorKey, vendorName, plural } from './indentHelpers';

/**
 * Right-side slide-over listing the vendors invited for one indent.
 * Same look as the Documents / Chat drawer. Vendors can be added from the
 * party master and removed here.
 *
 * partyOptions: [{ show, value }]   onChange(nextVendors): same shape the table already uses
 */
export default function IndentVendorsDrawer({ isOpen, indent, partyOptions = [], onChange, onClose }) {
  const [search, setSearch] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);

  const vendors = indent?.vendors || [];
  const invitedKeys = useMemo(() => new Set(vendors.map(vendorKey)), [vendors]);

  const available = useMemo(() => {
    const q = search.trim().toLowerCase();
    return partyOptions
      .filter((p) => !invitedKeys.has(String(p.value)))
      .filter((p) => !q || String(p.show || '').toLowerCase().includes(q));
  }, [partyOptions, invitedKeys, search]);

  if (!isOpen || !indent) return null;

  const addVendor = (party) => {
    onChange?.([...vendors, { value: party.value, label: party.show }]);
    setSearch('');
    setMenuOpen(false);
  };
  const removeVendor = (key) => onChange?.(vendors.filter((v) => vendorKey(v) !== key));

  return (
    <div className="fixed inset-0 z-50 overflow-hidden">
      <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm" onClick={onClose} />

      <div className="fixed inset-y-0 right-0 max-w-full flex pl-8 sm:pl-10">
        <div className="w-screen max-w-xl bg-white shadow-2xl flex flex-col border-l border-slate-200 animate-in slide-in-from-right duration-300">
          {/* Header */}
          <div className="p-4 border-b border-slate-200 bg-slate-50/90 shrink-0">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="font-bold text-slate-900 text-base leading-snug truncate">
                    {indent.item_name || indent.id}
                  </h3>
                  <span className="text-xs px-2 py-0.5 rounded bg-slate-200 text-slate-700 font-mono font-medium">
                    {indent.docId || indent.id}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-600">
                  Vendors invited to quote for this indent
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="text-slate-400 hover:text-slate-700 p-1 rounded-lg hover:bg-slate-200/60 transition-colors"
                title="Close"
                aria-label="Close vendors"
              >
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
          </div>

          {/* Add vendor dropdown (top) */}
          <div className="shrink-0 px-4 py-3 border-b border-slate-200 bg-white relative z-20">
            <label htmlFor="add-vendor-input" className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1.5">
              Add vendor
            </label>
            <div className="relative">
              <div className="flex items-center gap-1.5 h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-slate-500 focus-within:border-[#2159E2] focus-within:ring-2 focus-within:ring-[#C8D8F8]">
                <svg className="w-4 h-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M21 21l-4.35-4.35M11 18a7 7 0 100-14 7 7 0 000 14z" />
                </svg>
                <input
                  id="add-vendor-input"
                  type="text"
                  autoComplete="off"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setMenuOpen(true);
                  }}
                  onFocus={() => setMenuOpen(true)}
                  onBlur={() => setMenuOpen(false)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') setMenuOpen(false);
                    if (e.key === 'Enter' && available[0]) {
                      e.preventDefault();
                      addVendor(available[0]);
                    }
                  }}
                  placeholder="Search and select a vendor to add"
                  className="flex-1 min-w-0 bg-transparent outline-none text-sm text-slate-800 placeholder:text-slate-500"
                />
                <svg className={`w-4 h-4 shrink-0 transition-transform ${menuOpen ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                </svg>
              </div>

              {menuOpen && (
                <ul
                  role="listbox"
                  className="absolute left-0 right-0 top-full mt-1 max-h-64 overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-lg divide-y divide-slate-100"
                >
                  {available.length === 0 ? (
                    <li className="px-3 py-3 text-xs text-slate-500 text-center">
                      {search ? 'No vendors match your search.' : 'All vendors are already invited.'}
                    </li>
                  ) : (
                    available.map((p) => (
                      <li key={p.value} role="option">
                        <button
                          type="button"
                          // mousedown (not click) so the input's blur doesn't close the menu first
                          onMouseDown={(e) => {
                            e.preventDefault();
                            addVendor(p);
                          }}
                          className="w-full text-left px-3 py-2 text-sm text-slate-800 hover:bg-[#F3F7FE] flex items-center justify-between gap-2"
                        >
                          <span className="truncate">{p.show}</span>
                          <span className="shrink-0 text-[11px] font-semibold text-[#2159E2]">+ Add</span>
                        </button>
                      </li>
                    ))
                  )}
                </ul>
              )}
            </div>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto bg-slate-50/50 p-4 space-y-5">
            {/* Invited vendors */}
            <section aria-label="Invited vendors">
              <h4 className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-2">
                Invited vendors
                <span className="px-1.5 rounded-full bg-[#E4ECFD] text-[#1A47B8] font-mono normal-case tracking-normal">
                  {vendors.length}
                </span>
              </h4>

              {vendors.length === 0 ? (
                <div className="rounded-lg border border-dashed border-slate-300 bg-white py-8 px-4 text-center text-xs text-slate-500">
                  <p className="font-medium text-slate-700">No vendors invited yet</p>
                  <p className="mt-1">Use the dropdown above to add a vendor.</p>
                </div>
              ) : (
                <ul className="space-y-1.5">
                  {vendors.map((v) => {
                    const key = vendorKey(v);
                    const docs = v.documents || [];
                    const needsUpdate = docs.some((d) => d.status === 'Update Needed');
                    return (
                      <li
                        key={key}
                        className="flex items-center gap-3 rounded-lg border border-slate-200 bg-white px-3 py-2"
                      >
                        <span className="w-7 h-7 shrink-0 rounded-full bg-[#E4ECFD] text-[#1A47B8] text-xs font-bold flex items-center justify-center">
                          {String(vendorName(v)).trim().charAt(0).toUpperCase()}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium text-slate-900 truncate">{vendorName(v)}</p>
                          <p className="text-[11px] text-slate-500">
                            {plural(docs.length, 'document')}
                            {needsUpdate && <span className="ml-1.5 text-amber-700">▲ update needed</span>}
                          </p>
                        </div>
                        <span className="shrink-0 px-2 rounded-full bg-slate-100 border border-slate-200 text-[11px] font-medium text-slate-600 leading-[20px]">
                          {String(v.status || 'INVITED').toLowerCase()}
                        </span>
                        <button
                          type="button"
                          onClick={() => removeVendor(key)}
                          title="Remove vendor"
                          aria-label={`Remove ${vendorName(v)}`}
                          className="shrink-0 p-1 rounded text-slate-400 hover:text-red-700 hover:bg-red-50 transition-colors"
                        >
                          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M6 6l12 12M18 6L6 18" />
                          </svg>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </div>

          <div className="shrink-0 flex items-center justify-between gap-2 px-4 py-2.5 border-t border-slate-200 bg-slate-50">
            <span className="text-xs text-slate-600">
              Total vendors: <b className="text-slate-900">{vendors.length}</b>
            </span>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-1.5 rounded-md bg-[#2159E2] hover:bg-[#1A47B8] text-white text-xs font-semibold"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
