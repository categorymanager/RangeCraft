import {
  Product,
  ScanCatalogueItem,
  ScanPoHistoryEntry,
  ScanPoLineItem,
  ScanPoOrderMetadata,
  ScanSupplierGroup,
  ScanSupplierProfile,
} from '../types';

export const SCAN_CATALOGUE_STORAGE_KEY = 'rangecraft_scan_catalogue_v1';
export const SCAN_PO_DRAFT_STORAGE_KEY = 'rangecraft_scan_po_draft_v1';
export const SCAN_PO_HISTORY_STORAGE_KEY = 'rangecraft_scan_po_history_v1';
export const SCAN_SUPPLIER_PROFILES_STORAGE_KEY = 'rangecraft_scan_supplier_profiles_v1';
export const UNASSIGNED_SUPPLIER_LABEL = 'Unassigned Supplier (Draft)';

export const INITIAL_AU_SCAN_CATALOGUE: ScanCatalogueItem[] = [];

function hasActiveWorkspaceSession(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return Boolean(localStorage.getItem('rangecraft_active_uid_v1'));
  } catch {
    return false;
  }
}

export function normalizeBarcode(raw: string): string {
  const trimmed = raw.replace(/\s+/g, '').trim();
  if (!trimmed) return '';
  // If numeric with formatting hyphens (e.g. 9310012-045018), strip hyphens cleanly
  if (/^[\d-]+$/.test(trimmed)) {
    return trimmed.replace(/-/g, '');
  }
  return trimmed;
}

/**
 * Generates normalized EAN-13, UPC-A (12-digit), EAN-8, and leading-zero equivalence variants
 * so camera/Bluetooth scanners and external barcode databases match consistently.
 */
export function getBarcodeLookupVariants(raw: string): string[] {
  const base = normalizeBarcode(raw);
  if (!base) return [];
  const variants = new Set<string>([base]);

  if (/^\d+$/.test(base)) {
    const strippedZeros = base.replace(/^0+/, '');
    if (strippedZeros.length >= 7) {
      variants.add(strippedZeros);
    }
    // UPC-A (12 digits) -> EAN-13 (leading zero)
    if (base.length === 12) {
      variants.add(`0${base}`);
    }
    // EAN-13 with leading zero -> UPC-A (12 digits)
    if (base.length === 13 && base.startsWith('0')) {
      variants.add(base.slice(1));
    }
    // GTIN-14 -> 13-digit & 12-digit forms
    if (base.length === 14) {
      const g13 = base.slice(1);
      variants.add(g13);
      if (g13.startsWith('0')) variants.add(g13.slice(1));
    }
    // Pad shorter numeric codes up to 8 / 12 / 13 when applicable
    if (base.length < 8) {
      variants.add(base.padStart(8, '0'));
    }
    if (base.length > 8 && base.length < 12) {
      variants.add(base.padStart(12, '0'));
      variants.add(base.padStart(13, '0'));
    }
  }

  return Array.from(variants);
}

export function isSameBarcode(a: string, b: string): boolean {
  const va = getBarcodeLookupVariants(a);
  if (va.length === 0) return false;
  const vb = new Set(getBarcodeLookupVariants(b));
  return va.some((v) => vb.has(v));
}

export function findMatchingScanCatalogueItem(
  items: ScanCatalogueItem[],
  rawCode: string
): ScanCatalogueItem | undefined {
  const clean = normalizeBarcode(rawCode);
  if (!clean) return undefined;
  const variants = new Set(getBarcodeLookupVariants(clean));
  return items.find(
    (c) =>
      variants.has(normalizeBarcode(c.barcode)) ||
      c.sku.toLowerCase() === clean.toLowerCase()
  );
}

export function inferAuGroceryGstStatus(
  name: string,
  category?: string
): { gstApplicable: boolean; rationale: string } {
  const haystack = `${name} ${category || ''}`.toLowerCase();

  // Confectionery, biscuits, savoury snacks, carbonated/sweetened drinks, ice cream, alcohol & non-food => 10% GST
  const taxableRegex =
    /\b(chocolate|loll(y|ies)|candy|confection|biscuit|cookie|crisp|chips?|pretzel|popcorn|corn\s*chip|cheezel|muesli\s*bar|snack\s*bar|protein\s*bar|soft\s*drink|soda|cola|lemonade|energy\s*drink|sports\s*drink|iced\s*tea|cordial|ice\s*cream|gelato|sorbet|cake|pastry|muffin|donut|doughnut|pie|sausage\s*roll|alcohol|beer|wine|cider|spirits|cleaner|detergent|laundry|dishwash|shampoo|soap|toothpaste|deodorant|toilet\s*paper|paper\s*towel|pet\s*food|dog\s*food|cat\s*food|hardware|stationery|battery|batteries)\b/i;

  if (taxableRegex.test(haystack)) {
    return {
      gstApplicable: true,
      rationale: '10% GST applies under AU retail rules (confectionery, snacks, soft drinks, bakery treats, or non-food).',
    };
  }

  // Basic human food & beverages: breakfast cereals, oats, flour, pasta, rice, oils, tea/coffee, plain dairy, fresh produce, pantry sauces
  const gstFreeRegex =
    /\b(cereal|coco\s*pops|corn\s*flakes|weet-?bix|oats|muesli|porridge|flour|sugar|pasta|spaghetti|noodle|rice|olive\s*oil|canola\s*oil|vegetable\s*oil|vinegar|bread|milk|cheese|yoghurt|yogurt|butter|egg|eggs|apple|banana|fruit|vegetable|tomato|potato|onion|coffee|tea|water|sparkling\s*water\s*plain|tuna|salmon|soup|baked\s*beans|honey|jam|vegemite|peanut\s*butter)\b/i;

  if (gstFreeRegex.test(haystack)) {
    return {
      gstApplicable: false,
      rationale: 'GST-Free basic food estimate under AU GST food rules (verify invoice).',
    };
  }

  return {
    gstApplicable: true,
    rationale: 'Default 10% GST estimate — verify against supplier tax invoice.',
  };
}

export function generatePoNumber(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const rand = String(Math.floor(100 + Math.random() * 900));
  return `PO-RC-${y}${m}${d}-${rand}`;
}

export function getDefaultIssueDate(): string {
  return new Date().toISOString().slice(0, 10);
}

export function getDefaultDeliveryDate(): string {
  const target = new Date();
  target.setDate(target.getDate() + 3);
  return target.toISOString().slice(0, 10);
}

export function getDefaultPoMetadata(): ScanPoOrderMetadata {
  return {
    orderMode: 'store_order',
    poNumber: generatePoNumber(),
    issueDate: getDefaultIssueDate(),
    storeName: '',
    storeAbn: '',
    storeEmail: '',
    storePhone: '',
    storeAddress: '',
    deliveryAddress: '',
    buyerContact: '',
    paymentTerms: '',
    deliveryDate: '',
    notes: '',
  };
}

export function getSampleScanCatalogue(): ScanCatalogueItem[] {
  return [];
}

export function loadScanCatalogue(): ScanCatalogueItem[] {
  if (!hasActiveWorkspaceSession()) return [];
  try {
    const raw = localStorage.getItem(SCAN_CATALOGUE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.map((item: any) => ({
          barcode: normalizeBarcode(String(item.barcode || '')),
          sku: String(item.sku || item.barcode || ''),
          name: String(item.name || 'Unnamed Product'),
          brand: item.brand ? String(item.brand) : undefined,
          uomLabel: item.uomLabel ? String(item.uomLabel) : undefined,
          category: item.category ? String(item.category) : undefined,
          imageUrl: item.imageUrl ? String(item.imageUrl) : undefined,
          supplierName: item.supplierName ? String(item.supplierName).trim() : '',
          supplierEmail: item.supplierEmail ? String(item.supplierEmail) : '',
          supplierFax: item.supplierFax ? String(item.supplierFax) : '',
          supplierPhone: item.supplierPhone ? String(item.supplierPhone) : '',
          supplierAbn: item.supplierAbn ? String(item.supplierAbn) : '',
          supplierContact: item.supplierContact ? String(item.supplierContact) : '',
          supplierAccountNumber: item.supplierAccountNumber ? String(item.supplierAccountNumber) : '',
          supplierAddress: item.supplierAddress ? String(item.supplierAddress) : '',
          packSize: Math.max(1, Number(item.packSize) || 1),
          unitCostExGst: Math.max(0, Number(item.unitCostExGst) || 0),
          gstApplicable: item.gstApplicable !== false,
          source: item.source,
          estimatedFields: item.estimatedFields,
          aiNotes: item.aiNotes ? String(item.aiNotes) : undefined,
          updatedAt: item.updatedAt,
        }));
      }
    }
  } catch (err) {
    console.warn('Failed to load scan catalogue from localStorage:', err);
  }
  return [];
}

export function loadSupplierProfiles(): ScanSupplierProfile[] {
  if (!hasActiveWorkspaceSession()) return [];
  try {
    const raw = localStorage.getItem(SCAN_SUPPLIER_PROFILES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((p: any) => p && typeof p.supplierName === 'string' && p.supplierName.trim())
      .map((p: any) => ({
        supplierName: String(p.supplierName).trim(),
        supplierAbn: p.supplierAbn ? String(p.supplierAbn) : '',
        supplierContact: p.supplierContact ? String(p.supplierContact) : '',
        supplierEmail: p.supplierEmail ? String(p.supplierEmail) : '',
        supplierFax: p.supplierFax ? String(p.supplierFax) : '',
        supplierPhone: p.supplierPhone ? String(p.supplierPhone) : '',
        supplierAccountNumber: p.supplierAccountNumber ? String(p.supplierAccountNumber) : '',
        supplierAddress: p.supplierAddress ? String(p.supplierAddress) : '',
        paymentTerms: p.paymentTerms ? String(p.paymentTerms) : '',
        updatedAt: p.updatedAt ? String(p.updatedAt) : undefined,
      }));
  } catch {
    return [];
  }
}

export function saveSupplierProfiles(profiles: ScanSupplierProfile[]): void {
  if (!hasActiveWorkspaceSession()) return;
  try {
    localStorage.setItem(SCAN_SUPPLIER_PROFILES_STORAGE_KEY, JSON.stringify(profiles));
  } catch (err) {
    console.warn('Failed to save supplier profiles:', err);
  }
}

export function findSupplierProfile(
  profiles: ScanSupplierProfile[],
  supplierName: string
): ScanSupplierProfile | undefined {
  const key = supplierName.trim().toLowerCase();
  if (!key || key === UNASSIGNED_SUPPLIER_LABEL.toLowerCase()) return undefined;
  return profiles.find((p) => p.supplierName.trim().toLowerCase() === key);
}

export function upsertSupplierProfileList(
  profiles: ScanSupplierProfile[],
  incoming: ScanSupplierProfile
): ScanSupplierProfile[] {
  const cleanName = incoming.supplierName.trim();
  if (!cleanName || cleanName.toLowerCase() === UNASSIGNED_SUPPLIER_LABEL.toLowerCase()) {
    return profiles;
  }
  const key = cleanName.toLowerCase();
  const idx = profiles.findIndex((p) => p.supplierName.trim().toLowerCase() === key);
  const nextProfile: ScanSupplierProfile = {
    supplierName: cleanName,
    supplierAbn: incoming.supplierAbn ?? (idx >= 0 ? profiles[idx].supplierAbn : ''),
    supplierContact: incoming.supplierContact ?? (idx >= 0 ? profiles[idx].supplierContact : ''),
    supplierEmail: incoming.supplierEmail ?? (idx >= 0 ? profiles[idx].supplierEmail : ''),
    supplierFax: incoming.supplierFax ?? (idx >= 0 ? profiles[idx].supplierFax : ''),
    supplierPhone: incoming.supplierPhone ?? (idx >= 0 ? profiles[idx].supplierPhone : ''),
    supplierAccountNumber:
      incoming.supplierAccountNumber ?? (idx >= 0 ? profiles[idx].supplierAccountNumber : ''),
    supplierAddress: incoming.supplierAddress ?? (idx >= 0 ? profiles[idx].supplierAddress : ''),
    paymentTerms: incoming.paymentTerms ?? (idx >= 0 ? profiles[idx].paymentTerms : ''),
    updatedAt: new Date().toISOString(),
  };

  if (idx >= 0) {
    const next = [...profiles];
    next[idx] = nextProfile;
    return next;
  }
  return [nextProfile, ...profiles];
}

export function saveScanCatalogue(items: ScanCatalogueItem[]): void {
  if (!hasActiveWorkspaceSession()) return;
  try {
    localStorage.setItem(SCAN_CATALOGUE_STORAGE_KEY, JSON.stringify(items));
  } catch (err) {
    console.warn('Failed to persist scan catalogue:', err);
  }
}

export interface PersistedScanPoDraft {
  metadata: ScanPoOrderMetadata;
  lines: ScanPoLineItem[];
}

export function loadScanPoDraft(): PersistedScanPoDraft {
  if (!hasActiveWorkspaceSession()) {
    return { metadata: getDefaultPoMetadata(), lines: [] };
  }
  try {
    const raw = localStorage.getItem(SCAN_PO_DRAFT_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      const defaults = getDefaultPoMetadata();
      return {
        metadata: {
          orderMode: parsed?.metadata?.orderMode === 'rep_draft' ? 'rep_draft' : 'store_order',
          poNumber: parsed?.metadata?.poNumber || defaults.poNumber,
          issueDate: parsed?.metadata?.issueDate || defaults.issueDate,
          storeName: parsed?.metadata?.storeName ?? defaults.storeName,
          storeAbn: parsed?.metadata?.storeAbn ?? defaults.storeAbn,
          storeEmail: parsed?.metadata?.storeEmail ?? defaults.storeEmail,
          storePhone: parsed?.metadata?.storePhone ?? defaults.storePhone,
          storeAddress: parsed?.metadata?.storeAddress ?? defaults.storeAddress,
          deliveryAddress: parsed?.metadata?.deliveryAddress ?? defaults.deliveryAddress,
          buyerContact: parsed?.metadata?.buyerContact ?? defaults.buyerContact,
          paymentTerms: parsed?.metadata?.paymentTerms ?? defaults.paymentTerms,
          deliveryDate: parsed?.metadata?.deliveryDate || defaults.deliveryDate,
          notes: parsed?.metadata?.notes ?? defaults.notes,
        },
        lines: Array.isArray(parsed?.lines)
          ? parsed.lines.map((line: any) => ({
              id: String(line.id || `${line.barcode}-${Date.now()}`),
              barcode: normalizeBarcode(String(line.barcode || '')),
              sku: String(line.sku || ''),
              name: String(line.name || 'Product'),
              brand: line.brand ? String(line.brand) : undefined,
              uomLabel: line.uomLabel ? String(line.uomLabel) : undefined,
              category: line.category ? String(line.category) : undefined,
              imageUrl: line.imageUrl ? String(line.imageUrl) : undefined,
              supplierName: line.supplierName ? String(line.supplierName).trim() : '',
              supplierEmail: line.supplierEmail ? String(line.supplierEmail) : '',
              supplierFax: line.supplierFax ? String(line.supplierFax) : '',
              supplierPhone: line.supplierPhone ? String(line.supplierPhone) : '',
              supplierAbn: line.supplierAbn ? String(line.supplierAbn) : '',
              supplierContact: line.supplierContact ? String(line.supplierContact) : '',
              supplierAccountNumber: line.supplierAccountNumber
                ? String(line.supplierAccountNumber)
                : '',
              supplierAddress: line.supplierAddress ? String(line.supplierAddress) : '',
              packSize: Math.max(1, Number(line.packSize) || 1),
              unitCostExGst: Math.max(0, Number(line.unitCostExGst) || 0),
              cartonQty: Math.max(1, Number(line.cartonQty) || 1),
              gstApplicable: line.gstApplicable !== false,
              source: line.source,
              estimatedFields: line.estimatedFields,
              aiNotes: line.aiNotes ? String(line.aiNotes) : undefined,
            }))
          : [],
      };
    }
  } catch (err) {
    console.warn('Failed to load scan PO draft from localStorage:', err);
  }
  return { metadata: getDefaultPoMetadata(), lines: [] };
}

export function saveScanPoDraft(draft: PersistedScanPoDraft): void {
  if (!hasActiveWorkspaceSession()) return;
  try {
    localStorage.setItem(SCAN_PO_DRAFT_STORAGE_KEY, JSON.stringify(draft));
  } catch (err) {
    console.warn('Failed to save scan PO draft:', err);
  }
}

export const INITIAL_SCAN_PO_HISTORY: ScanPoHistoryEntry[] = [];

export function loadScanPoHistory(): ScanPoHistoryEntry[] {
  if (!hasActiveWorkspaceSession()) return [];
  try {
    const raw = localStorage.getItem(SCAN_PO_HISTORY_STORAGE_KEY);
    if (raw === null) {
      return [];
    }
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed;
    }
  } catch (err) {
    console.warn('Failed to load scan PO history from localStorage:', err);
  }
  return [];
}

export function saveScanPoHistory(entries: ScanPoHistoryEntry[]): void {
  if (!hasActiveWorkspaceSession()) return;
  try {
    localStorage.setItem(SCAN_PO_HISTORY_STORAGE_KEY, JSON.stringify(entries));
  } catch (err) {
    console.warn('Failed to save scan PO history:', err);
  }
}

export function recordSupplierPoSnapshot(
  history: ScanPoHistoryEntry[],
  metadata: ScanPoOrderMetadata,
  group: ScanSupplierGroup,
  exportedVia: ScanPoHistoryEntry['exportedVia']
): ScanPoHistoryEntry[] {
  const cleanPoNumber = metadata.poNumber.trim() || generatePoNumber();
  const entry: ScanPoHistoryEntry = {
    id: `hist-${cleanPoNumber}-${group.supplierName.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 12)}-${Date.now()}`,
    poNumber: cleanPoNumber,
    issueDate: metadata.issueDate || getDefaultIssueDate(),
    supplierName: group.supplierName,
    supplierEmail: group.supplierEmail || '',
    supplierFax: group.supplierFax || '',
    supplierPhone: group.supplierPhone || '',
    supplierAbn: group.supplierAbn || '',
    supplierContact: group.supplierContact || '',
    supplierAccountNumber: group.supplierAccountNumber || '',
    supplierAddress: group.supplierAddress || '',
    paymentTerms: group.paymentTerms || metadata.paymentTerms || '',
    orderMode: metadata.orderMode,
    storeName: metadata.storeName || '',
    storeAbn: metadata.storeAbn || '',
    storeEmail: metadata.storeEmail || '',
    storePhone: metadata.storePhone || '',
    storeAddress: metadata.storeAddress || '',
    deliveryAddress: metadata.deliveryAddress || '',
    buyerContact: metadata.buyerContact || '',
    deliveryDate: metadata.deliveryDate || getDefaultDeliveryDate(),
    notes: metadata.notes || '',
    createdAt: new Date().toISOString(),
    exportedVia,
    lines: group.lines.map((l) => ({ ...l })),
    totalCartons: group.totalCartons,
    totalUnits: group.totalUnits,
    subtotalExGst: group.subtotalExGst,
    gstAmount: group.gstAmount,
    totalIncGst: group.totalIncGst,
  };

  const existingIdx = history.findIndex(
    (h) =>
      h.poNumber.toLowerCase() === cleanPoNumber.toLowerCase() &&
      h.supplierName.toLowerCase() === group.supplierName.toLowerCase()
  );

  if (existingIdx >= 0) {
    const next = [...history];
    next[existingIdx] = { ...entry, id: history[existingIdx].id };
    return next;
  }

  return [entry, ...history].slice(0, 100);
}

/**
 * Computes a deterministic valid EAN-13 barcode with Australian '93' prefix
 * for RangeCraft main catalog products that don't yet have an explicit barcode.
 */
export function generateDeterministicAuBarcode(sku: string, index: number): string {
  const digitsOnly = sku.replace(/\D/g, '');
  const hashSeed = Array.from(sku).reduce((acc, ch) => acc + ch.charCodeAt(0) * 7, index * 31);
  const rawBody = `93${digitsOnly}${String(hashSeed).padStart(10, '0')}`.slice(0, 12).padEnd(12, '0');
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    const num = Number(rawBody[i]);
    sum += i % 2 === 0 ? num : num * 3;
  }
  const checkDigit = (10 - (sum % 10)) % 10;
  return `${rawBody}${checkDigit}`;
}

export function convertProductToScanItem(p: Product, idx: number): ScanCatalogueItem {
  const possibleBarcode = p.tags.find((t) => /^\d{8,14}$/.test(normalizeBarcode(t)));
  const barcode = possibleBarcode
    ? normalizeBarcode(possibleBarcode)
    : generateDeterministicAuBarcode(p.sku, idx);
  const gstGuess = inferAuGroceryGstStatus(p.name, `${p.category} ${p.subcategory}`);

  return {
    barcode,
    sku: p.sku,
    name: p.name,
    brand: p.supplierBrand?.trim() || undefined,
    category: p.category || undefined,
    supplierName: p.supplierBrand?.trim() || '',
    supplierEmail: '',
    packSize: Math.max(1, p.unitsPerCarton || 1),
    unitCostExGst: Math.max(0, Number(p.cost) || 0),
    gstApplicable: gstGuess.gstApplicable,
    source: 'rangecraft',
    aiNotes: gstGuess.rationale,
    updatedAt: new Date().toISOString(),
  };
}

export function convertRangeProductsToScanCatalogue(products: Product[]): ScanCatalogueItem[] {
  return products.map((p, idx) => convertProductToScanItem(p, idx));
}

export function findMatchingRangeProductAsScanItem(
  products: Product[],
  rawCode: string
): ScanCatalogueItem | undefined {
  const clean = normalizeBarcode(rawCode);
  if (!clean || products.length === 0) return undefined;
  const variants = new Set(getBarcodeLookupVariants(clean));

  for (let i = 0; i < products.length; i++) {
    const p = products[i];
    if (p.sku.toLowerCase() === clean.toLowerCase()) {
      return convertProductToScanItem(p, i);
    }
    const matchingTag = p.tags.find((tag) => {
      const n = normalizeBarcode(tag);
      return /^\d{7,14}$/.test(n) && variants.has(n);
    });
    if (matchingTag) {
      return {
        ...convertProductToScanItem(p, i),
        barcode: normalizeBarcode(matchingTag),
      };
    }
    const detBarcode = generateDeterministicAuBarcode(p.sku, i);
    if (variants.has(detBarcode)) {
      return convertProductToScanItem(p, i);
    }
  }
  return undefined;
}

export function groupPoLinesBySupplier(
  lines: ScanPoLineItem[],
  supplierProfiles: ScanSupplierProfile[] = []
): ScanSupplierGroup[] {
  const map = new Map<string, ScanPoLineItem[]>();

  lines.forEach((line) => {
    const trimmed = line.supplierName.trim();
    const key = trimmed || UNASSIGNED_SUPPLIER_LABEL;
    const existing = map.get(key) || [];
    existing.push(line);
    map.set(key, existing);
  });

  const groups: ScanSupplierGroup[] = [];
  map.forEach((groupLines, supplierName) => {
    const isUnassigned = supplierName === UNASSIGNED_SUPPLIER_LABEL;
    const savedProfile = isUnassigned ? undefined : findSupplierProfile(supplierProfiles, supplierName);

    let totalCartons = 0;
    let totalUnits = 0;
    let subtotalExGst = 0;
    let gstAmount = 0;
    let supplierEmail = savedProfile?.supplierEmail || '';
    let supplierFax = savedProfile?.supplierFax || '';
    let supplierPhone = savedProfile?.supplierPhone || '';
    let supplierAbn = savedProfile?.supplierAbn || '';
    let supplierContact = savedProfile?.supplierContact || '';
    let supplierAccountNumber = savedProfile?.supplierAccountNumber || '';
    let supplierAddress = savedProfile?.supplierAddress || '';
    const paymentTerms = savedProfile?.paymentTerms || '';

    groupLines.forEach((line) => {
      if (!supplierEmail && line.supplierEmail) supplierEmail = line.supplierEmail;
      if (!supplierFax && line.supplierFax) supplierFax = line.supplierFax;
      if (!supplierPhone && line.supplierPhone) supplierPhone = line.supplierPhone;
      if (!supplierAbn && line.supplierAbn) supplierAbn = line.supplierAbn;
      if (!supplierContact && line.supplierContact) supplierContact = line.supplierContact;
      if (!supplierAccountNumber && line.supplierAccountNumber) {
        supplierAccountNumber = line.supplierAccountNumber;
      }
      if (!supplierAddress && line.supplierAddress) supplierAddress = line.supplierAddress;

      const units = line.cartonQty * Math.max(1, line.packSize);
      const lineEx = units * line.unitCostExGst;
      const lineGst = line.gstApplicable ? lineEx * 0.1 : 0;
      totalCartons += line.cartonQty;
      totalUnits += units;
      subtotalExGst += lineEx;
      gstAmount += lineGst;
    });

    groups.push({
      supplierName,
      isUnassigned,
      supplierEmail,
      supplierFax,
      supplierPhone,
      supplierAbn,
      supplierContact,
      supplierAccountNumber,
      supplierAddress,
      paymentTerms,
      lines: groupLines,
      totalCartons,
      totalUnits,
      subtotalExGst: Number(subtotalExGst.toFixed(2)),
      gstAmount: Number(gstAmount.toFixed(2)),
      totalIncGst: Number((subtotalExGst + gstAmount).toFixed(2)),
    });
  });

  return groups.sort((a, b) => {
    if (a.isUnassigned && !b.isUnassigned) return -1;
    if (!a.isUnassigned && b.isUnassigned) return 1;
    return a.supplierName.localeCompare(b.supplierName);
  });
}

export function buildSampleCatalogueCsv(): string {
  const header = [
    'Barcode (EAN/UPC)',
    'SKU / Product Code',
    'Product Name',
    'Supplier Name',
    'Supplier Email',
    'Carton Pack Size',
    'Unit Cost (ex GST)',
    'GST Applicable',
  ];

  return header.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',');
}
