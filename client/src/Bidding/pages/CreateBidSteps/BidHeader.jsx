import React from "react";
import { ReusableInput, ReusableInputNew } from "../../../Inputs";
import SearchableTableCellSelect from "../../../HostelStore/Components/ReusableComponents/SearchableTableCellSelect";
import { useGetTermsandCondtionsQuery } from "../../../redux/uniformService/TermsAndContionService";

/**
 * Top card of the single-screen bid editor:
 * Bid No | Bid Date | Bid Title | Submission Deadline | Terms and Conditions
 */
export default function BidHeader({ bidData, setBidData }) {
  const handleChange = (e) => {
    const { name, value } = e.target;
    setBidData((prev) => ({ ...prev, [name]: value }));
  };

  const { data: termsList } = useGetTermsandCondtionsQuery({});
  const termOptions = (termsList?.data?.filter((i) => i.active) || []).map((item) => ({
    value: item.id,
    label: item?.name || "",
  }));

  return (
    <section
      aria-label="Bid header"
      className="shrink-0 bg-white border border-[#9DB8F1] rounded-lg shadow-sm px-3 py-2.5"
    >
      <div className="grid grid-cols-12 gap-x-3 gap-y-2">
        <div className="col-span-6 md:col-span-2 min-w-0">
          <ReusableInput label="Bid No" readOnly value={bidData.docId || "New"} disabled />
        </div>
        <div className="col-span-6 md:col-span-2 min-w-0">
          <ReusableInput
            label="Bid Date"
            type="date"
            value={bidData.date || ""}
            required
            readOnly
            disabled
          />
        </div>
        <div className="col-span-12 md:col-span-3 min-w-0">
          <ReusableInputNew
            label="Bid Title"
            placeholder="Enter bid title"
            value={bidData.bidTitle}
            name="bidTitle"
            setValue={handleChange}
          />
        </div>
        <div className="col-span-12 sm:col-span-6 md:col-span-2 min-w-0">
          <ReusableInputNew
            type="date"
            label="Submission Deadline"
            value={bidData.submissionDeadline}
            name="submissionDeadline"
            setValue={handleChange}
          />
        </div>
        <div className="col-span-12 sm:col-span-6 md:col-span-3 min-w-0">
          <SearchableTableCellSelect
            name="Terms and Conditions"
            value={bidData.termId}
            options={termOptions}
            onChange={(nextValue) => {
              setBidData((prev) => ({ ...prev, termId: nextValue }));
            }}
            className={""}
          />
        </div>
      </div>
    </section>
  );
}
