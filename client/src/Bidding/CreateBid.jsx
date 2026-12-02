import React, { useState, useEffect } from "react";
import Swal from "sweetalert2";
import { useCreateBidMutation, useGetBidByIdQuery, useUpdateBidMutation } from "../redux/uniformService/BiddingService";
import BidHeader from "./pages/CreateBidSteps/BidHeader";
import BidWorkspace from "./pages/CreateBidSteps/BidWorkspace";
import ReviewAndPublish from "./pages/CreateBidSteps/ReviewAndPublish";
import Modal from "../UiComponents/Modal";
import moment from "moment";
import { getCommonParams } from "../Utils/helper";
import { validateBidForPublish } from "./validateBid";
import { getLotVendors } from "./pages/CreateBidSteps/Indent/indentHelpers";

// Single-screen bid editor: header card on top, lots (30%) + selected lot's indents (70%) below.
export default function CreateBid({ editingBidId, onBackToBids }) {
  const [selectedLotId, setSelectedLotId] = useState(null); // null → first lot
  const [reviewOpen, setReviewOpen] = useState(false);
  const [bidData, setBidData] = useState({
    details: {},
    lots: [],
    terms: {}
  });
  const { branchId, userId, companyId, finYearId, userRole } = getCommonParams();

  console.log(editingBidId, "editingBidId")

  const { data: fetchedBidResponse, isLoading: isLoadingBid } = useGetBidByIdQuery(editingBidId, {
    skip: !editingBidId,
  });

  useEffect(() => {
    const data = fetchedBidResponse?.data;
    setBidData({
      id: data?.id,
      bidNo: data?.bidNo || data?.docId || "",
      docId: data?.docId || "New",
      bidTitle: data?.name || "",
      date: data?.createdAt ? moment.utc(data.createdAt).format("YYYY-MM-DD") : moment.utc(new Date()).format("YYYY-MM-DD"),
      status: data?.status,
      queryDeadline: data?.queryDeadline ? String(data?.queryDeadline).slice(0, 10) : "",
      submissionDeadline: data?.submissionDeadline ? String(data?.submissionDeadline).slice(0, 10) : "",
      termsTemplate: data?.termsTemplate || "Standard Yarn Terms",
      paymentPolicy: data?.description || "",
      terms: {
        queryDeadline: data?.queryDeadline ? String(data?.queryDeadline).slice(0, 10) : "",
        submissionDeadline: data?.submissionDeadline ? String(data?.submissionDeadline).slice(0, 10) : "",
        termsTemplate: data?.termsTemplate || "Standard Yarn Terms",
        paymentPolicy: data?.description || "",
      },
      lots: data?.BiddingLots?.map((lot, idx) => ({
        id: lot?.id,
        lotNumber: lot?.lotNumber || String(idx + 1),
        name: lot?.name || `Lot ${lot?.lotNumber || idx + 1}`,
        indents: lot?.BiddingIndent?.map((ind) => {
          const custom = ind?.customData || {};
          const dbAttachments = (ind?.biddingIndentAttachments || []).map((att) => ({
            id: att.id,
            title: att.name || att.fileName,
            name: att.name || att.fileName,
            fileName: att.fileName,
            filePath: att.filePath,
            category: "TDS",
            version: "1.0",
            status: "Up to Date",
            updatedAt: att.date ? new Date(att.date).toLocaleDateString("en-GB") : "Recently",
            uploadedBy: "Vendor",
          }));
          return {
            id: ind?.indentItemId || ind?.id,
            biddingIndentId: ind?.id,
            indentId: ind?.indentId,
            indentItemId: ind?.indentItemId,
            docId: custom?.docId || ind?.indentId,
            department: custom?.department || "Knitting",
            requiredBy: custom?.requiredBy || "",
            item_name: custom?.item_name || ind?.Item?.name || "Item",
            qty: ind?.qty || 0,
            uom: ind?.Uom?.name || "KGS",
            category: ind?.indentType || "Yarn",
            commonDocuments: dbAttachments.length > 0 ? dbAttachments : (custom?.commonDocuments || []),
            vendors: ind?.BiddingIndentvendors?.map((v) => ({
              id: v?.vendorId,
              vendorId: v?.vendorId,
              name: v?.Vendor?.name || `Vendor #${v?.vendorId}`,
              label: v?.Vendor?.name || `Vendor #${v?.vendorId}`,
              status: v?.status || "INVITED",
              documents:
                dbAttachments.length > 0
                  ? dbAttachments
                  : ((custom?.vendorDocuments || []).find((vd) => vd?.vendorId === v?.vendorId)?.documents || []),
            })) || [],
            ...(custom.specs || {}),
          };
        }) || [],
      })) || [],
    });

  }, [fetchedBidResponse]);

  const [createBid, { isLoading: isCreating }] = useCreateBidMutation();
  const [updateBid, { isLoading: isUpdating }] = useUpdateBidMutation();

  // Anything past DRAFT (published, closing, awarded, ...) is read-only.
  const isLocked = Boolean(bidData.status) && String(bidData.status).toUpperCase() !== "DRAFT";

  // Returns true when the bid can be published; otherwise lists the problems and selects the first lot affected.
  const checkPublishable = async () => {
    const { valid, issues } = validateBidForPublish(bidData);
    if (valid) return true;
    const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
    await Swal.fire({
      icon: "warning",
      title: "Complete these before publishing",
      html: `<ul style="text-align:left;font-size:13px;line-height:1.6;padding-left:18px;list-style:disc">${issues
        .map((i) => `<li>${esc(i.message)}</li>`)
        .join("")}</ul>`,
      confirmButtonText: "Fix now",
    });
    const firstLotIssue = issues.find((i) => i.lotId !== undefined);
    if (firstLotIssue) setSelectedLotId(firstLotIssue.lotId);
    return false;
  };

  const handlePublishClick = async () => {
    if (isLocked) return;
    if (await checkPublishable()) setReviewOpen(true);
  };

  const handleSaveDraft = async (isPublishing = false) => {
    if (isLocked) return;

    if (isPublishing && !(await checkPublishable())) return;

    // Even a draft needs at least one item (indent) in some lot
    const hasItem = (bidData.lots || []).some((lot) => (lot.indents || []).length > 0);
    if (!hasItem) {
      await Swal.fire({
        icon: "warning",
        title: "Add at least one item",
        text: "Create a lot and assign at least one indent to it before saving.",
        confirmButtonText: "OK",
      });
      return;
    }

    try {
      const allFiles = [];
      const sanitizedLots = (bidData.lots || []).map((lot) => ({
        ...lot,
        indents: (lot.indents || []).map((ind) => {
          const biddingIndentId = ind.biddingIndentId || ind.id;
          const cleanDoc = (doc) => {
            if (doc.file instanceof File) {
              allFiles.push(doc.file);
            }
            const { file, ...rest } = doc;
            return {
              ...rest,
              biddingIndentId,
              fileName: doc.file instanceof File ? doc.file.name : (doc.fileName || doc.title),
            };
          };

          return {
            ...ind,
            commonDocuments: (ind.commonDocuments || []).map(cleanDoc),
            vendors: (ind.vendors || []).map((v) => ({
              ...v,
              documents: (v.documents || []).map(cleanDoc),
            })),
          };
        }),
      }));

      let payload;
      if (allFiles.length > 0) {
        const formData = new FormData();
        formData.append("status", isPublishing ? "PUBLISHED" : (bidData.status || "DRAFT"));
        formData.append("branchId", branchId || "");
        formData.append("userId", userId || "");
        formData.append("companyId", companyId || "");
        formData.append("finYearId", finYearId || "");
        formData.append("userRole", userRole || "Admin");
        formData.append("name", bidData.bidTitle || bidData.name || "");
        formData.append("docId", bidData.docId || "");
        formData.append("bidNo", bidData.bidNo || "");
        formData.append("lots", JSON.stringify(sanitizedLots));
        formData.append("details", JSON.stringify(bidData.details || {}));
        formData.append("terms", JSON.stringify(bidData.terms || {}));

        allFiles.forEach((f) => {
          formData.append("images", f);
        });

        payload = { formData };
      } else {
        payload = {
          ...bidData,
          lots: sanitizedLots,
          status: isPublishing ? "PUBLISHED" : (bidData.status || "DRAFT"),
          branchId,
          userId,
          companyId,
          finYearId,
          userRole,
        };
      }

      let result;
      if (bidData.id) {
        result = await updateBid({ id: bidData.id, ...payload }).unwrap();
      } else {
        result = await createBid(payload).unwrap();
      }

      // The server answers HTTP 200 with statusCode 1 for business-rule failures (e.g. indent already in another bid)
      if (result?.statusCode && result.statusCode !== 0) {
        await Swal.fire({
          icon: "error",
          title: "Cannot save",
          text: result.message || "The bid could not be saved.",
        });
        return;
      }

      const savedId = result?.data?.id;
      if (savedId) {
        setBidData((prev) => ({
          ...prev,
          id: savedId,
          status: result.data.status || payload.status,
        }));
      }

      Swal.fire({
        icon: "success",
        title: isPublishing ? "Bid Published Successfully!" : "Progress Saved as Draft",
        text: isPublishing
          ? "Bid has been published and vendors have been notified."
          : `Draft #${savedId || bidData.id || ''} saved. You can continue editing or return anytime.`,
        timer: 2000,
        showConfirmButton: false,
        toast: true,
        position: "top-end",
      });

      // After any successful save, close the editor and go back to the reports page.
      if (onBackToBids) onBackToBids();
    } catch (err) {
      console.error("Error saving bid:", err);
      Swal.fire({
        icon: "error",
        title: "Save Failed",
        text: err?.data?.message || err?.message || "Failed to save bid. Please check the fields.",
      });
    }
  };

  const lots = bidData.lots || [];
  const allIndents = lots.flatMap((l) => l.indents || []);
  const totalVendors = getLotVendors(allIndents).length;
  const saving = isCreating || isUpdating;

  return (
    <div className="animate-in fade-in duration-500 w-full h-full min-h-0 flex flex-col gap-2 p-1.5">
      {isLocked && (
        <div className="shrink-0 flex items-center gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800">
          <span aria-hidden="true">🔒</span>
          This bid is {String(bidData.status).toLowerCase()} and can no longer be edited.
        </div>
      )}

      {/* A disabled fieldset turns every input, select and button inside it read-only. */}
      <fieldset disabled={isLocked} className="m-0 min-w-0 border-0 p-0 flex-1 min-h-0 flex flex-col gap-2">
        <BidHeader bidData={bidData} setBidData={setBidData} />
        <BidWorkspace
          bidData={bidData}
          setBidData={setBidData}
          selectedLotId={selectedLotId}
          setSelectedLotId={setSelectedLotId}
        />
      </fieldset>

      {/* Footer */}
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 bg-white border border-[#9DB8F1] rounded-lg shadow-sm px-3 py-1.5">
        <span className="text-xs text-slate-500 tabular-nums">
          <b className="font-semibold text-slate-700">{bidData.status || "Draft"}</b>
          {bidData.id ? ` · #${bidData.id}` : ""} · {lots.length} {lots.length === 1 ? "lot" : "lots"} ·{" "}
          {allIndents.length} {allIndents.length === 1 ? "indent" : "indents"} · {totalVendors}{" "}
          {totalVendors === 1 ? "vendor" : "vendors"}
        </span>

        <div className="flex items-center gap-2.5">
          {isLocked ? (
            <button
              type="button"
              onClick={onBackToBids}
              className="px-5 py-1.5 bg-slate-700 text-white rounded-md font-medium hover:bg-slate-800 transition-colors shadow-sm text-sm cursor-pointer"
            >
              Back to reports
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => handleSaveDraft(false)}
                disabled={saving}
                className="px-4 py-1.5 border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-medium rounded-md text-sm transition-colors shadow-sm flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                title="Save current progress as draft in database"
              >
                <svg className="w-4 h-4 text-slate-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7H5a2 2 0 00-2 2v9a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-3m-1 4l-3 3m0 0l-3-3m3 3V4" />
                </svg>
                <span>{saving ? "Saving..." : bidData.id ? "Save Changes" : "Save as Draft"}</span>
              </button>
              <button
                type="button"
                onClick={handlePublishClick}
                disabled={saving}
                className="px-5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-md font-medium transition-colors shadow-sm text-sm flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                </svg>
                <span>Publish Bid</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Review dialog shown before publishing */}
      <Modal isOpen={reviewOpen} onClose={() => setReviewOpen(false)} widthClass="w-[92%] max-w-5xl h-[90%] !p-0">
        <div className="h-full flex flex-col min-h-0">
          <div className="flex-1 min-h-0 overflow-y-auto p-4">
            <ReviewAndPublish bidData={bidData} setBidData={setBidData} />
          </div>
          <div className="shrink-0 flex items-center justify-end gap-2.5 px-4 py-2.5 border-t border-slate-200 bg-slate-50">
            <button
              type="button"
              onClick={() => setReviewOpen(false)}
              className="px-4 py-1.5 border border-slate-300 bg-white rounded-md text-slate-700 font-medium hover:bg-slate-50 text-sm"
            >
              Keep editing
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={async () => {
                setReviewOpen(false);
                await handleSaveDraft(true);
              }}
              className="px-5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-md font-medium text-sm disabled:opacity-50"
            >
              {saving ? "Publishing..." : "Confirm & Publish"}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
