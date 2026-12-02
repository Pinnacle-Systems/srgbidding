import React, { useState } from "react";
import Swal from "sweetalert2";
import { getLotVendors, plural, sumQtyByUom } from "./Indent/indentHelpers";

const PlusIcon = () => (
  <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.4} d="M12 5v14M5 12h14" />
  </svg>
);
const TrashIcon = () => (
  <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
  </svg>
);
const PencilIcon = () => (
  <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.232 5.232l3.536 3.536M9 13l6.768-6.768a2 2 0 112.828 2.828L11.828 15.83a2 2 0 01-.9.52L7 17l.65-3.93a2 2 0 01.52-.9z" />
  </svg>
);

/**
 * Left panel (30%) of the bid editor: create, rename, delete and select lots.
 * Only the lot list scrolls.
 */
export default function LotsPanel({ lots, selectedLotId, onSelect, onAdd, onRename, onRemove }) {
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState("");
  const [editingId, setEditingId] = useState(null);
  const [editName, setEditName] = useState("");

  const submitAdd = () => {
    const name = newName.trim();
    if (!name) return;
    onAdd(name);
    setNewName("");
    setAdding(false);
  };

  const submitRename = () => {
    const name = editName.trim();
    if (name && editingId !== null) onRename(editingId, name);
    setEditingId(null);
  };

  const confirmRemove = async (lot, index) => {
    const count = (lot.indents || []).length;
    if (count > 0) {
      const res = await Swal.fire({
        icon: "warning",
        title: `Delete Lot ${index + 1}?`,
        text: `${lot.name} has ${plural(count, "indent")} assigned. They will be removed from this lot.`,
        showCancelButton: true,
        confirmButtonText: "Delete lot",
        confirmButtonColor: "#dc2626",
      });
      if (!res.isConfirmed) return;
    }
    onRemove(lot.id);
  };

  return (
    <section
      aria-label="Lots"
      className="flex flex-col min-w-0 min-h-0 bg-white border border-[#9DB8F1] rounded-lg shadow-sm overflow-hidden"
    >
      <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-slate-200">
        <h2 className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-600">
          Lots
          <span className="px-1.5 rounded-full bg-slate-100 border border-slate-200 text-slate-700 font-medium normal-case tracking-normal">
            {lots.length}
          </span>
        </h2>
        <button
          type="button"
          onClick={() => setAdding((v) => !v)}
          className="inline-flex items-center gap-1 h-7 px-2.5 rounded-md border border-[#2159E2] bg-[#2159E2] text-white hover:bg-[#1A47B8] text-xs font-semibold transition-colors"
        >
          <PlusIcon /> Add Lot
        </button>
      </div>

      {adding && (
        <div className="flex gap-1.5 px-2.5 py-2 border-b border-slate-200 bg-slate-50">
          <input
            autoFocus
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") submitAdd();
              if (e.key === "Escape") setAdding(false);
            }}
            placeholder="Lot name, press Enter"
            aria-label="New lot name"
            className="flex-1 min-w-0 h-7 rounded-md border border-[#2159E2] bg-white px-2 text-xs focus:outline-none focus:ring-2 focus:ring-[#C8D8F8]"
          />
          <button
            type="button"
            onClick={submitAdd}
            className="h-7 px-3 rounded-md bg-[#2159E2] hover:bg-[#1A47B8] text-white text-xs font-semibold"
          >
            Add
          </button>
        </div>
      )}

      <div className="flex-1 min-h-0 overflow-y-auto p-2 space-y-1.5">
        {lots.length === 0 && !adding && (
          <div className="py-10 px-3 text-center text-xs text-slate-500 border border-dashed border-slate-300 rounded-lg bg-slate-50/60">
            <p className="font-medium text-slate-700">No lots yet</p>
            <p className="mt-1">Use “Add Lot” to create the first lot for this bid.</p>
          </div>
        )}

        {lots.map((lot, index) => {
          const indents = lot.indents || [];
          const selected = lot.id === selectedLotId;
          const vendorCount = getLotVendors(indents).length;
          const qty = sumQtyByUom(indents);

          return (
            <div
              key={lot.id}
              className={`group rounded-lg border border-l-4 transition-colors ${selected
                ? "bg-[#D2E0FB] border-[#7FA0EC] border-l-[#2159E2]"
                : "bg-white border-slate-200 border-l-transparent hover:bg-slate-50"
                }`}
            >
              <div className="flex items-start gap-1 pr-1.5">
                <button
                  type="button"
                  aria-pressed={selected}
                  onClick={() => onSelect(lot.id)}
                  className="flex-1 min-w-0 text-left px-2.5 py-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded-lg"
                >
                  <span className="block text-xs font-bold text-slate-900">Lot {index + 1}</span>
                  {/* {editingId === lot.id ? null : (
                    <span className="block mt-0.5 text-xs text-slate-700 truncate">{lot.name}</span>
                  )} */}
                  {/* <span className="flex flex-wrap gap-x-2.5 mt-1 text-[11px] text-slate-500 tabular-nums">
                    <span><b className="font-semibold text-slate-800">{indents.length}</b> {indents.length === 1 ? "indent" : "indents"}</span>
                    <span><b className="font-semibold text-slate-800">{vendorCount}</b> {vendorCount === 1 ? "vendor" : "vendors"}</span>
                    {qty && <span><b className="font-semibold text-slate-800">{qty}</b></span>}
                  </span> */}
                </button>

                <div className="flex items-center gap-0.5 pt-1.5 opacity-60 group-hover:opacity-100 focus-within:opacity-100">
                  <button
                    type="button"
                    title="Rename lot"
                    aria-label={`Rename Lot ${index + 1}`}
                    onClick={() => {
                      setEditingId(lot.id);
                      setEditName(lot.name || "");
                    }}
                    className="p-1 rounded text-slate-500 hover:text-[#2159E2] hover:bg-white"
                  >
                    <PencilIcon />
                  </button>
                  <button
                    type="button"
                    title="Delete lot"
                    aria-label={`Delete Lot ${index + 1}`}
                    onClick={() => confirmRemove(lot, index)}
                    className="p-1 rounded text-slate-500 hover:text-red-600 hover:bg-white"
                  >
                    <TrashIcon />
                  </button>
                </div>
              </div>

              {editingId === lot.id && (
                <div className="px-2.5 pb-2 -mt-0.5">
                  <input
                    autoFocus
                    type="text"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    onBlur={submitRename}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") submitRename();
                      if (e.key === "Escape") setEditingId(null);
                    }}
                    aria-label={`Name of Lot ${index + 1}`}
                    className="w-full h-7 rounded-md border border-[#2159E2] bg-white px-2 text-xs focus:outline-none focus:ring-2 focus:ring-[#C8D8F8]"
                  />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
