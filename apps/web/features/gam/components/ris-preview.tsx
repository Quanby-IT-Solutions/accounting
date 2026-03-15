"use client";

import type { RISFormData, RISRow, RISSignatory } from "@/features/gam/types/ris-types";

interface RISPreviewProps {
  data: RISFormData;
  tableRows: RISRow[];
}

export function RISPreview({ data, tableRows }: RISPreviewProps) {
  return (
    <>
      {/* Print styles */}
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=EB+Garamond:ital,wght@0,400;0,600;1,400&family=Source+Code+Pro:wght@400;500&display=swap');

        @media print {
          .no-print { display: none !important; }
          body { background: white !important; }
          .print-container { box-shadow: none !important; margin: 0 !important; padding: 0 !important; }
        }
        body { font-family: 'EB Garamond', serif; }
        input, textarea, select { font-family: 'Source Code Pro', monospace; font-size: 11px; }
      `}</style>

      <div
        className="print-container mx-auto bg-white border border-gray-400 p-6"
        style={{ fontFamily: "'EB Garamond', serif", maxWidth: "210mm" }}
      >
        {/* Header */}
        <div className="text-right text-xs italic text-gray-500 mb-1">Appendix 63</div>
        <h2 className="text-center font-bold text-sm tracking-widest uppercase mb-4">
          REQUISITION AND ISSUE SLIP
        </h2>

        {/* Entity & Fund Cluster */}
        <div className="flex justify-between mb-1 gap-4">
          <div className="flex-1 flex items-end gap-1 text-xs">
            <span className="font-medium whitespace-nowrap">Entity Name :</span>
            <span className="border-b border-gray-500 flex-1 min-h-[16px] px-1">
              {data.entityName}
            </span>
          </div>
          <div className="flex items-end gap-1 text-xs">
            <span className="font-medium whitespace-nowrap">Fund Cluster :</span>
            <span className="border-b border-gray-500 w-40 min-h-[16px] px-1">
              {data.fundCluster}
            </span>
          </div>
        </div>

        {/* Division / Office / RCC / RIS No */}
        <div className="flex gap-4 mb-2 text-xs">
          <div className="flex-1 space-y-0.5">
            <div className="flex items-end gap-1">
              <span className="font-medium">Division :</span>
              <span className="border-b border-gray-500 flex-1 min-h-[16px] px-1">
                {data.division}
              </span>
            </div>
            <div className="flex items-end gap-1">
              <span className="font-medium">Office :</span>
              <span className="border-b border-gray-500 flex-1 min-h-[16px] px-1">
                {data.office}
              </span>
            </div>
          </div>
          <div className="flex-1 space-y-0.5">
            <div className="flex items-end gap-1">
              <span className="font-medium whitespace-nowrap">Responsibility Center Code :</span>
              <span className="border-b border-gray-500 flex-1 min-h-[16px] px-1">
                {data.rcCode}
              </span>
            </div>
            <div className="flex items-end gap-1">
              <span className="font-medium whitespace-nowrap">RIS No. :</span>
              <span className="border-b border-gray-500 flex-1 min-h-[16px] px-1">
                {data.risNo}
              </span>
            </div>
          </div>
        </div>

        {/* Table */}
        <table className="w-full border-collapse border border-gray-400 text-xs mb-2">
          <thead>
            <tr>
              <th colSpan={4} className="border border-gray-400 bg-gray-50 py-1 text-center font-semibold italic">
                Requisition
              </th>
              <th colSpan={2} className="border border-gray-400 bg-gray-50 py-1 text-center font-semibold italic">
                Stock Available?
              </th>
              <th colSpan={2} className="border border-gray-400 bg-gray-50 py-1 text-center font-semibold italic">
                Issue
              </th>
            </tr>
            <tr className="bg-gray-50">
              <th className="border border-gray-400 py-1 px-1 font-medium text-center w-16">Stock No.</th>
              <th className="border border-gray-400 py-1 px-1 font-medium text-center w-12">Unit</th>
              <th className="border border-gray-400 py-1 px-1 font-medium">Description</th>
              <th className="border border-gray-400 py-1 px-1 font-medium text-center w-16">Quantity</th>
              <th className="border border-gray-400 py-1 px-1 font-medium text-center w-12">Yes</th>
              <th className="border border-gray-400 py-1 px-1 font-medium text-center w-12">No</th>
              <th className="border border-gray-400 py-1 px-1 font-medium text-center w-16">Quantity</th>
              <th className="border border-gray-400 py-1 px-1 font-medium text-center w-20">Remarks</th>
            </tr>
          </thead>
          <tbody>
            {tableRows.length > 0 ? (
              tableRows.map((row, index) => (
                <tr key={index}>
                  <td className="border border-gray-300 py-0.5 px-1 h-7">{row.stockNo}</td>
                  <td className="border border-gray-300 py-0.5 px-1 h-7 text-center">{row.unit}</td>
                  <td className="border border-gray-300 py-0.5 px-1 h-7">{row.description}</td>
                  <td className="border border-gray-300 py-0.5 px-1 h-7 text-center">{row.quantity}</td>
                  <td className="border border-gray-300 py-0.5 px-1 h-7 text-center">{row.stockYes}</td>
                  <td className="border border-gray-300 py-0.5 px-1 h-7 text-center">{row.stockNo_}</td>
                  <td className="border border-gray-300 py-0.5 px-1 h-7 text-center">{row.issueQuantity}</td>
                  <td className="border border-gray-300 py-0.5 px-1 h-7">{row.remarks}</td>
                </tr>
              ))
            ) : (
              // Show 1 empty row when no data
              Array.from({ length: 1 }).map((_, index) => (
                <tr key={index}>
                  <td className="border border-gray-300 py-0.5 px-1 h-7"></td>
                  <td className="border border-gray-300 py-0.5 px-1 h-7"></td>
                  <td className="border border-gray-300 py-0.5 px-1 h-7"></td>
                  <td className="border border-gray-300 py-0.5 px-1 h-7"></td>
                  <td className="border border-gray-300 py-0.5 px-1 h-7"></td>
                  <td className="border border-gray-300 py-0.5 px-1 h-7"></td>
                  <td className="border border-gray-300 py-0.5 px-1 h-7"></td>
                  <td className="border border-gray-300 py-0.5 px-1 h-7"></td>
                </tr>
              ))
            )}
          </tbody>
        </table>

        {/* Purpose */}
        <div className="mb-4 text-xs">
          <div className="flex gap-2 items-start">
            <span className="font-medium pt-0.5 whitespace-nowrap">Purpose:</span>
            <div className="flex-1 border-t border-b border-gray-400 py-1 min-h-[60px]">
              {data.purpose}
            </div>
          </div>
        </div>

        {/* Signatories Table */}
        <table className="w-full border-collapse border border-gray-400 text-xs">
          <thead>
            <tr className="bg-gray-50">
              <th className="border border-gray-400 py-1 px-1 font-medium text-left w-24">Signature :</th>
              <th className="border border-gray-400 py-1 px-1 font-medium text-left">Requested by:</th>
              <th className="border border-gray-400 py-1 px-1 font-medium text-left">Approved by:</th>
              <th className="border border-gray-400 py-1 px-1 font-medium text-left">Issued by:</th>
              <th className="border border-gray-400 py-1 px-1 font-medium text-left">Received by:</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className="border border-gray-400 py-1 px-1 font-medium">Printed Name :</td>
              <td className="border border-gray-400 py-1 px-1 h-7">{data.requestedBy}</td>
              <td className="border border-gray-400 py-1 px-1 h-7">{data.approvedBy}</td>
              <td className="border border-gray-400 py-1 px-1 h-7">{data.issuedBy}</td>
              <td className="border border-gray-400 py-1 px-1 h-7">{data.receivedBy}</td>
            </tr>
            <tr>
              <td className="border border-gray-400 py-1 px-1 font-medium">Designation :</td>
              <td className="border border-gray-400 py-1 px-1 h-7">{data.requestedByDesig}</td>
              <td className="border border-gray-400 py-1 px-1 h-7">{data.approvedByDesig}</td>
              <td className="border border-gray-400 py-1 px-1 h-7">{data.issuedByDesig}</td>
              <td className="border border-gray-400 py-1 px-1 h-7">{data.receivedByDesig}</td>
            </tr>
            <tr>
              <td className="border border-gray-400 py-1 px-1 font-medium">Date :</td>
              <td className="border border-gray-400 py-1 px-1 h-7">{data.requestedByDate}</td>
              <td className="border border-gray-400 py-1 px-1 h-7">{data.approvedByDate}</td>
              <td className="border border-gray-400 py-1 px-1 h-7">{data.issuedByDate}</td>
              <td className="border border-gray-400 py-1 px-1 h-7">{data.receivedByDate}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </>
  );
}