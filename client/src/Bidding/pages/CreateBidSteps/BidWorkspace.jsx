import React, { useEffect, useState } from "react";
import { useGetInternalIndentItemsQuery } from "../../../redux/uniformService/InternalIndent";
import Modal from "../../../UiComponents/Modal";
import { getCommonParams } from "../../../Utils/helper";
import LotsPanel from "./LotsPanel";
import LotWorkspace from "./Indent/LotWorkspace";
import IndentSelection from "./Indent/IndentSelection";
import IndentChatDrawer from "./Indent/IndentChatDrawer";

// Flatten an indent item coming from the API (or an earlier save) into the shape the tables use.
const normalizeIndent = (ind) => ({
  id: ind.id,
  docId: ind.Indent?.docId || ind.docId || `IND-${ind.id}`,
  category: ind.Indent?.indentType || ind.category || "General",
  department:
    typeof ind.Indent?.Department === "object"
      ? ind.Indent?.Department?.name
      : ind.department || "General",
  item_name:
    ind.Yarn?.name ||
    ind.Fabric?.name ||
    ind.Item?.name ||
    (typeof ind.item_name === "object" ? ind.item_name?.name : ind.item_name) ||
    "Item",
  count: ind.Counts?.name || ind.count || "-",
  blend: ind.YarnBlend?.name || ind.blend || "-",
  shade: ind.Color?.name || ind.shade || "-",
  qty: Number(ind.qty || 0),
  uom: typeof ind.Uom === "object" ? ind.Uom?.name : ind.uom || "kg",
  requiredBy: ind.requiredBy || ind.Indent?.requiredDate || "-",
  commonDocuments: ind.commonDocuments || [],
  yarnId: ind.yarnId || ind.Yarn?.id || null,
  yarnBlendId: ind.yarnBlendId || ind.YarnBlend?.id || null,
  countsId: ind.countsId || ind.Counts?.id || null,
  colorId: ind.colorId || ind.Color?.id || null,
  uomId: ind.uomId || ind.Uom?.id || null,
  fabricId: ind.fabricId || ind.Fabric?.id || null,
  gsmId: ind.gsmId || ind.Gsm?.id || null,
  itemId: ind.itemId || ind.Item?.id || null,
  width: ind.width || "",
  make: ind.make || "",
  machine: ind.machine || "",
  partNo: ind.partNo || "",
  spec: ind.spec || "",
  ply: ind.ply || "",
  ciCas: ind.ciCas || ind.code || "",
  strength: ind.strength || "",
  hazard: ind.hazard || "",
  customData: ind.customData || {},
  vendors: (ind.vendors || ind.IndentItemVendors || []).map((v) => ({
    id: v.vendorId !== undefined ? v.vendorId : v.value !== undefined ? v.value : v.id,
    name: v.name || v.label || v.Vendor?.name || `Vendor ${v.vendorId || v.value || v.id}`,
    label: v.label || v.name || v.Vendor?.name || `Vendor ${v.vendorId || v.value || v.id}`,
    documents: v.documents || [],
  })),
});

/**
 * Body of the single-screen bid editor:
 *   left 30%  → lots (create / rename / delete / select)
 *   right 70% → indents of the selected lot
 * selectedLotId lives in the parent so publish validation can jump to a lot.
 */
export default function BidWorkspace({ bidData, setBidData, selectedLotId, setSelectedLotId }) {
  // The server hides indents already used in another bid. bidId lets this bid keep seeing its own.
  // The server also hides indents that still wait for approval (per the branch's approval setup).
  const { branchId } = getCommonParams();
  const { data: internalIndentData, refetch: refetchIndents } = useGetInternalIndentItemsQuery({
    params: {
      status: "PUBLISHED",
      ...(branchId ? { branchId } : {}),
      ...(bidData.id ? { bidId: bidData.id } : {}),
    },
  });

  const [assignLotId, setAssignLotId] = useState(null); // lot whose "Assign Indents" modal is open
  const [chatDrawerState, setChatDrawerState] = useState({
    isOpen: false,
    indent: null,
    initialTab: "docs", // 'chat' | 'docs'
  });
  // { [`${indentId}_${vendorId}`]: [ { sender, senderName, text, timestamp } ] }
  const [chatMessages, setChatMessages] = useState({});

  // Fresh list every time the picker opens, so indents released by a deleted bid show up again
  useEffect(() => {
    if (assignLotId) refetchIndents();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assignLotId]);

  const lots = bidData.lots || [];
  const selectedLot = lots.find((l) => l.id === selectedLotId) || lots[0];
  const selectedLotIndex = selectedLot ? lots.indexOf(selectedLot) : -1;
  const assignLot = lots.find((l) => l.id === assignLotId);
  const dataSource = internalIndentData?.data || [];

  /* ───────── lots ───────── */
  const addLot = (name) => {
    const id = Date.now();
    setBidData((prev) => ({
      ...prev,
      lots: [...(prev.lots || []), { id, name, indents: [] }],
    }));
    setSelectedLotId(id);
  };

  const renameLot = (lotId, name) => {
    setBidData((prev) => ({
      ...prev,
      lots: (prev.lots || []).map((l) => (l.id === lotId ? { ...l, name } : l)),
    }));
  };

  const removeLot = (lotId) => {
    setBidData((prev) => ({
      ...prev,
      lots: (prev.lots || []).filter((l) => l.id !== lotId),
    }));
    if (selectedLotId === lotId) setSelectedLotId(null);
  };

  /* ───────── indents ───────── */
  const assignSelected = (selectedObjects) => {
    const enriched = selectedObjects.map(normalizeIndent);
    setBidData((prev) => ({
      ...prev,
      lots: (prev.lots || []).map((lot) =>
        lot.id === assignLotId ? { ...lot, indents: enriched } : lot
      ),
    }));
    setAssignLotId(null);
  };

  const removeIndent = (lotId, indentId) => {
    setBidData((prev) => ({
      ...prev,
      lots: (prev.lots || []).map((lot) =>
        lot.id === lotId
          ? { ...lot, indents: (lot.indents || []).filter((i) => i.id !== indentId) }
          : lot
      ),
    }));
  };

  const updateIndent = (lotId, indentId, updatedFields) => {
    setBidData((prev) => ({
      ...prev,
      lots: (prev.lots || []).map((lot) =>
        lot.id === lotId
          ? {
            ...lot,
            indents: (lot.indents || []).map((ind) =>
              ind.id === indentId ? { ...ind, ...updatedFields } : ind
            ),
          }
          : lot
      ),
    }));
  };

  /* ───────── chat / documents drawer ───────── */
  const handleOpenDrawer = (indent, tab = "docs") =>
    setChatDrawerState({ isOpen: true, indent, initialTab: tab });

  const handleOpenChat = (indent) => handleOpenDrawer(indent, "chat");

  const handleCloseChat = () =>
    setChatDrawerState({ isOpen: false, indent: null, initialTab: "docs" });

  const handleSendMessage = ({ indentId, vendorId, text, sendToAll, allVendorIds }) => {
    const timestamp = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    const newMsg = { sender: "user", senderName: "You", text, timestamp };

    setChatMessages((prev) => {
      const next = { ...prev };
      const keys = sendToAll && allVendorIds
        ? allVendorIds.map((vId) => `${indentId}_${vId}`)
        : [`${indentId}_${vendorId}`];
      keys.forEach((key) => {
        next[key] = [...(next[key] || []), newMsg];
      });
      return next;
    });
  };

  const handleUpdateDocuments = ({ indentId, vendorId, documents, commonDocuments }) => {
    setBidData((prev) => ({
      ...prev,
      lots: (prev.lots || []).map((lot) => ({
        ...lot,
        indents: (lot.indents || []).map((ind) => {
          if (ind.id !== indentId) return ind;
          if (vendorId === "common") return { ...ind, commonDocuments };
          return {
            ...ind,
            commonDocuments: commonDocuments !== undefined ? commonDocuments : ind.commonDocuments,
            vendors: (ind.vendors || []).map((v) => (v.id === vendorId ? { ...v, documents } : v)),
          };
        }),
      })),
    }));

    // Keep the open drawer in sync
    setChatDrawerState((prev) => {
      if (!prev.indent || prev.indent.id !== indentId) return prev;
      if (vendorId === "common") {
        return { ...prev, indent: { ...prev.indent, commonDocuments } };
      }
      return {
        ...prev,
        indent: {
          ...prev.indent,
          commonDocuments: commonDocuments !== undefined ? commonDocuments : prev.indent.commonDocuments,
          vendors: (prev.indent.vendors || []).map((v) =>
            v.id === vendorId ? { ...v, documents } : v
          ),
        },
      };
    });
  };

  return (
    <>
      {/* Indent selection modal */}
      <Modal
        isOpen={Boolean(assignLotId)}
        onClose={() => setAssignLotId(null)}
        widthClass="w-[96%] h-[94%] !p-2"
      >
        <IndentSelection
          matches={dataSource}
          title={assignLot?.name}
          initialSelected={assignLot?.indents || []}
          onConfirm={assignSelected}
          onClose={() => setAssignLotId(null)}
          allAssignedIds={lots
            .filter((l) => l.id !== assignLotId)
            .flatMap((l) => (l.indents || []).map((i) => i.id))}
        />
      </Modal>

      {/* Vendor collaboration drawer (chat + documents) */}
      <IndentChatDrawer
        isOpen={chatDrawerState.isOpen}
        indent={chatDrawerState.indent}
        initialTab={chatDrawerState.initialTab}
        onClose={handleCloseChat}
        messages={chatMessages}
        onSendMessage={handleSendMessage}
        onUpdateDocuments={handleUpdateDocuments}
      />

      {/* 30 / 70 split; stacks on narrow screens */}
      <div className="flex-1 min-h-0 grid gap-2 grid-cols-1 md:grid-cols-[1.5fr_8.5fr] grid-rows-[minmax(140px,30%)_minmax(0,1fr)] md:grid-rows-1">
        <LotsPanel
          lots={lots}
          selectedLotId={selectedLot?.id}
          onSelect={setSelectedLotId}
          onAdd={addLot}
          onRename={renameLot}
          onRemove={removeLot}
        />

        {selectedLot ? (
          <LotWorkspace
            key={selectedLot.id}
            lot={selectedLot}
            lotIndex={selectedLotIndex}
            onOpenAssignModal={(lot) => setAssignLotId(lot.id)}
            onOpenChat={handleOpenChat}
            onOpenDrawer={handleOpenDrawer}
            onRemoveIndent={removeIndent}
            onUpdateIndent={updateIndent}
          />
        ) : (
          <section className="min-w-0 min-h-0 flex flex-col items-center justify-center gap-1 bg-white border border-dashed border-slate-300 rounded-lg p-8 text-center">
            <p className="text-sm font-medium text-slate-700">Create a lot to begin</p>
            <p className="text-xs text-slate-500">
              Add a lot on the left, then pick it to assign indents and vendors.
            </p>
          </section>
        )}
      </div>
    </>
  );
}
