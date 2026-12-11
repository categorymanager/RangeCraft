import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { ScanPoOrderMetadata, ScanSupplierGroup } from '../types';
import { trackExportDownload } from './analytics';
import { getDefaultIssueDate } from '../data/scanCatalogueDefaults';

function formatPoDisplayNumber(
  metadata: ScanPoOrderMetadata,
  index: number,
  totalGroups: number
): string {
  const base = metadata.poNumber.trim() || 'PO-DRAFT';
  return totalGroups > 1 ? `${base}-S${String(index + 1).padStart(2, '0')}` : base;
}

function safeFilePart(value: string): string {
  return value.replace(/[^a-z0-9]/gi, '_').replace(/_+/g, '_').replace(/^_|_$/g, '') || 'Order';
}

/**
 * 1. Direct PDF Purchase Order Download (A4 Australian Commercial & Fax-Ready Format)
 */
export function downloadScanPoPdf(
  metadata: ScanPoOrderMetadata,
  groups: ScanSupplierGroup[],
  customFilename?: string
): void {
  if (groups.length === 0) return;

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const issueDate = metadata.issueDate || getDefaultIssueDate();
  const isDraft = metadata.orderMode === 'rep_draft';

  groups.forEach((group, idx) => {
    if (idx > 0) doc.addPage();

    const poRef = formatPoDisplayNumber(metadata, idx, groups.length);
    const terms = group.paymentTerms || metadata.paymentTerms || 'As agreed';
    let y = 14;

    // Optional Fax Cover Header Strip when supplier Fax is populated
    if (group.supplierFax?.trim()) {
      doc.setFillColor(241, 245, 249);
      doc.setDrawColor(148, 163, 184);
      doc.rect(14, y, 182, 12, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(15, 23, 42);
      doc.text(`FACSIMILE TRANSMISSION PO · TO FAX: ${group.supplierFax.trim()}`, 17, y + 4.8);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.text(
        `ATTN: ${group.supplierContact?.trim() || group.supplierName}  |  FROM: ${
          metadata.storeName?.trim() || 'Retail Store'
        }  |  REF: ${poRef}`,
        17,
        y + 9.4
      );
      y += 16;
    }

    // Rep Draft Banner
    if (isDraft) {
      doc.setFillColor(254, 243, 199);
      doc.setDrawColor(180, 83, 9);
      doc.rect(14, y, 182, 9, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(120, 53, 15);
      doc.text('DRAFT – PENDING STORE APPROVAL (REP REPLENISHMENT)', 105, y + 5.8, {
        align: 'center',
      });
      y += 13;
    }

    // Header Title + PO Block
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(17);
    doc.text('PURCHASE ORDER', 14, y + 4);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    doc.text('Australian Retail Replenishment Order (Commercial PO — Not a Tax Invoice)', 14, y + 9);

    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text(poRef, 196, y + 3, { align: 'right' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.text(`Issue Date: ${issueDate}`, 196, y + 7.5, { align: 'right' });
    doc.text(`Delivery: ${metadata.deliveryDate || 'ASAP'}`, 196, y + 11.8, { align: 'right' });
    doc.text(`Terms: ${terms}`, 196, y + 16.1, { align: 'right' });

    y += 20;
    doc.setDrawColor(15, 23, 42);
    doc.setLineWidth(0.5);
    doc.line(14, y, 196, y);
    y += 5;

    // Two-column Buyer & Supplier Info Boxes
    const leftLines: string[] = [
      metadata.storeName?.trim() || 'Buyer / Store Name: (Not specified)',
      metadata.storeAbn?.trim() ? `ABN / Account: ${metadata.storeAbn.trim()}` : '',
      metadata.buyerContact?.trim() ? `Buyer Contact: ${metadata.buyerContact.trim()}` : '',
      metadata.storePhone?.trim() ? `Phone: ${metadata.storePhone.trim()}` : '',
      metadata.storeEmail?.trim() ? `Email: ${metadata.storeEmail.trim()}` : '',
      metadata.storeAddress?.trim() ? `Billing: ${metadata.storeAddress.trim()}` : '',
      metadata.deliveryAddress?.trim() ? `Deliver To: ${metadata.deliveryAddress.trim()}` : '',
    ].filter(Boolean);

    const rightLines: string[] = [
      group.supplierName,
      group.supplierAbn?.trim() ? `ABN: ${group.supplierAbn.trim()}` : '',
      group.supplierAccountNumber?.trim()
        ? `Account #: ${group.supplierAccountNumber.trim()}`
        : '',
      group.supplierContact?.trim() ? `Attn: ${group.supplierContact.trim()}` : '',
      group.supplierEmail?.trim() ? `Email: ${group.supplierEmail.trim()}` : '',
      group.supplierFax?.trim() ? `Fax: ${group.supplierFax.trim()}` : '',
      group.supplierPhone?.trim() ? `Phone: ${group.supplierPhone.trim()}` : '',
      group.supplierAddress?.trim() ? `Address: ${group.supplierAddress.trim()}` : '',
    ].filter(Boolean);

    const boxHeight = Math.max(28, Math.max(leftLines.length, rightLines.length) * 4.5 + 10);
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.3);
    doc.roundedRect(14, y, 88, boxHeight, 2, 2, 'S');
    doc.roundedRect(108, y, 88, boxHeight, 2, 2, 'S');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text('BUYER / BILL-TO & DELIVER-TO', 17, y + 5);
    doc.text('SUPPLIER / VENDOR', 111, y + 5);

    doc.setTextColor(15, 23, 42);
    leftLines.forEach((line, i) => {
      doc.setFont('helvetica', i === 0 ? 'bold' : 'normal');
      doc.setFontSize(i === 0 ? 9.5 : 8);
      doc.text(doc.splitTextToSize(line, 82)[0], 17, y + 10 + i * 4.4);
    });
    rightLines.forEach((line, i) => {
      doc.setFont('helvetica', i === 0 ? 'bold' : 'normal');
      doc.setFontSize(i === 0 ? 9.5 : 8);
      doc.text(doc.splitTextToSize(line, 82)[0], 111, y + 10 + i * 4.4);
    });

    y += boxHeight + 6;

    // Line Items Table
    const tableBody = group.lines.map((line) => {
      const units = line.cartonQty * Math.max(1, line.packSize);
      const lineEx = units * line.unitCostExGst;
      const desc = [line.name, line.brand, line.uomLabel].filter(Boolean).join(' · ');
      return [
        line.sku || '—',
        line.barcode || '—',
        desc,
        String(line.packSize),
        String(line.cartonQty),
        String(units),
        `$${line.unitCostExGst.toFixed(2)}`,
        line.gstApplicable ? '10%' : 'Free',
        `$${lineEx.toFixed(2)}`,
      ];
    });

    autoTable(doc, {
      startY: y,
      head: [
        ['SKU', 'Barcode', 'Description', 'Pack', 'Ctn', 'Units', 'Unit (ex)', 'GST', 'Total (ex)'],
      ],
      body: tableBody,
      margin: { left: 14, right: 14 },
      styles: { fontSize: 7.5, cellPadding: 2, textColor: [15, 23, 42] },
      headStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold' },
      columnStyles: {
        3: { halign: 'right' },
        4: { halign: 'right', fontStyle: 'bold' },
        5: { halign: 'right' },
        6: { halign: 'right' },
        7: { halign: 'center' },
        8: { halign: 'right', fontStyle: 'bold' },
      },
    });

    const finalY = ((doc as any).lastAutoTable?.finalY || y + 30) + 6;

    // Notes + Totals Block
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(14, finalY, 108, 26, 2, 2, 'S');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text('ORDER & RECEIVING NOTES', 17, finalY + 5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(30, 41, 59);
    const noteLines = doc.splitTextToSize(
      metadata.notes?.trim() || 'Standard store receiving dock instructions apply.',
      102
    );
    doc.text(noteLines.slice(0, 4), 17, finalY + 10);

    doc.setDrawColor(15, 23, 42);
    doc.roundedRect(128, finalY, 68, 26, 2, 2, 'S');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.text('Subtotal (ex GST)', 131, finalY + 6.5);
    doc.text(`$${group.subtotalExGst.toFixed(2)}`, 193, finalY + 6.5, { align: 'right' });
    doc.text('GST (10%)', 131, finalY + 12.5);
    doc.text(`$${group.gstAmount.toFixed(2)}`, 193, finalY + 12.5, { align: 'right' });
    doc.setDrawColor(203, 213, 225);
    doc.line(131, finalY + 15.5, 193, finalY + 15.5);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.text('Total Payable (inc GST)', 131, finalY + 21.5);
    doc.text(`$${group.totalIncGst.toFixed(2)} AUD`, 193, finalY + 21.5, { align: 'right' });

    let footerY = finalY + 32;

    if (isDraft) {
      doc.setDrawColor(100, 116, 139);
      doc.line(14, footerY + 10, 96, footerY + 10);
      doc.line(112, footerY + 10, 196, footerY + 10);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(71, 85, 105);
      doc.text('STORE MANAGER APPROVAL SIGNATURE', 14, footerY + 14);
      doc.text('PRINT NAME & DATE APPROVED', 112, footerY + 14);
      footerY += 18;
    }

    // ATO Commercial Compliance Note
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    const atoNote =
      'ATO Notice: This document is a commercial Purchase Order (not a Tax Invoice). Suppliers must issue a valid Australian Tax Invoice showing their ABN for GST claims >$82.50 inc GST (and Buyer ABN/identity for orders >=$1,000 inc GST).';
    doc.text(doc.splitTextToSize(atoNote, 182), 14, Math.min(282, footerY + 4));
  });

  const fileLabel =
    groups.length === 1 ? safeFilePart(groups[0].supplierName) : 'All_Suppliers';
  const filename = customFilename || `${safeFilePart(metadata.poNumber)}_${fileLabel}.pdf`;
  doc.save(filename);
  trackExportDownload('store_scan_po', 'pdf', filename);
}

/**
 * 2. True Multi-Sheet Excel (.xlsx) Workbook Export
 */
export function downloadScanPoExcel(
  metadata: ScanPoOrderMetadata,
  groups: ScanSupplierGroup[],
  customFilename?: string
): void {
  if (groups.length === 0) return;

  const issueDate = metadata.issueDate || getDefaultIssueDate();
  const orderModeLabel =
    metadata.orderMode === 'rep_draft' ? 'Rep Draft - Pending Store Approval' : 'Firm Order';

  const summaryRows = groups.map((g, idx) => ({
    'PO Reference': formatPoDisplayNumber(metadata, idx, groups.length),
    'Order Mode': orderModeLabel,
    'Issue Date': issueDate,
    'Requested Delivery': metadata.deliveryDate || 'ASAP',
    'Payment Terms': g.paymentTerms || metadata.paymentTerms || '',
    'Buyer Store Name': metadata.storeName || '',
    'Buyer ABN': metadata.storeAbn || '',
    'Buyer Contact': metadata.buyerContact || '',
    'Buyer Phone': metadata.storePhone || '',
    'Buyer Email': metadata.storeEmail || '',
    'Billing Address': metadata.storeAddress || '',
    'Delivery Address': metadata.deliveryAddress || '',
    'Supplier Name': g.supplierName,
    'Supplier ABN': g.supplierAbn || '',
    'Supplier Account #': g.supplierAccountNumber || '',
    'Supplier Contact': g.supplierContact || '',
    'Supplier Email': g.supplierEmail || '',
    'Supplier Fax': g.supplierFax || '',
    'Supplier Phone': g.supplierPhone || '',
    'Supplier Address': g.supplierAddress || '',
    'SKU Lines': g.lines.length,
    'Total Cartons': g.totalCartons,
    'Total Units': g.totalUnits,
    'Subtotal (ex GST AUD)': g.subtotalExGst,
    'GST (10% AUD)': g.gstAmount,
    'Total Payable (inc GST AUD)': g.totalIncGst,
    'Order Notes': metadata.notes || '',
  }));

  const lineRows = groups.flatMap((g, idx) => {
    const poRef = formatPoDisplayNumber(metadata, idx, groups.length);
    return g.lines.map((l) => {
      const units = l.cartonQty * Math.max(1, l.packSize);
      const lineEx = Number((units * l.unitCostExGst).toFixed(2));
      const gst = Number((l.gstApplicable ? lineEx * 0.1 : 0).toFixed(2));
      return {
        'PO Reference': poRef,
        'Order Mode': orderModeLabel,
        'Issue Date': issueDate,
        'Delivery Date': metadata.deliveryDate || 'ASAP',
        'Buyer Store': metadata.storeName || '',
        'Buyer ABN': metadata.storeAbn || '',
        'Supplier Name': g.supplierName,
        'Supplier ABN': g.supplierAbn || '',
        'Supplier Email': g.supplierEmail || '',
        'Supplier Fax': g.supplierFax || '',
        'Supplier Phone': g.supplierPhone || '',
        'SKU': l.sku,
        'Barcode': l.barcode,
        'Product Name': l.name,
        'Brand': l.brand || '',
        'Net Weight / UOM': l.uomLabel || '',
        'Category': l.category || '',
        'Pack Size (u/ctn)': l.packSize,
        'Carton Qty': l.cartonQty,
        'Total Units': units,
        'Unit Cost (ex GST)': Number(l.unitCostExGst.toFixed(2)),
        'GST Rate': l.gstApplicable ? '10%' : '0% (GST-Free)',
        'Line Total (ex GST)': lineEx,
        'Line GST': gst,
        'Line Total (inc GST)': Number((lineEx + gst).toFixed(2)),
      };
    });
  });

  const wb = XLSX.utils.book_new();
  const wsSummary = XLSX.utils.json_to_sheet(summaryRows);
  const wsLines = XLSX.utils.json_to_sheet(lineRows);
  XLSX.utils.book_append_sheet(wb, wsSummary, 'PO Summary');
  XLSX.utils.book_append_sheet(wb, wsLines, 'Order Line Items');

  const fileLabel =
    groups.length === 1 ? safeFilePart(groups[0].supplierName) : 'All_Suppliers';
  const filename = customFilename || `${safeFilePart(metadata.poNumber)}_${fileLabel}.xlsx`;
  XLSX.writeFile(wb, filename);
  trackExportDownload('store_scan_po', 'xlsx', filename);
}

/**
 * 3. Enhanced CSV Export (with Australian Buyer & Supplier Legal/Fax Fields)
 */
export function downloadScanPoCsv(
  metadata: ScanPoOrderMetadata,
  groups: ScanSupplierGroup[],
  customFilename?: string
): void {
  if (groups.length === 0) return;
  const issueDate = metadata.issueDate || getDefaultIssueDate();

  const header = [
    'PO Number',
    'Issue Date',
    'Order Mode',
    'Store Name',
    'Store ABN',
    'Buyer Contact',
    'Store Email',
    'Delivery Address',
    'Delivery Date',
    'Payment Terms',
    'Supplier Name',
    'Supplier ABN',
    'Supplier Email',
    'Supplier Fax',
    'Supplier Phone',
    'SKU',
    'Barcode',
    'Product Name',
    'Brand',
    'UOM',
    'Pack Size',
    'Carton Qty',
    'Total Units',
    'Unit Cost (ex GST)',
    'GST Rate',
    'Line Total (ex GST)',
    'Line GST',
    'Line Total (inc GST)',
  ];

  const rows = groups.flatMap((group, idx) => {
    const poRef = formatPoDisplayNumber(metadata, idx, groups.length);
    return group.lines.map((l) => {
      const units = l.cartonQty * l.packSize;
      const lineEx = units * l.unitCostExGst;
      const gst = l.gstApplicable ? lineEx * 0.1 : 0;
      return [
        poRef,
        issueDate,
        metadata.orderMode === 'rep_draft' ? 'Rep Draft - Pending Store Approval' : 'Firm Order',
        metadata.storeName,
        metadata.storeAbn,
        metadata.buyerContact || '',
        metadata.storeEmail,
        metadata.deliveryAddress || '',
        metadata.deliveryDate,
        group.paymentTerms || metadata.paymentTerms || '',
        group.supplierName,
        group.supplierAbn || '',
        group.supplierEmail || '',
        group.supplierFax || '',
        group.supplierPhone || '',
        l.sku,
        l.barcode,
        l.name,
        l.brand || '',
        l.uomLabel || '',
        l.packSize,
        l.cartonQty,
        units,
        l.unitCostExGst.toFixed(2),
        l.gstApplicable ? '10%' : '0%',
        lineEx.toFixed(2),
        gst.toFixed(2),
        (lineEx + gst).toFixed(2),
      ];
    });
  });

  const csvContent = [header, ...rows]
    .map((cols) => cols.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','))
    .join('\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const fileLabel =
    groups.length === 1 ? safeFilePart(groups[0].supplierName) : 'All_Suppliers';
  const filename = customFilename || `${safeFilePart(metadata.poNumber)}_${fileLabel}.csv`;
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  trackExportDownload('store_scan_po', 'csv', filename);
}

/**
 * 4. Plain-Text Formatted PO Summary (for Clipboard Copy, Web Share, Email Body, SMS/WhatsApp)
 */
export function buildScanPoShareText(
  metadata: ScanPoOrderMetadata,
  groups: ScanSupplierGroup[]
): string {
  const issueDate = metadata.issueDate || getDefaultIssueDate();
  const orderTypeLabel =
    metadata.orderMode === 'rep_draft'
      ? 'Rep Replenishment Draft (Pending Store Approval)'
      : 'Firm Order';

  return groups
    .map((group, idx) => {
      const poRef = formatPoDisplayNumber(metadata, idx, groups.length);
      const terms = group.paymentTerms || metadata.paymentTerms || '';
      const tableRows = group.lines.map((l) => {
        const units = l.cartonQty * l.packSize;
        const lineEx = units * l.unitCostExGst;
        return `${l.sku} | ${l.barcode} | ${l.name} | ${l.packSize}/ctn | ${l.cartonQty} ctn (${units} u) | $${l.unitCostExGst.toFixed(2)} | ${
          l.gstApplicable ? '10% GST' : 'GST-Free'
        } | $${lineEx.toFixed(2)}`;
      });

      return [
        `PURCHASE ORDER: ${poRef}`,
        `Order Type: ${orderTypeLabel}`,
        `Issue Date: ${issueDate} | Requested Delivery: ${metadata.deliveryDate || 'ASAP'}`,
        terms ? `Payment Terms: ${terms}` : '',
        `Buyer Store: ${metadata.storeName || 'Retail Store'}${
          metadata.storeAbn ? ` (ABN: ${metadata.storeAbn})` : ''
        }`,
        metadata.buyerContact || metadata.storePhone || metadata.storeEmail
          ? `Buyer Contact: ${[metadata.buyerContact, metadata.storePhone, metadata.storeEmail]
              .filter(Boolean)
              .join(' · ')}`
          : '',
        metadata.deliveryAddress ? `Delivery Address: ${metadata.deliveryAddress}` : '',
        `Supplier: ${group.supplierName}${group.supplierAbn ? ` (ABN: ${group.supplierAbn})` : ''}${
          group.supplierAccountNumber ? ` · Acc#: ${group.supplierAccountNumber}` : ''
        }`,
        group.supplierEmail || group.supplierFax || group.supplierPhone
          ? `Supplier Dispatch: ${[
              group.supplierEmail ? `Email: ${group.supplierEmail}` : '',
              group.supplierFax ? `Fax: ${group.supplierFax}` : '',
              group.supplierPhone ? `Phone: ${group.supplierPhone}` : '',
            ]
              .filter(Boolean)
              .join(' | ')}`
          : '',
        '',
        'SKU | Barcode | Product | Pack | Qty | Unit Cost (ex GST) | GST | Line Total (ex GST)',
        '------------------------------------------------------------------------------------',
        ...tableRows,
        '------------------------------------------------------------------------------------',
        `Subtotal (ex GST): $${group.subtotalExGst.toFixed(2)} AUD`,
        `GST (10%): $${group.gstAmount.toFixed(2)} AUD`,
        `Total Payable (inc GST): $${group.totalIncGst.toFixed(2)} AUD`,
        metadata.notes ? `Order Notes: ${metadata.notes}` : '',
        metadata.orderMode === 'rep_draft'
          ? 'NOTE: Rep Replenishment Draft pending Store Manager approval.'
          : '',
      ]
        .filter((line, i, arr) => line !== '' || (i > 0 && arr[i - 1] !== ''))
        .join('\n');
    })
    .join('\n\n====================================================================================\n\n');
}

export function buildScanPoMailtoUrl(
  metadata: ScanPoOrderMetadata,
  group: ScanSupplierGroup,
  recipientMode: 'supplier' | 'store' | 'both'
): { mailtoUrl: string; toList: string[] } {
  const supplierEmail = group.supplierEmail?.trim() || '';
  const storeEmail = metadata.storeEmail?.trim() || '';

  let toList: string[] = [];
  if (recipientMode === 'supplier' && supplierEmail) toList = [supplierEmail];
  else if (recipientMode === 'store' && storeEmail) toList = [storeEmail];
  else if (recipientMode === 'both') {
    toList = [supplierEmail, storeEmail].filter(Boolean);
  }

  const subject = `Purchase Order ${metadata.poNumber} - ${metadata.storeName || 'Store'} (${group.supplierName})`;
  const body = buildScanPoShareText(metadata, [group]);
  const mailtoUrl = `mailto:${encodeURIComponent(toList.join(','))}?subject=${encodeURIComponent(
    subject
  )}&body=${encodeURIComponent(body)}`;

  return { mailtoUrl, toList };
}
