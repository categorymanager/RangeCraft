import React from 'react';
import { ScanPoOrderMetadata, ScanSupplierGroup } from '../types';
import { getDefaultIssueDate } from '../data/scanCatalogueDefaults';

interface ScanPoPrintSheetProps {
  metadata: ScanPoOrderMetadata;
  supplierGroups: ScanSupplierGroup[];
  targetSupplier: string | 'all';
}

export const ScanPoPrintSheet: React.FC<ScanPoPrintSheetProps> = ({
  metadata,
  supplierGroups,
  targetSupplier,
}) => {
  const groupsToPrint =
    targetSupplier === 'all'
      ? supplierGroups
      : supplierGroups.filter((g) => g.supplierName === targetSupplier);

  if (groupsToPrint.length === 0) return null;

  const issueDate = metadata.issueDate || getDefaultIssueDate();
  const isDraft = metadata.orderMode === 'rep_draft';

  return (
    <div className="scan-po-print-area hidden print:block bg-white text-slate-900">
      {groupsToPrint.map((group, idx) => {
        const displayPoNumber =
          groupsToPrint.length > 1
            ? `${metadata.poNumber}-S${String(idx + 1).padStart(2, '0')}`
            : metadata.poNumber;
        const terms = group.paymentTerms || metadata.paymentTerms || 'As agreed';

        return (
          <section
            key={group.supplierName}
            className="scan-po-print-page bg-white text-slate-900 p-4 space-y-5 relative"
          >
            {/* Optional Facsimile Cover Strip when Supplier Fax is populated */}
            {group.supplierFax?.trim() && (
              <div className="border border-slate-400 bg-slate-100 px-4 py-2.5 text-xs space-y-0.5">
                <p className="font-extrabold uppercase tracking-wider text-slate-900">
                  FACSIMILE TRANSMISSION PO · TO FAX: {group.supplierFax.trim()}
                </p>
                <p className="text-slate-700">
                  ATTN: {group.supplierContact?.trim() || group.supplierName} · FROM:{' '}
                  {metadata.storeName?.trim() || 'Retail Buyer'} · REF: {displayPoNumber}
                </p>
              </div>
            )}

            {/* Rep Draft Watermark Banner */}
            {isDraft && (
              <div className="border-2 border-amber-700 bg-amber-50 px-4 py-2 text-center">
                <p className="text-xs font-extrabold uppercase tracking-[0.16em] text-amber-900">
                  DRAFT – PENDING STORE APPROVAL (REP REPLENISHMENT)
                </p>
              </div>
            )}

            {/* Header Row */}
            <div className="flex items-start justify-between border-b-2 border-slate-900 pb-4">
              <div>
                <p className="text-xl font-extrabold tracking-tight text-slate-900">
                  PURCHASE ORDER
                </p>
                <p className="text-xs text-slate-600 mt-0.5">
                  Australian Retail Scan &amp; Replenishment Order (Commercial PO — Not a Tax Invoice)
                </p>
              </div>
              <div className="text-right tabular-nums">
                <p className="text-base font-mono font-bold text-slate-900">{displayPoNumber}</p>
                <p className="text-xs text-slate-700 mt-0.5">Issue Date: {issueDate}</p>
                <p className="text-xs font-bold mt-0.5 text-slate-900">
                  Order Type: {isDraft ? 'Rep Replenishment Draft' : 'Firm Order'}
                </p>
                <p className="text-xs text-slate-700 mt-0.5">
                  Requested Delivery: {metadata.deliveryDate || 'ASAP'}
                </p>
                <p className="text-xs text-slate-700 mt-0.5">Payment Terms: {terms}</p>
              </div>
            </div>

            {/* Store & Supplier Details */}
            <div className="grid grid-cols-2 gap-6">
              <div className="border border-slate-300 rounded-lg p-3.5 space-y-1">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Buyer / Bill-To &amp; Deliver-To Store
                </p>
                <p className="text-sm font-bold text-slate-900">
                  {metadata.storeName || 'Retail Store (Not specified)'}
                </p>
                {metadata.storeAbn && (
                  <p className="text-xs text-slate-700 font-mono">
                    ABN / Account: {metadata.storeAbn}
                  </p>
                )}
                {metadata.buyerContact && (
                  <p className="text-xs text-slate-700">Buyer Contact: {metadata.buyerContact}</p>
                )}
                {metadata.storePhone && (
                  <p className="text-xs text-slate-700 font-mono">Phone: {metadata.storePhone}</p>
                )}
                {metadata.storeEmail && (
                  <p className="text-xs text-slate-700">Email: {metadata.storeEmail}</p>
                )}
                {metadata.storeAddress && (
                  <p className="text-xs text-slate-700">Billing Address: {metadata.storeAddress}</p>
                )}
                {metadata.deliveryAddress && (
                  <p className="text-xs text-slate-700 font-medium">
                    Deliver To: {metadata.deliveryAddress}
                  </p>
                )}
              </div>

              <div className="border border-slate-300 rounded-lg p-3.5 space-y-1">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Supplier / Vendor
                </p>
                <p className="text-sm font-bold text-slate-900">{group.supplierName}</p>
                {group.supplierAbn && (
                  <p className="text-xs text-slate-700 font-mono">ABN: {group.supplierAbn}</p>
                )}
                {group.supplierAccountNumber && (
                  <p className="text-xs text-slate-700 font-mono">
                    Account #: {group.supplierAccountNumber}
                  </p>
                )}
                {group.supplierContact && (
                  <p className="text-xs text-slate-700">Contact: {group.supplierContact}</p>
                )}
                {group.supplierEmail && (
                  <p className="text-xs text-slate-700">Email: {group.supplierEmail}</p>
                )}
                {group.supplierFax && (
                  <p className="text-xs text-slate-700 font-mono">Fax: {group.supplierFax}</p>
                )}
                {group.supplierPhone && (
                  <p className="text-xs text-slate-700 font-mono">Phone: {group.supplierPhone}</p>
                )}
                {group.supplierAddress && (
                  <p className="text-xs text-slate-700">Address: {group.supplierAddress}</p>
                )}
                <p className="text-xs text-slate-700 tabular-nums pt-0.5">
                  {group.lines.length} SKU lines · {group.totalCartons} cartons ({group.totalUnits}{' '}
                  units)
                </p>
              </div>
            </div>

            {/* Line Items Table */}
            <table className="w-full border-collapse text-[10px] tabular-nums">
              <thead>
                <tr className="bg-slate-100 border-y border-slate-400 text-slate-900">
                  <th className="py-2 px-2 text-left font-bold">SKU</th>
                  <th className="py-2 px-2 text-left font-bold">Barcode</th>
                  <th className="py-2 px-2 text-left font-bold">Product Description</th>
                  <th className="py-2 px-2 text-right font-bold">Pack Size</th>
                  <th className="py-2 px-2 text-right font-bold">Carton Qty</th>
                  <th className="py-2 px-2 text-right font-bold">Total Units</th>
                  <th className="py-2 px-2 text-right font-bold">Unit Cost</th>
                  <th className="py-2 px-2 text-center font-bold">GST</th>
                  <th className="py-2 px-2 text-right font-bold">Line Total (ex GST)</th>
                </tr>
              </thead>
              <tbody>
                {group.lines.map((line) => {
                  const totalUnits = line.cartonQty * Math.max(1, line.packSize);
                  const lineExGst = totalUnits * line.unitCostExGst;
                  return (
                    <tr key={line.id} className="border-b border-slate-200">
                      <td className="py-2 px-2 font-mono font-semibold">{line.sku}</td>
                      <td className="py-2 px-2 font-mono">{line.barcode}</td>
                      <td className="py-2 px-2 font-medium">
                        {line.name}
                        {(line.brand || line.uomLabel) && (
                          <span className="text-slate-500">
                            {' '}
                            ({[line.brand, line.uomLabel].filter(Boolean).join(' · ')})
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-2 text-right font-mono">{line.packSize}</td>
                      <td className="py-2 px-2 text-right font-mono font-bold">{line.cartonQty}</td>
                      <td className="py-2 px-2 text-right font-mono">{totalUnits}</td>
                      <td className="py-2 px-2 text-right font-mono">
                        ${line.unitCostExGst.toFixed(2)}
                      </td>
                      <td className="py-2 px-2 text-center">
                        {line.gstApplicable ? '10%' : 'Free'}
                      </td>
                      <td className="py-2 px-2 text-right font-mono font-semibold">
                        ${lineExGst.toFixed(2)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            {/* Notes & Financial Summary */}
            <div className="grid grid-cols-12 gap-6 pt-2">
              <div className="col-span-7 border border-slate-300 rounded-lg p-3.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                  Order &amp; Delivery Notes
                </p>
                <p className="text-xs text-slate-800 whitespace-pre-line">
                  {metadata.notes || 'Standard store receiving dock instructions apply.'}
                </p>
              </div>

              <div className="col-span-5 border border-slate-900 rounded-lg p-3.5 space-y-1.5 tabular-nums">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-600">Subtotal (ex GST)</span>
                  <span className="font-mono font-semibold">${group.subtotalExGst.toFixed(2)}</span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-600">GST (10%)</span>
                  <span className="font-mono font-semibold">${group.gstAmount.toFixed(2)}</span>
                </div>
                <div className="border-t border-slate-300 pt-1.5 flex items-center justify-between text-sm font-extrabold">
                  <span>Total Payable (inc GST)</span>
                  <span className="font-mono">${group.totalIncGst.toFixed(2)}</span>
                </div>
              </div>
            </div>

            {/* Store Manager Approval Signature Line for Rep Drafts */}
            {isDraft && (
              <div className="pt-6 border-t border-dashed border-slate-400 grid grid-cols-2 gap-8">
                <div>
                  <div className="h-8 border-b border-slate-700" />
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-600 mt-1">
                    Store Manager Approval Signature
                  </p>
                </div>
                <div>
                  <div className="h-8 border-b border-slate-700" />
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-600 mt-1">
                    Print Name &amp; Date Approved
                  </p>
                </div>
              </div>
            )}

            {/* ATO Commercial & Tax Invoice Matching Footer Note */}
            <p className="text-[9px] text-slate-500 border-t border-slate-200 pt-2">
              ATO Notice: Purchase Order only — supplier must issue a compliant Australian Tax Invoice showing
              their ABN for GST credits above $82.50 inc GST (and Buyer name/ABN for orders $1,000+ inc GST).
            </p>
          </section>
        );
      })}
    </div>
  );
};
