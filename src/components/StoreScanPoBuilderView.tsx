import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import {
  Camera,
  CameraOff,
  Flashlight,
  Volume2,
  VolumeX,
  Upload,
  RefreshCw,
  Search,
  Plus,
  Minus,
  Trash2,
  Printer,
  Mail,
  Download,
  CheckCircle2,
  AlertTriangle,
  ScanBarcode,
  Sparkles,
  FileCheck2,
  Store,
  ClipboardEdit,
  X,
  History,
  Loader2,
  ImagePlus,
  Package,
  FileText,
  FileSpreadsheet,
  Share2,
  Copy,
  ChevronDown,
  ChevronUp,
  Building2,
  BookmarkCheck,
} from 'lucide-react';
import {
  Product,
  ScanCatalogueItem,
  ScanDiscoverySource,
  ScanEstimatedFields,
  ScanPoHistoryEntry,
  ScanPoLineItem,
  ScanPoOrderMetadata,
  ScanPoOrderMode,
  ScanSupplierGroup,
  ScanSupplierProfile,
  ThemeMode,
} from '../types';
import {
  UNASSIGNED_SUPPLIER_LABEL,
  convertRangeProductsToScanCatalogue,
  findMatchingRangeProductAsScanItem,
  findMatchingScanCatalogueItem,
  findSupplierProfile,
  generatePoNumber,
  getDefaultDeliveryDate,
  getDefaultIssueDate,
  getSampleScanCatalogue,
  groupPoLinesBySupplier,
  inferAuGroceryGstStatus,
  isSameBarcode,
  loadScanCatalogue,
  loadScanPoDraft,
  loadScanPoHistory,
  loadSupplierProfiles,
  normalizeBarcode,
  recordSupplierPoSnapshot,
  saveScanCatalogue,
  saveScanPoDraft,
  saveScanPoHistory,
  saveSupplierProfiles,
  upsertSupplierProfileList,
} from '../data/scanCatalogueDefaults';
import {
  buildScanPoMailtoUrl,
  buildScanPoShareText,
  downloadScanPoCsv,
  downloadScanPoExcel,
  downloadScanPoPdf,
} from '../utils/scanPoExport';
import { markGuestLocalWorkDirty } from '../utils/guestMigration';
import { safeFetch } from '../utils/api';
import { ScanCatalogueImportModal } from './ScanCatalogueImportModal';
import { ScanPoPrintSheet } from './ScanPoPrintSheet';
import { ScanSupplierOrderHistoryModal } from './ScanSupplierOrderHistoryModal';

interface StoreScanPoBuilderViewProps {
  currentTheme: ThemeMode;
  rangeProducts: Product[];
  showToast: (msg: string, type?: 'success' | 'info') => void;
}

const SCAN_READER_ELEMENT_ID = 'rangecraft-html5-qrcode-reader';
const SCAN_COOLDOWN_MS = 1500;

interface LookupBarcodeResponse {
  found: boolean;
  barcode?: string;
  source?: ScanDiscoverySource;
  aiEnriched?: boolean;
  message?: string;
  item?: ScanCatalogueItem;
}

interface IdentifyPhotoResponse {
  found: boolean;
  source?: ScanDiscoverySource;
  error?: string;
  item?: ScanCatalogueItem;
}

function formatDiscoverySourceLabel(source?: ScanDiscoverySource): string {
  switch (source) {
    case 'openfoodfacts':
      return 'Open Food Facts';
    case 'upcitemdb':
      return 'UPCitemdb';
    case 'gemini_enrichment':
      return 'AI Commercial Match';
    case 'gemini_photo':
      return 'Photo AI Match';
    case 'rangecraft':
      return 'RangeCraft Catalog';
    case 'manual':
      return 'Manual Entry';
    case 'local':
    default:
      return 'Saved SKU';
  }
}

async function compressImageSourceToJpegBase64(
  source: HTMLVideoElement | Blob
): Promise<{ imageBase64: string; mimeType: string }> {
  const MAX_DIM = 1280;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Image processing canvas unavailable');
  }

  let width = 0;
  let height = 0;

  if (source instanceof HTMLVideoElement) {
    width = source.videoWidth || 1280;
    height = source.videoHeight || 720;
    const scale = Math.min(1, MAX_DIM / Math.max(width, height));
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  } else {
    const objectUrl = URL.createObjectURL(source);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Could not decode selected image'));
        el.src = objectUrl;
      });
      width = img.naturalWidth || 1280;
      height = img.naturalHeight || 720;
      const scale = Math.min(1, MAX_DIM / Math.max(width, height));
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  }

  return {
    imageBase64: canvas.toDataURL('image/jpeg', 0.82),
    mimeType: 'image/jpeg',
  };
}

export const StoreScanPoBuilderView: React.FC<StoreScanPoBuilderViewProps> = ({
  currentTheme,
  rangeProducts,
  showToast,
}) => {
  const isLight = currentTheme.includes('light');

  // Persistent Catalogue + PO Draft + Order History + Saved Supplier Directory
  const [catalogue, setCatalogue] = useState<ScanCatalogueItem[]>(() => loadScanCatalogue());
  const initialDraft = useMemo(() => loadScanPoDraft(), []);
  const [metadata, setMetadata] = useState<ScanPoOrderMetadata>(initialDraft.metadata);
  const [lines, setLines] = useState<ScanPoLineItem[]>(initialDraft.lines);
  const [orderHistory, setOrderHistory] = useState<ScanPoHistoryEntry[]>(() => loadScanPoHistory());
  const [supplierProfiles, setSupplierProfiles] = useState<ScanSupplierProfile[]>(() =>
    loadSupplierProfiles()
  );

  useEffect(() => {
    saveScanCatalogue(catalogue);
    if (catalogue.length > 0) {
      markGuestLocalWorkDirty(true);
    }
  }, [catalogue]);

  useEffect(() => {
    saveScanPoDraft({ metadata, lines });
    if (lines.length > 0 || metadata.storeName.trim() || metadata.storeEmail.trim()) {
      markGuestLocalWorkDirty(true);
    }
  }, [metadata, lines]);

  useEffect(() => {
    saveScanPoHistory(orderHistory);
  }, [orderHistory]);

  useEffect(() => {
    saveSupplierProfiles(supplierProfiles);
  }, [supplierProfiles]);

  const handleLoadSampleScanCatalogue = () => {
    const sampleItems = getSampleScanCatalogue();
    setCatalogue((prev) => {
      const existing = new Set(prev.map((c) => normalizeBarcode(c.barcode)));
      const merged = [...prev];
      sampleItems.forEach((item) => {
        if (!existing.has(normalizeBarcode(item.barcode))) {
          merged.push(item);
        }
      });
      return merged;
    });
    showToast(`Loaded ${sampleItems.length} Sample Scan SKUs (marked Sample Data).`, 'info');
  };

  // Camera & Audio Scanner Controls
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraStatus, setCameraStatus] = useState<
    'idle' | 'starting' | 'active' | 'restricted' | 'error'
  >('idle');
  const [cameraErrorMsg, setCameraErrorMsg] = useState<string>('');
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [audioBeepEnabled, setAudioBeepEnabled] = useState(true);
  const [scanFlashItem, setScanFlashItem] = useState<string | null>(null);

  // Automatic 4-Step Lookup & Photo AI State
  const [lookingUpBarcode, setLookingUpBarcode] = useState<string | null>(null);
  const [lookupStageLabel, setLookupStageLabel] = useState<string>('Looking up barcode...');
  const [lastNotFoundBarcode, setLastNotFoundBarcode] = useState<string | null>(null);
  const inFlightLookupRef = useRef<Set<string>>(new Set());
  const isLookupActiveRef = useRef(false);
  const lookupSeqRef = useRef(0);
  const activeLookupAbortRef = useRef<AbortController | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const html5QrRef = useRef<Html5Qrcode | null>(null);
  const lastScannedRef = useRef<{ barcode: string; ts: number }>({ barcode: '', ts: 0 });
  const audioCtxRef = useRef<AudioContext | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  // Manual Search + Quick Add Unknown Barcode
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearchFocused, setIsSearchFocused] = useState(false);
  const [showQuickAdd, setShowQuickAdd] = useState(false);
  const [quickBarcode, setQuickBarcode] = useState('');
  const [quickSku, setQuickSku] = useState('');
  const [quickName, setQuickName] = useState('');
  const [quickBrand, setQuickBrand] = useState('');
  const [quickUom, setQuickUom] = useState('');
  const [quickSupplier, setQuickSupplier] = useState('');
  const [quickSupplierEmail, setQuickSupplierEmail] = useState('');
  const [quickSupplierFax, setQuickSupplierFax] = useState('');
  const [quickSupplierPhone, setQuickSupplierPhone] = useState('');
  const [quickSupplierAbn, setQuickSupplierAbn] = useState('');
  const [quickPackSize, setQuickPackSize] = useState('');
  const [quickUnitCost, setQuickUnitCost] = useState('');
  const [quickGst, setQuickGst] = useState(true);

  // Inline draft buffers so supplier/cost/pack typing never loses focus mid-keystroke
  const [supplierDrafts, setSupplierDrafts] = useState<Record<string, string>>({});
  const [unitCostDrafts, setUnitCostDrafts] = useState<Record<string, string>>({});
  const [packSizeDrafts, setPackSizeDrafts] = useState<Record<string, string>>({});

  // Collapsible Buyer & Supplier Details + Save/Share menus
  const [showMoreBuyerFields, setShowMoreBuyerFields] = useState(false);
  const [expandedSupplierDetails, setExpandedSupplierDetails] = useState<Record<string, boolean>>({});
  const [groupSupplierNameDrafts, setGroupSupplierNameDrafts] = useState<Record<string, string>>({});
  const [shareMenuTarget, setShareMenuTarget] = useState<string | null>(null);
  const [showAllShareMenu, setShowAllShareMenu] = useState(false);

  // Import Modal + History Modal + Supplier Tabs + Print/Email Popover
  const [isImporterOpen, setIsImporterOpen] = useState(false);
  const [isHistoryModalOpen, setIsHistoryModalOpen] = useState(false);
  const [historySupplierFilter, setHistorySupplierFilter] = useState<string | null>(null);
  const [activeSupplierTab, setActiveSupplierTab] = useState<'all' | string>('all');
  const [printTargetSupplier, setPrintTargetSupplier] = useState<'all' | string>('all');
  const [emailPopoverSupplier, setEmailPopoverSupplier] = useState<string | null>(null);

  // Refs for clean latest-state access inside scanner callback
  const catalogueRef = useRef(catalogue);
  catalogueRef.current = catalogue;
  const rangeProductsRef = useRef(rangeProducts);
  rangeProductsRef.current = rangeProducts;
  const audioBeepRef = useRef(audioBeepEnabled);
  audioBeepRef.current = audioBeepEnabled;
  const supplierProfilesRef = useRef(supplierProfiles);
  supplierProfilesRef.current = supplierProfiles;

  // Known suppliers across saved supplier directory, on-device catalogue, PO lines, and RangeCraft SKUs
  const knownSuppliers = useMemo(() => {
    const set = new Set<string>();
    supplierProfiles.forEach((p) => p.supplierName?.trim() && set.add(p.supplierName.trim()));
    catalogue.forEach((c) => c.supplierName?.trim() && set.add(c.supplierName.trim()));
    lines.forEach((l) => l.supplierName?.trim() && set.add(l.supplierName.trim()));
    rangeProducts.forEach((p) => p.supplierBrand?.trim() && set.add(p.supplierBrand.trim()));
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [supplierProfiles, catalogue, lines, rangeProducts]);

  const knownSuppliersRef = useRef<string[]>(knownSuppliers);
  knownSuppliersRef.current = knownSuppliers;

  // Auto-focus manual/HID scanner field on desktop mount (avoid hijacking mobile virtual keyboard unnecessarily)
  useEffect(() => {
    if (typeof window !== 'undefined' && window.innerWidth >= 1024) {
      searchInputRef.current?.focus();
    }
  }, []);

  const playBeep = useCallback(() => {
    if (!audioBeepRef.current || typeof window === 'undefined') return;
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      if (!audioCtxRef.current) {
        audioCtxRef.current = new AudioCtx();
      }
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, now);
      osc.frequency.setValueAtTime(1320, now + 0.06);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(0.16, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.17);
    } catch {
      // Ignore Web Audio autoplay blocks safely
    }
  }, []);

  const triggerScanFlash = useCallback((label: string) => {
    setScanFlashItem(label);
    window.setTimeout(() => {
      setScanFlashItem((curr) => (curr === label ? null : curr));
    }, 1800);
  }, []);

  const upsertCatalogueItem = useCallback((item: ScanCatalogueItem) => {
    const normalized = normalizeBarcode(item.barcode);
    const stamped: ScanCatalogueItem = {
      ...item,
      barcode: normalized,
      updatedAt: new Date().toISOString(),
    };
    setCatalogue((prev) => {
      const idx = prev.findIndex((i) => isSameBarcode(i.barcode, normalized));
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...prev[idx], ...stamped };
        return next;
      }
      return [stamped, ...prev];
    });
  }, []);

  const addCatalogueItemToPo = useCallback(
    (item: ScanCatalogueItem, customToast?: string) => {
      const savedSup = item.supplierName
        ? findSupplierProfile(supplierProfilesRef.current, item.supplierName)
        : undefined;
      setLines((prev) => {
        const existingIdx = prev.findIndex((l) => isSameBarcode(l.barcode, item.barcode));
        if (existingIdx >= 0) {
          const next = [...prev];
          next[existingIdx] = {
            ...next[existingIdx],
            cartonQty: next[existingIdx].cartonQty + 1,
          };
          return next;
        }
        const newLine: ScanPoLineItem = {
          id: `${item.barcode}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          barcode: item.barcode,
          sku: item.sku,
          name: item.name,
          brand: item.brand,
          uomLabel: item.uomLabel,
          category: item.category,
          imageUrl: item.imageUrl,
          supplierName: item.supplierName?.trim() || '',
          supplierEmail: item.supplierEmail || savedSup?.supplierEmail || '',
          supplierFax: item.supplierFax || savedSup?.supplierFax || '',
          supplierPhone: item.supplierPhone || savedSup?.supplierPhone || '',
          supplierAbn: item.supplierAbn || savedSup?.supplierAbn || '',
          supplierContact: item.supplierContact || savedSup?.supplierContact || '',
          supplierAccountNumber:
            item.supplierAccountNumber || savedSup?.supplierAccountNumber || '',
          supplierAddress: item.supplierAddress || savedSup?.supplierAddress || '',
          packSize: Math.max(1, item.packSize || 1),
          unitCostExGst: Math.max(0, item.unitCostExGst || 0),
          cartonQty: 1,
          gstApplicable: item.gstApplicable,
          source: item.source,
          estimatedFields: item.estimatedFields,
          aiNotes: item.aiNotes,
        };
        return [newLine, ...prev];
      });
      playBeep();
      triggerScanFlash(item.name);
      showToast(customToast || `Added +1 ctn: ${item.name}`, 'success');
    },
    [playBeep, triggerScanFlash, showToast]
  );

  const openQuickAddForBarcode = useCallback((rawBarcode: string) => {
    const normalized = normalizeBarcode(rawBarcode);
    setQuickBarcode(normalized);
    setQuickSku(normalized ? `SKU-${normalized.slice(-5)}` : '');
    setQuickName('');
    setQuickBrand('');
    setQuickUom('');
    setQuickSupplier('');
    setQuickSupplierEmail('');
    setQuickSupplierFax('');
    setQuickSupplierPhone('');
    setQuickSupplierAbn('');
    setQuickPackSize('');
    setQuickUnitCost('');
    setQuickGst(true);
    setShowQuickAdd(true);
  }, []);

  const cancelActiveLookup = useCallback(() => {
    const barcodeToPreFill = lookingUpBarcode;
    lookupSeqRef.current += 1;
    try {
      activeLookupAbortRef.current?.abort();
    } catch {}
    activeLookupAbortRef.current = null;
    inFlightLookupRef.current.clear();
    isLookupActiveRef.current = false;
    setLookingUpBarcode(null);
    if (barcodeToPreFill && barcodeToPreFill !== 'Product Photo') {
      setLastNotFoundBarcode(barcodeToPreFill);
      openQuickAddForBarcode(barcodeToPreFill);
    }
    showToast('Barcode lookup cancelled — you can retry, use Photo AI, or add manually.', 'info');
  }, [lookingUpBarcode, openQuickAddForBarcode, showToast]);

  const processScannedBarcode = useCallback(
    async (rawCode: string, fromCamera: boolean) => {
      const normalized = normalizeBarcode(rawCode);
      if (!normalized) return;

      // Do not queue extra camera frame decodes while an external lookup is actively running
      if (fromCamera && isLookupActiveRef.current) {
        return;
      }

      if (fromCamera) {
        const now = Date.now();
        if (
          isSameBarcode(lastScannedRef.current.barcode, normalized) &&
          now - lastScannedRef.current.ts < SCAN_COOLDOWN_MS
        ) {
          return;
        }
        lastScannedRef.current = { barcode: normalized, ts: now };
      }

      // STEP 1A: Fastest check — saved on-device catalogue (EAN-13 / EAN-8 / UPC-A / leading zeros)
      const localMatch = findMatchingScanCatalogueItem(catalogueRef.current, normalized);
      if (localMatch) {
        setLastNotFoundBarcode(null);
        addCatalogueItemToPo(localMatch);
        return;
      }

      // STEP 1B: Live RangeCraft product catalog check (even if user has not manually clicked Sync yet)
      const rangeMatch = findMatchingRangeProductAsScanItem(rangeProductsRef.current, normalized);
      if (rangeMatch) {
        setLastNotFoundBarcode(null);
        upsertCatalogueItem(rangeMatch);
        addCatalogueItemToPo(
          rangeMatch,
          `Matched ${rangeMatch.name} from RangeCraft Catalog & added to PO.`
        );
        return;
      }

      // Guard against duplicate in-flight API calls
      if (inFlightLookupRef.current.has(normalized) || isLookupActiveRef.current) {
        return;
      }

      const seq = ++lookupSeqRef.current;
      const controller = new AbortController();
      activeLookupAbortRef.current = controller;
      isLookupActiveRef.current = true;
      inFlightLookupRef.current.add(normalized);
      playBeep();
      setLastNotFoundBarcode(null);
      setLookingUpBarcode(normalized);
      setLookupStageLabel('Looking up product name, brand, UOM & barcode...');

      try {
        // STEP 2 & STEP 3: Public Barcode DB Lookup + Packaging Normalization (No Unconfirmed Supplier Guessing)
        const result = await safeFetch<LookupBarcodeResponse>('/api/scan/lookup-barcode', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          timeoutMs: 12000,
          signal: controller.signal,
          body: JSON.stringify({
            barcode: normalized,
          }),
        });

        if (lookupSeqRef.current !== seq) return;

        if (result.found && result.item) {
          const discoveredItem: ScanCatalogueItem = {
            ...result.item,
            barcode: normalizeBarcode(result.item.barcode || normalized),
            supplierName: '',
            supplierEmail: '',
            supplierFax: '',
            supplierPhone: '',
            supplierAbn: '',
            supplierContact: '',
            supplierAccountNumber: '',
            supplierAddress: '',
            packSize: Math.max(1, result.item.packSize || 1),
            unitCostExGst: 0,
            source: result.source || result.item.source || 'openfoodfacts',
            estimatedFields: result.item.estimatedFields || {
              supplier: true,
              unitCost: true,
              packSize: true,
              gst: true,
            },
            updatedAt: new Date().toISOString(),
          };

          // STEP 4: Auto-save discovered barcode & identity to device DB & add to PO with blank supplier/cost fields
          upsertCatalogueItem(discoveredItem);
          const sourceLabel = formatDiscoverySourceLabel(discoveredItem.source);
          addCatalogueItemToPo(
            discoveredItem,
            `Added ${discoveredItem.name} (${sourceLabel}) — enter supplier & cost to finish PO.`
          );
          setShowQuickAdd(false);
          setLastNotFoundBarcode(null);
          return;
        }

        // Not found in public barcode registries -> offer Photo AI + pre-filled Quick Add
        setLastNotFoundBarcode(normalized);
        openQuickAddForBarcode(normalized);
        showToast(
          result.message ||
            `Barcode ${normalized} isn't in public registries — snap a product photo for AI or complete Quick Add.`,
          'info'
        );
      } catch (err: any) {
        if (lookupSeqRef.current !== seq) return;
        setLastNotFoundBarcode(normalized);
        openQuickAddForBarcode(normalized);
        showToast(
          err?.message || `Lookup failed for ${normalized} — snap a photo or add details manually.`,
          'info'
        );
      } finally {
        inFlightLookupRef.current.delete(normalized);
        if (lookupSeqRef.current === seq) {
          activeLookupAbortRef.current = null;
          isLookupActiveRef.current = false;
          setLookingUpBarcode(null);
        }
      }
    },
    [
      addCatalogueItemToPo,
      openQuickAddForBarcode,
      playBeep,
      showToast,
      upsertCatalogueItem,
    ]
  );

  const runPhotoIdentification = useCallback(
    async (imageSource: HTMLVideoElement | Blob, targetBarcode?: string) => {
      const labelCode = targetBarcode || 'Product Photo';
      const seq = ++lookupSeqRef.current;
      try {
        activeLookupAbortRef.current?.abort();
      } catch {}
      const controller = new AbortController();
      activeLookupAbortRef.current = controller;
      isLookupActiveRef.current = true;
      setLookingUpBarcode(labelCode);
      setLookupStageLabel('Analyzing product label with Gemini Vision AI...');

      try {
        const { imageBase64, mimeType } = await compressImageSourceToJpegBase64(imageSource);
        const result = await safeFetch<IdentifyPhotoResponse>('/api/scan/identify-photo', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          timeoutMs: 20000,
          signal: controller.signal,
          body: JSON.stringify({
            imageBase64,
            mimeType,
            barcode: targetBarcode || undefined,
          }),
        });

        if (lookupSeqRef.current !== seq) return;

        if (result.found && result.item) {
          const identifiedItem: ScanCatalogueItem = {
            ...result.item,
            barcode: normalizeBarcode(result.item.barcode || targetBarcode || `PHOTO-${Date.now().toString().slice(-8)}`),
            supplierName: '',
            supplierEmail: '',
            supplierFax: '',
            supplierPhone: '',
            supplierAbn: '',
            supplierContact: '',
            supplierAccountNumber: '',
            supplierAddress: '',
            packSize: Math.max(1, result.item.packSize || 1),
            unitCostExGst: 0,
            source: 'gemini_photo',
            estimatedFields: result.item.estimatedFields || {
              supplier: true,
              unitCost: true,
              packSize: true,
              gst: true,
            },
            updatedAt: new Date().toISOString(),
          };
          upsertCatalogueItem(identifiedItem);
          addCatalogueItemToPo(
            identifiedItem,
            `Identified ${identifiedItem.name} — enter supplier & unit cost below.`
          );
          setShowQuickAdd(false);
          setLastNotFoundBarcode(null);
        } else {
          showToast(
            result.error || 'Could not identify the product from that photo. Try a clearer front-label shot.',
            'info'
          );
        }
      } catch (err: any) {
        if (lookupSeqRef.current !== seq) return;
        showToast(
          err?.message || 'Photo identification failed. Check connection or enter details in Quick Add.',
          'info'
        );
      } finally {
        if (lookupSeqRef.current === seq) {
          activeLookupAbortRef.current = null;
          isLookupActiveRef.current = false;
          setLookingUpBarcode(null);
        }
      }
    },
    [addCatalogueItemToPo, showToast, upsertCatalogueItem]
  );

  const handleCaptureCameraPhoto = async () => {
    const readerEl = document.getElementById(SCAN_READER_ELEMENT_ID);
    const videoEl = readerEl?.querySelector('video');
    if (!videoEl || videoEl.readyState < 2) {
      showToast('Camera feed is still warming up — or use Upload / Photo AI instead.', 'info');
      return;
    }
    const hintBarcode = lastNotFoundBarcode || normalizeBarcode(quickBarcode) || undefined;
    await runPhotoIdentification(videoEl, hintBarcode);
  };

  const handlePhotoFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const hintBarcode = lastNotFoundBarcode || normalizeBarcode(quickBarcode) || undefined;
    await runPhotoIdentification(file, hintBarcode);
  };

  const stopCamera = useCallback(async () => {
    const qr = html5QrRef.current;
    if (qr) {
      try {
        if (qr.isScanning) {
          await qr.stop();
        }
      } catch {
        // Ignore stop errors
      }
      try {
        qr.clear();
      } catch {
        // Ignore clear errors
      }
      html5QrRef.current = null;
    }
    setCameraActive(false);
    setTorchOn(false);
    setTorchSupported(false);
    setCameraStatus((prev) => (prev === 'restricted' ? 'restricted' : 'idle'));
  }, []);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  const startCamera = async () => {
    if (cameraActive) {
      await stopCamera();
      return;
    }
    if (cameraStatus === 'starting') return;

    await stopCamera();
    setCameraErrorMsg('');
    setCameraStatus('starting');

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setCameraStatus('restricted');
      setCameraErrorMsg(
        'Camera API unavailable in this browser context. Allow camera access or use Upload Product Photo (AI ID) below.'
      );
      return;
    }

    const scanConfig = {
      fps: 10,
      qrbox: { width: 250, height: 130 },
      aspectRatio: 1.6,
    };

    const createQrInstance = () =>
      new Html5Qrcode(SCAN_READER_ELEMENT_ID, {
        formatsToSupport: [
          Html5QrcodeSupportedFormats.EAN_13,
          Html5QrcodeSupportedFormats.EAN_8,
          Html5QrcodeSupportedFormats.UPC_A,
          Html5QrcodeSupportedFormats.UPC_E,
          Html5QrcodeSupportedFormats.CODE_128,
        ],
        verbose: false,
      });

    const onDecode = (decodedText: string) => {
      processScannedBarcode(decodedText, true);
    };

    let qr = createQrInstance();
    html5QrRef.current = qr;

    try {
      try {
        await qr.start({ facingMode: 'environment' }, scanConfig, onDecode, () => {});
      } catch (primaryErr: any) {
        const primaryMsg = String(primaryErr?.message || primaryErr || '').toLowerCase();
        const isExplicitDeny =
          primaryMsg.includes('notallowed') ||
          primaryMsg.includes('permission denied') ||
          primaryMsg.includes('dismissed');

        if (isExplicitDeny) {
          throw primaryErr;
        }

        // Fallback for laptops/devices without a rear 'environment' camera
        try {
          qr.clear();
        } catch {}
        qr = createQrInstance();
        html5QrRef.current = qr;

        const devices = await Html5Qrcode.getCameras().catch(() => []);
        if (devices && devices.length > 0) {
          const preferred =
            devices.find((d) => /back|rear|environment/i.test(d.label)) || devices[0];
          await qr.start(preferred.id, scanConfig, onDecode, () => {});
        } else {
          await qr.start({ facingMode: 'user' }, scanConfig, onDecode, () => {});
        }
      }

      setCameraActive(true);
      setCameraStatus('active');
      try {
        localStorage.setItem('rangecraft_camera_granted', 'true');
      } catch {}

      // Inspect torch capability safely
      try {
        const caps = qr.getRunningTrackCameraCapabilities();
        const torchFeature = caps?.torchFeature?.();
        setTorchSupported(Boolean(torchFeature?.isSupported?.()));
      } catch {
        setTorchSupported(false);
      }
    } catch (err: any) {
      const msg = String(err?.message || err || '');
      const lower = msg.toLowerCase();
      const isPermissionOrPolicy =
        lower.includes('permission') ||
        lower.includes('notallowed') ||
        lower.includes('denied') ||
        lower.includes('policy');
      const isNoCamera = lower.includes('notfound') || lower.includes('requested device not found');

      try {
        qr.clear();
      } catch {}
      html5QrRef.current = null;
      setCameraActive(false);
      setCameraStatus(isPermissionOrPolicy || isNoCamera ? 'restricted' : 'error');
      setCameraErrorMsg(
        isPermissionOrPolicy
          ? 'Camera permission is currently denied in browser settings. Click the camera icon in your address bar to allow access, then tap Start Camera again.'
          : isNoCamera
          ? 'No camera device detected. Connect a webcam or use Bluetooth/Manual search or Upload Product Photo below.'
          : msg || 'Unable to start camera viewfinder.'
      );
    }
  };

  // Auto-start camera on mount if permission was previously granted and saved in memory
  useEffect(() => {
    let t: number | undefined;
    try {
      if (localStorage.getItem('rangecraft_camera_granted') === 'true') {
        t = window.setTimeout(() => {
          startCamera();
        }, 500);
      }
    } catch {}
    return () => {
      if (t) window.clearTimeout(t);
      stopCamera();
    };
  }, [stopCamera]);

  const handleSaveQuickAdd = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const barcode = normalizeBarcode(quickBarcode);
    if (!barcode) {
      showToast('Please provide a valid barcode.', 'info');
      return;
    }
    const sku = quickSku.trim() || `SKU-${barcode.slice(-5)}`;
    const baseName = quickName.trim() || `Item ${sku}`;
    const uom = quickUom.trim();
    const name = uom && !baseName.toLowerCase().includes(uom.toLowerCase()) ? `${baseName} ${uom}` : baseName;
    const packRaw = Number(quickPackSize);
    const packSize = quickPackSize.trim() && !isNaN(packRaw) && packRaw >= 1 ? Math.round(packRaw) : 1;
    const parsedCost = quickUnitCost.trim() === '' ? 0 : parseFloat(quickUnitCost);
    if (isNaN(parsedCost) || parsedCost < 0) {
      showToast('Please enter a valid unit cost.', 'info');
      return;
    }

    const trimmedSupplier = quickSupplier.trim();
    const savedSup = trimmedSupplier ? findSupplierProfile(supplierProfiles, trimmedSupplier) : undefined;
    const resolvedEmail = quickSupplierEmail.trim() || savedSup?.supplierEmail || '';
    const resolvedFax = quickSupplierFax.trim() || savedSup?.supplierFax || '';
    const resolvedPhone = quickSupplierPhone.trim() || savedSup?.supplierPhone || '';
    const resolvedAbn = quickSupplierAbn.trim() || savedSup?.supplierAbn || '';

    if (trimmedSupplier) {
      setSupplierProfiles((prev) =>
        upsertSupplierProfileList(prev, {
          supplierName: trimmedSupplier,
          supplierEmail: resolvedEmail,
          supplierFax: resolvedFax,
          supplierPhone: resolvedPhone,
          supplierAbn: resolvedAbn,
        })
      );
    }

    const newItem: ScanCatalogueItem = {
      barcode,
      sku,
      name,
      brand: quickBrand.trim() || undefined,
      uomLabel: uom || undefined,
      supplierName: trimmedSupplier,
      supplierEmail: resolvedEmail,
      supplierFax: resolvedFax,
      supplierPhone: resolvedPhone,
      supplierAbn: resolvedAbn,
      packSize,
      unitCostExGst: Math.max(0, Number(parsedCost.toFixed(2))),
      gstApplicable: quickGst,
      source: 'manual',
      estimatedFields:
        !trimmedSupplier || quickUnitCost.trim() === '' || quickPackSize.trim() === ''
          ? {
              supplier: !trimmedSupplier,
              unitCost: quickUnitCost.trim() === '',
              packSize: quickPackSize.trim() === '',
            }
          : undefined,
      updatedAt: new Date().toISOString(),
    };

    upsertCatalogueItem(newItem);
    addCatalogueItemToPo(newItem, `Saved & added to PO: ${newItem.name}`);
    setShowQuickAdd(false);
    setLastNotFoundBarcode(null);
    setQuickBarcode('');
  };

  const handleToggleTorch = async () => {
    const qr = html5QrRef.current;
    if (!qr || !cameraActive) return;
    try {
      const nextState = !torchOn;
      await qr.applyVideoConstraints({
        advanced: [{ torch: nextState } as any],
      });
      setTorchOn(nextState);
    } catch {
      showToast('Torch mode not supported on this device/camera.', 'info');
    }
  };

  const searchMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return catalogue.slice(0, 20);
    return catalogue.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.sku.toLowerCase().includes(q) ||
        c.barcode.toLowerCase().includes(q) ||
        (c.brand && c.brand.toLowerCase().includes(q)) ||
        (c.supplierName && c.supplierName.toLowerCase().includes(q))
    );
  }, [catalogue, searchQuery]);

  const handleSearchSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const q = searchQuery.trim();
    if (!q) return;

    const normalizedQ = normalizeBarcode(q);
    // Run full 4-step pipeline when code looks like a barcode/SKU or has no spaces
    if (/^[\d-]+$/.test(normalizedQ) || q.split(/\s+/).length === 1) {
      setSearchQuery('');
      await processScannedBarcode(q, false);
      return;
    }

    // Text name search fallback: match top search result if unambiguous, otherwise open Quick Add with query as product name
    const topMatch = searchMatches[0];
    if (topMatch) {
      addCatalogueItemToPo(topMatch);
      setSearchQuery('');
    } else {
      const gstGuess = inferAuGroceryGstStatus(q);
      setQuickBarcode(`MANUAL-${Date.now().toString().slice(-6)}`);
      setQuickSku('');
      setQuickName(q);
      setQuickBrand('');
      setQuickUom('');
      setQuickGst(gstGuess.gstApplicable);
      setShowQuickAdd(true);
    }
  };

  const handleSimulateRandomScan = () => {
    if (catalogue.length === 0) {
      showToast('No items in catalogue to simulate scan. Add a product first.', 'info');
      return;
    }
    const rand = catalogue[Math.floor(Math.random() * catalogue.length)];
    processScannedBarcode(rand.barcode, false);
  };

  // Catalogue Merge/Replace & RangeCraft Sync
  const handleImportComplete = (importedItems: ScanCatalogueItem[], mode: 'merge' | 'replace') => {
    if (mode === 'replace') {
      setCatalogue(importedItems);
      showToast(`Replaced barcode catalogue with ${importedItems.length} SKUs.`, 'success');
      return;
    }
    setCatalogue((prev) => {
      const map = new Map<string, ScanCatalogueItem>();
      prev.forEach((item) => map.set(normalizeBarcode(item.barcode), item));
      importedItems.forEach((item) => map.set(normalizeBarcode(item.barcode), item));
      return Array.from(map.values());
    });
    showToast(`Merged ${importedItems.length} SKUs into persistent barcode catalogue.`, 'success');
  };

  const handleSyncRangeProducts = () => {
    if (rangeProducts.length === 0) {
      showToast('Your RangeCraft Product Catalog is currently empty. Add SKUs there or import a CSV here.', 'info');
      return;
    }
    const converted = convertRangeProductsToScanCatalogue(rangeProducts);
    setCatalogue((prev) => {
      const map = new Map<string, ScanCatalogueItem>();
      prev.forEach((item) => map.set(normalizeBarcode(item.barcode), item));
      converted.forEach((item) => {
        const bySku = Array.from(map.values()).find(
          (existing) => existing.sku.toLowerCase() === item.sku.toLowerCase()
        );
        if (bySku) {
          map.set(normalizeBarcode(bySku.barcode), {
            ...bySku,
            name: item.name,
            supplierName: item.supplierName,
            packSize: item.packSize,
            unitCostExGst: item.unitCostExGst,
            updatedAt: item.updatedAt,
          });
        } else {
          map.set(normalizeBarcode(item.barcode), item);
        }
      });
      return Array.from(map.values());
    });
    showToast(`Synced ${converted.length} RangeCraft SKUs into Scan & Order catalogue.`, 'success');
  };

  // Supplier Auto-Grouping & Totals (merges saved local supplier directory details)
  const supplierGroups = useMemo<ScanSupplierGroup[]>(
    () => groupPoLinesBySupplier(lines, supplierProfiles),
    [lines, supplierProfiles]
  );

  useEffect(() => {
    if (
      activeSupplierTab !== 'all' &&
      !supplierGroups.some((g) => g.supplierName === activeSupplierTab)
    ) {
      setActiveSupplierTab('all');
    }
  }, [supplierGroups, activeSupplierTab]);

  const visibleGroups = useMemo(
    () =>
      activeSupplierTab === 'all'
        ? supplierGroups
        : supplierGroups.filter((g) => g.supplierName === activeSupplierTab),
    [supplierGroups, activeSupplierTab]
  );

  const grandTotals = useMemo(() => {
    return supplierGroups.reduce(
      (acc, g) => ({
        cartons: acc.cartons + g.totalCartons,
        units: acc.units + g.totalUnits,
        subtotalExGst: Number((acc.subtotalExGst + g.subtotalExGst).toFixed(2)),
        gstAmount: Number((acc.gstAmount + g.gstAmount).toFixed(2)),
        totalIncGst: Number((acc.totalIncGst + g.totalIncGst).toFixed(2)),
      }),
      { cartons: 0, units: 0, subtotalExGst: 0, gstAmount: 0, totalIncGst: 0 }
    );
  }, [supplierGroups]);

  // Line Item Mutations + Catalogue & Supplier Directory Sync
  const syncLineUpdatesToCatalogue = useCallback(
    (
      targetLine: ScanPoLineItem,
      updates: Partial<ScanPoLineItem>,
      nextEstimated: ScanEstimatedFields | undefined
    ) => {
      setCatalogue((prev) =>
        prev.map((item) => {
          if (!isSameBarcode(item.barcode, targetLine.barcode)) return item;
          return {
            ...item,
            supplierName: updates.supplierName !== undefined ? updates.supplierName : item.supplierName,
            supplierEmail:
              updates.supplierEmail !== undefined ? updates.supplierEmail : item.supplierEmail,
            supplierFax:
              updates.supplierFax !== undefined ? updates.supplierFax : item.supplierFax,
            supplierPhone:
              updates.supplierPhone !== undefined ? updates.supplierPhone : item.supplierPhone,
            supplierAbn:
              updates.supplierAbn !== undefined ? updates.supplierAbn : item.supplierAbn,
            supplierContact:
              updates.supplierContact !== undefined ? updates.supplierContact : item.supplierContact,
            supplierAccountNumber:
              updates.supplierAccountNumber !== undefined
                ? updates.supplierAccountNumber
                : item.supplierAccountNumber,
            supplierAddress:
              updates.supplierAddress !== undefined ? updates.supplierAddress : item.supplierAddress,
            packSize: updates.packSize !== undefined ? updates.packSize : item.packSize,
            unitCostExGst:
              updates.unitCostExGst !== undefined ? updates.unitCostExGst : item.unitCostExGst,
            gstApplicable:
              updates.gstApplicable !== undefined ? updates.gstApplicable : item.gstApplicable,
            estimatedFields: nextEstimated,
            updatedAt: new Date().toISOString(),
          };
        })
      );
    },
    []
  );

  const updateLineFields = useCallback(
    (
      id: string,
      updates: Partial<ScanPoLineItem>,
      confirmedKeys: Array<keyof ScanEstimatedFields>
    ) => {
      let targetLine: ScanPoLineItem | undefined;
      const resolvedUpdates: Partial<ScanPoLineItem> = { ...updates };
      let nextEstimated: ScanEstimatedFields | undefined;

      // Auto-populate ONLY from saved local Supplier Directory or saved device catalogue (never guessed)
      if (updates.supplierName !== undefined) {
        const cleanSup = updates.supplierName.trim();
        resolvedUpdates.supplierName = cleanSup;
        if (cleanSup) {
          const profile = findSupplierProfile(supplierProfilesRef.current, cleanSup);
          const matchedCat = catalogueRef.current.find(
            (c) => c.supplierName.trim().toLowerCase() === cleanSup.toLowerCase()
          );
          if (profile) {
            if (!updates.supplierEmail && profile.supplierEmail) {
              resolvedUpdates.supplierEmail = profile.supplierEmail;
            }
            if (!updates.supplierFax && profile.supplierFax) {
              resolvedUpdates.supplierFax = profile.supplierFax;
            }
            if (!updates.supplierPhone && profile.supplierPhone) {
              resolvedUpdates.supplierPhone = profile.supplierPhone;
            }
            if (!updates.supplierAbn && profile.supplierAbn) {
              resolvedUpdates.supplierAbn = profile.supplierAbn;
            }
            if (!updates.supplierContact && profile.supplierContact) {
              resolvedUpdates.supplierContact = profile.supplierContact;
            }
            if (!updates.supplierAccountNumber && profile.supplierAccountNumber) {
              resolvedUpdates.supplierAccountNumber = profile.supplierAccountNumber;
            }
            if (!updates.supplierAddress && profile.supplierAddress) {
              resolvedUpdates.supplierAddress = profile.supplierAddress;
            }
          } else if (matchedCat) {
            if (!updates.supplierEmail && matchedCat.supplierEmail) {
              resolvedUpdates.supplierEmail = matchedCat.supplierEmail;
            }
            if (!updates.supplierFax && matchedCat.supplierFax) {
              resolvedUpdates.supplierFax = matchedCat.supplierFax;
            }
            if (!updates.supplierPhone && matchedCat.supplierPhone) {
              resolvedUpdates.supplierPhone = matchedCat.supplierPhone;
            }
            if (!updates.supplierAbn && matchedCat.supplierAbn) {
              resolvedUpdates.supplierAbn = matchedCat.supplierAbn;
            }
          }
        }
      }

      setLines((prev) =>
        prev.map((l) => {
          if (l.id !== id) return l;
          targetLine = l;
          const mergedEst: ScanEstimatedFields = { ...(l.estimatedFields || {}) };
          confirmedKeys.forEach((k) => {
            delete mergedEst[k];
          });
          nextEstimated = Object.values(mergedEst).some(Boolean) ? mergedEst : undefined;
          return {
            ...l,
            ...resolvedUpdates,
            estimatedFields: nextEstimated,
          };
        })
      );

      if (targetLine) {
        syncLineUpdatesToCatalogue(targetLine, resolvedUpdates, nextEstimated);
      }
    },
    [syncLineUpdatesToCatalogue]
  );

  // Edit Supplier Details (Email, Fax, Phone, ABN, Contact, Account#, Address, Payment Terms, or assign Supplier Name)
  const updateSupplierGroupDetails = useCallback(
    (
      groupSupplierName: string,
      updates: Partial<ScanSupplierProfile>,
      options?: { commitRename?: boolean }
    ) => {
      const isUnassigned = groupSupplierName === UNASSIGNED_SUPPLIER_LABEL;
      const requestedName =
        updates.supplierName !== undefined ? updates.supplierName.trim() : groupSupplierName;
      const nextSupplierName = options?.commitRename
        ? requestedName
        : isUnassigned
        ? ''
        : groupSupplierName;

      const savedProfile =
        options?.commitRename && requestedName
          ? findSupplierProfile(supplierProfilesRef.current, requestedName)
          : !isUnassigned
          ? findSupplierProfile(supplierProfilesRef.current, groupSupplierName)
          : undefined;

      const resolvedEmail =
        updates.supplierEmail !== undefined
          ? updates.supplierEmail
          : options?.commitRename && savedProfile?.supplierEmail
          ? savedProfile.supplierEmail
          : undefined;
      const resolvedFax =
        updates.supplierFax !== undefined
          ? updates.supplierFax
          : options?.commitRename && savedProfile?.supplierFax
          ? savedProfile.supplierFax
          : undefined;
      const resolvedPhone =
        updates.supplierPhone !== undefined
          ? updates.supplierPhone
          : options?.commitRename && savedProfile?.supplierPhone
          ? savedProfile.supplierPhone
          : undefined;
      const resolvedAbn =
        updates.supplierAbn !== undefined
          ? updates.supplierAbn
          : options?.commitRename && savedProfile?.supplierAbn
          ? savedProfile.supplierAbn
          : undefined;
      const resolvedContact =
        updates.supplierContact !== undefined
          ? updates.supplierContact
          : options?.commitRename && savedProfile?.supplierContact
          ? savedProfile.supplierContact
          : undefined;
      const resolvedAccount =
        updates.supplierAccountNumber !== undefined
          ? updates.supplierAccountNumber
          : options?.commitRename && savedProfile?.supplierAccountNumber
          ? savedProfile.supplierAccountNumber
          : undefined;
      const resolvedAddress =
        updates.supplierAddress !== undefined
          ? updates.supplierAddress
          : options?.commitRename && savedProfile?.supplierAddress
          ? savedProfile.supplierAddress
          : undefined;

      const affectedBarcodes = new Set<string>();
      setLines((prev) =>
        prev.map((l) => {
          const lineGroupKey = l.supplierName.trim() || UNASSIGNED_SUPPLIER_LABEL;
          if (lineGroupKey !== groupSupplierName) return l;
          affectedBarcodes.add(normalizeBarcode(l.barcode));
          const mergedEst = l.estimatedFields ? { ...l.estimatedFields } : undefined;
          if (mergedEst && nextSupplierName) {
            delete mergedEst.supplier;
          }
          const cleanedEst =
            mergedEst && Object.values(mergedEst).some(Boolean) ? mergedEst : undefined;

          return {
            ...l,
            supplierName: options?.commitRename ? nextSupplierName : l.supplierName,
            supplierEmail: resolvedEmail !== undefined ? resolvedEmail : l.supplierEmail,
            supplierFax: resolvedFax !== undefined ? resolvedFax : l.supplierFax,
            supplierPhone: resolvedPhone !== undefined ? resolvedPhone : l.supplierPhone,
            supplierAbn: resolvedAbn !== undefined ? resolvedAbn : l.supplierAbn,
            supplierContact: resolvedContact !== undefined ? resolvedContact : l.supplierContact,
            supplierAccountNumber:
              resolvedAccount !== undefined ? resolvedAccount : l.supplierAccountNumber,
            supplierAddress: resolvedAddress !== undefined ? resolvedAddress : l.supplierAddress,
            estimatedFields: cleanedEst,
          };
        })
      );

      if (affectedBarcodes.size > 0) {
        setCatalogue((prev) =>
          prev.map((c) => {
            if (!affectedBarcodes.has(normalizeBarcode(c.barcode))) return c;
            return {
              ...c,
              supplierName: options?.commitRename ? nextSupplierName : c.supplierName,
              supplierEmail: resolvedEmail !== undefined ? resolvedEmail : c.supplierEmail,
              supplierFax: resolvedFax !== undefined ? resolvedFax : c.supplierFax,
              supplierPhone: resolvedPhone !== undefined ? resolvedPhone : c.supplierPhone,
              supplierAbn: resolvedAbn !== undefined ? resolvedAbn : c.supplierAbn,
              supplierContact: resolvedContact !== undefined ? resolvedContact : c.supplierContact,
              supplierAccountNumber:
                resolvedAccount !== undefined ? resolvedAccount : c.supplierAccountNumber,
              supplierAddress: resolvedAddress !== undefined ? resolvedAddress : c.supplierAddress,
              updatedAt: new Date().toISOString(),
            };
          })
        );
      }

      const targetProfileName = (options?.commitRename ? nextSupplierName : groupSupplierName).trim();
      if (targetProfileName && targetProfileName !== UNASSIGNED_SUPPLIER_LABEL) {
        setSupplierProfiles((prev) =>
          upsertSupplierProfileList(prev, {
            supplierName: targetProfileName,
            supplierEmail: resolvedEmail,
            supplierFax: resolvedFax,
            supplierPhone: resolvedPhone,
            supplierAbn: resolvedAbn,
            supplierContact: resolvedContact,
            supplierAccountNumber: resolvedAccount,
            supplierAddress: resolvedAddress,
            paymentTerms: updates.paymentTerms,
          })
        );
      }

      if (options?.commitRename && nextSupplierName && nextSupplierName !== groupSupplierName) {
        setExpandedSupplierDetails((prev) => {
          const next = { ...prev };
          if (next[groupSupplierName]) {
            next[nextSupplierName] = true;
            delete next[groupSupplierName];
          }
          return next;
        });
        if (activeSupplierTab === groupSupplierName) {
          setActiveSupplierTab(nextSupplierName);
        }
      }
    },
    [activeSupplierTab]
  );

  const updateLineCartons = (id: string, delta: number) => {
    setLines((prev) =>
      prev.map((l) => (l.id === id ? { ...l, cartonQty: Math.max(1, l.cartonQty + delta) } : l))
    );
  };

  const toggleLineGst = (id: string) => {
    const existing = lines.find((l) => l.id === id);
    if (!existing) return;
    updateLineFields(id, { gstApplicable: !existing.gstApplicable }, ['gst']);
  };

  const deleteLine = (id: string) => {
    setLines((prev) => prev.filter((l) => l.id !== id));
  };

  const handleClearPo = () => {
    setLines([]);
    setMetadata((prev) => ({
      ...prev,
      poNumber: generatePoNumber(),
      issueDate: getDefaultIssueDate(),
    }));
    showToast('Cleared active Purchase Order lines and issued a fresh PO number.', 'info');
  };

  // History Tracking & Template Reload Helpers
  const openSupplierHistoryModal = (supplierName: string | null) => {
    setHistorySupplierFilter(supplierName);
    setIsHistoryModalOpen(true);
  };

  const handleSaveCurrentSupplierSnapshot = () => {
    if (!historySupplierFilter) return;
    const targetGroup = supplierGroups.find(
      (g) => g.supplierName.toLowerCase() === historySupplierFilter.toLowerCase()
    );
    if (!targetGroup) return;
    setOrderHistory((prev) => recordSupplierPoSnapshot(prev, metadata, targetGroup, 'manual'));
    showToast(`Saved ${targetGroup.supplierName} (${metadata.poNumber}) to Order History.`, 'success');
  };

  const handleSaveAllToHistory = () => {
    if (supplierGroups.length === 0) {
      showToast('Scan or add at least one product before saving to Order History.', 'info');
      return;
    }
    setOrderHistory((prev) =>
      supplierGroups.reduce(
        (acc, g) => recordSupplierPoSnapshot(acc, metadata, g, 'manual'),
        prev
      )
    );
    setShowAllShareMenu(false);
    setShareMenuTarget(null);
    showToast(
      `Saved ${supplierGroups.length} supplier PO${supplierGroups.length === 1 ? '' : 's'} to Order History.`,
      'success'
    );
  };

  const handleLoadHistoryTemplate = (
    entry: ScanPoHistoryEntry,
    mode: 'fresh_draft' | 'merge'
  ) => {
    const clonedLines: ScanPoLineItem[] = entry.lines.map((l, idx) => ({
      ...l,
      id: `${l.barcode}-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
    }));

    if (mode === 'fresh_draft') {
      setLines(clonedLines);
      setMetadata((prev) => ({
        ...prev,
        orderMode: entry.orderMode,
        poNumber: generatePoNumber(),
        issueDate: getDefaultIssueDate(),
        storeName: entry.storeName || prev.storeName,
        storeAbn: entry.storeAbn ?? prev.storeAbn,
        storeEmail: entry.storeEmail || prev.storeEmail,
        storePhone: entry.storePhone ?? prev.storePhone,
        storeAddress: entry.storeAddress ?? prev.storeAddress,
        deliveryAddress: entry.deliveryAddress ?? prev.deliveryAddress,
        buyerContact: entry.buyerContact ?? prev.buyerContact,
        paymentTerms: entry.paymentTerms ?? prev.paymentTerms,
        deliveryDate: getDefaultDeliveryDate(),
        notes: entry.notes || prev.notes,
      }));
      setActiveSupplierTab(entry.supplierName);
      showToast(
        `Loaded ${entry.poNumber} (${entry.supplierName}) as a fresh draft template.`,
        'success'
      );
    } else {
      setLines((prev) => {
        const next = [...prev];
        clonedLines.forEach((incoming) => {
          const existingIdx = next.findIndex(
            (l) => normalizeBarcode(l.barcode) === normalizeBarcode(incoming.barcode)
          );
          if (existingIdx >= 0) {
            next[existingIdx] = {
              ...next[existingIdx],
              cartonQty: next[existingIdx].cartonQty + incoming.cartonQty,
            };
          } else {
            next.push(incoming);
          }
        });
        return next;
      });
      setActiveSupplierTab(entry.supplierName);
      showToast(
        `Merged ${clonedLines.length} lines from ${entry.poNumber} (${entry.supplierName}) into current PO.`,
        'success'
      );
    }

    setIsHistoryModalOpen(false);
  };

  const handleDeleteHistoryEntry = (id: string) => {
    setOrderHistory((prev) => prev.filter((item) => item.id !== id));
    showToast('Removed order from history.', 'info');
  };

  // Multi-Format Save & Share Helpers (PDF, Print/Fax, Excel .xlsx, CSV, Email, Share/Copy)
  const resolveTargetGroups = (target: 'all' | string): ScanSupplierGroup[] =>
    target === 'all'
      ? supplierGroups
      : supplierGroups.filter((g) => g.supplierName === target);

  const triggerPrint = (supplier: 'all' | string) => {
    const groupsToRecord = resolveTargetGroups(supplier);
    if (groupsToRecord.length === 0) {
      showToast('Scan or add at least one product before printing a PO.', 'info');
      return;
    }
    setOrderHistory((prev) =>
      groupsToRecord.reduce(
        (acc, g) => recordSupplierPoSnapshot(acc, metadata, g, 'print'),
        prev
      )
    );
    setShowAllShareMenu(false);
    setShareMenuTarget(null);
    setPrintTargetSupplier(supplier);
    window.setTimeout(() => {
      window.print();
    }, 80);
  };

  const handleDownloadPdf = (target: 'all' | string) => {
    const targetGroups = resolveTargetGroups(target);
    if (targetGroups.length === 0) {
      showToast('Scan or add at least one product before downloading a PDF.', 'info');
      return;
    }
    downloadScanPoPdf(metadata, targetGroups);
    setOrderHistory((prev) =>
      targetGroups.reduce((acc, g) => recordSupplierPoSnapshot(acc, metadata, g, 'pdf'), prev)
    );
    setShowAllShareMenu(false);
    setShareMenuTarget(null);
    showToast(
      targetGroups.length === 1
        ? `Downloaded A4 Purchase Order PDF for ${targetGroups[0].supplierName}.`
        : `Downloaded multi-supplier Purchase Order PDF (${targetGroups.length} POs).`,
      'success'
    );
  };

  const handleDownloadExcel = (target: 'all' | string) => {
    const targetGroups = resolveTargetGroups(target);
    if (targetGroups.length === 0) {
      showToast('Scan or add at least one product before downloading Excel.', 'info');
      return;
    }
    downloadScanPoExcel(metadata, targetGroups);
    setOrderHistory((prev) =>
      targetGroups.reduce((acc, g) => recordSupplierPoSnapshot(acc, metadata, g, 'xlsx'), prev)
    );
    setShowAllShareMenu(false);
    setShareMenuTarget(null);
    showToast(
      targetGroups.length === 1
        ? `Downloaded Excel (.xlsx) workbook for ${targetGroups[0].supplierName}.`
        : `Downloaded Excel (.xlsx) workbook for ${targetGroups.length} supplier POs.`,
      'success'
    );
  };

  const handleDownloadCsv = (target: 'all' | string) => {
    const targetGroups = resolveTargetGroups(target);
    if (targetGroups.length === 0) {
      showToast('Scan or add at least one product before downloading CSV.', 'info');
      return;
    }
    downloadScanPoCsv(metadata, targetGroups);
    setOrderHistory((prev) =>
      targetGroups.reduce((acc, g) => recordSupplierPoSnapshot(acc, metadata, g, 'csv'), prev)
    );
    setShowAllShareMenu(false);
    setShareMenuTarget(null);
    showToast(
      targetGroups.length === 1
        ? `Downloaded PO CSV for ${targetGroups[0].supplierName}.`
        : `Downloaded PO CSV for ${targetGroups.length} suppliers.`,
      'success'
    );
  };

  const handleEmailPo = (group: ScanSupplierGroup, recipientMode: 'supplier' | 'store' | 'both') => {
    const { mailtoUrl, toList } = buildScanPoMailtoUrl(metadata, group, recipientMode);
    setOrderHistory((prev) => recordSupplierPoSnapshot(prev, metadata, group, 'email'));
    setEmailPopoverSupplier(null);
    setShareMenuTarget(null);
    window.location.href = mailtoUrl;

    if (toList.length === 0) {
      showToast('Opened email draft (no email address saved yet — enter recipient in your mail app).', 'info');
    } else {
      showToast(`Opened PO email draft for ${group.supplierName}.`, 'success');
    }
  };

  const handleShareOrCopyPo = async (target: 'all' | string, mode: 'copy' | 'native') => {
    const targetGroups = resolveTargetGroups(target);
    if (targetGroups.length === 0) {
      showToast('Scan or add at least one product before sharing a PO.', 'info');
      return;
    }
    const summaryText = buildScanPoShareText(metadata, targetGroups);
    setOrderHistory((prev) =>
      targetGroups.reduce((acc, g) => recordSupplierPoSnapshot(acc, metadata, g, 'share'), prev)
    );
    setShowAllShareMenu(false);
    setShareMenuTarget(null);

    if (mode === 'native' && typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: `Purchase Order ${metadata.poNumber}`,
          text: summaryText,
        });
        showToast('Shared Purchase Order summary.', 'success');
        return;
      } catch (err: any) {
        if (err?.name === 'AbortError') return;
      }
    }

    try {
      await navigator.clipboard.writeText(summaryText);
      showToast('Copied formatted Purchase Order summary to clipboard.', 'success');
    } catch {
      showToast('Could not access clipboard automatically — use PDF or Excel download.', 'info');
    }
  };

  // Shared Styling Tokens
  const cardBg = isLight
    ? 'bg-white border-slate-200 text-slate-900'
    : 'bg-[#111726] border-slate-800 text-slate-100';
  const inputCls = isLight
    ? 'bg-slate-50 border-slate-300 text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white'
    : 'bg-slate-950 border-slate-700 text-slate-100 placeholder:text-slate-500 focus:border-blue-500';
  const mutedText = isLight ? 'text-slate-600' : 'text-slate-400';

  return (
    <>
      <div className="no-print space-y-5 pb-28 md:pb-24">
        {/* Top Module Header & Catalogue Controls */}
        <div
          className={`rounded-2xl border p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 ${cardBg}`}
        >
          <div className="space-y-1">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0">
                <ScanBarcode className="w-5 h-5" />
              </div>
              <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight">
                Store Scan &amp; PO Builder
              </h1>
            </div>
            <div className={`flex flex-wrap items-center gap-2 text-xs ${mutedText}`}>
              <span>{catalogue.length} SKUs saved on device</span>
              <span aria-hidden="true">·</span>
              <span>EAN-13 / UPC / Code-128 ready</span>
              <span aria-hidden="true">·</span>
              <span>Auto-splits by supplier</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {catalogue.length === 0 && (
              <button
                type="button"
                onClick={handleLoadSampleScanCatalogue}
                className={`min-h-[44px] px-3.5 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap transition-colors ${
                  isLight
                    ? 'bg-amber-50 border-amber-300 text-amber-900 hover:bg-amber-100'
                    : 'bg-amber-950/40 border-amber-700/70 text-amber-200 hover:bg-amber-900/50'
                }`}
              >
                <Sparkles className="w-4 h-4" />
                <span>Load Sample Scan SKUs</span>
              </button>
            )}
            {rangeProducts.length > 0 && (
              <button
                type="button"
                onClick={handleSyncRangeProducts}
                className={`min-h-[44px] px-3.5 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap transition-colors ${
                  isLight
                    ? 'bg-slate-50 border-slate-300 text-slate-800 hover:bg-slate-100'
                    : 'bg-slate-900 border-slate-700 text-slate-200 hover:bg-slate-800'
                }`}
              >
                <RefreshCw className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <span>Sync RangeCraft SKUs ({rangeProducts.length})</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setIsImporterOpen(true)}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap shadow-xs transition-colors"
            >
              <Upload className="w-4 h-4" />
              <span>Import Catalogue (CSV / Excel)</span>
            </button>
          </div>
        </div>

        {/* Rep Draft Watermark Banner on Workspace */}
        {metadata.orderMode === 'rep_draft' && (
          <div
            className={`rounded-2xl border px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
              isLight
                ? 'bg-amber-50 border-amber-300 text-amber-950'
                : 'bg-amber-950/30 border-amber-700/70 text-amber-200'
            }`}
          >
            <div className="flex items-center gap-2.5 text-xs font-bold">
              <ClipboardEdit className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
              <span>Draft – Pending Store Approval · Rep Replenishment Mode Active</span>
            </div>
            <span className="text-[11px] opacity-85">
              Printouts and emails include store manager sign-off verification
            </span>
          </div>
        )}

        {/* Main Responsive Workspace Grid (1-col mobile -> 12-col desktop) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* LEFT COLUMN (5 cols desktop): Live Camera Scanner + Manual/Bluetooth + Quick Add */}
          <div className="lg:col-span-5 space-y-4">
            {/* Scanner Card */}
            <section className={`rounded-2xl border p-4 space-y-3.5 ${cardBg}`}>
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold">Barcode Scanner</h2>
                  <p className={`text-xs ${mutedText}`}>
                    1.5s duplicate cooldown · Rear camera or Bluetooth HID
                  </p>
                </div>
                <span
                  className={`text-[11px] font-bold px-2.5 py-1 rounded-lg border whitespace-nowrap ${
                    cameraStatus === 'active'
                      ? isLight
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                        : 'bg-emerald-950/50 border-emerald-700 text-emerald-300'
                      : cameraStatus === 'restricted' || cameraStatus === 'error'
                      ? isLight
                        ? 'bg-amber-50 border-amber-200 text-amber-800'
                        : 'bg-amber-950/40 border-amber-700 text-amber-300'
                      : isLight
                      ? 'bg-slate-100 border-slate-200 text-slate-600'
                      : 'bg-slate-800 border-slate-700 text-slate-300'
                  }`}
                >
                  {cameraStatus === 'active'
                    ? 'Camera Live'
                    : cameraStatus === 'starting'
                    ? 'Starting...'
                    : cameraStatus === 'restricted'
                    ? 'Preview / Fallback'
                    : cameraStatus === 'error'
                    ? 'Camera Error'
                    : 'Camera Idle'}
                </span>
              </div>

              {/* Camera Viewfinder Container */}
              <div
                className={`relative rounded-xl border overflow-hidden min-h-[190px] flex flex-col items-center justify-center ${
                  isLight ? 'bg-slate-900 border-slate-300' : 'bg-black border-slate-800'
                }`}
              >
                <div id={SCAN_READER_ELEMENT_ID} className="w-full" />

                {!cameraActive && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center text-center p-4 text-slate-200">
                    <Camera className="w-8 h-8 text-blue-400 mb-2" />
                    <p className="text-xs font-semibold">
                      {cameraStatus === 'restricted' || cameraStatus === 'error'
                        ? 'Live camera blocked in current frame'
                        : 'Tap Start Camera to scan aisle barcodes'}
                    </p>
                    <p className="text-[11px] text-slate-400 mt-1 max-w-xs">
                      {cameraErrorMsg ||
                        'Supports EAN-13, EAN-8, UPC-A, UPC-E & Code-128 with instant beep feedback.'}
                    </p>
                  </div>
                )}

                {/* Green Confirmation Flash Overlay */}
                {scanFlashItem && (
                  <div className="absolute inset-x-3 bottom-3 z-20 rounded-xl bg-emerald-600/95 text-white px-3.5 py-2.5 shadow-lg flex items-center gap-2 text-xs font-bold">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span className="truncate">Scanned: {scanFlashItem}</span>
                  </div>
                )}
              </div>

              {/* Camera Controls Row (All >=44px touch targets) */}
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={startCamera}
                  className={`min-h-[44px] px-3 py-2 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors ${
                    cameraActive
                      ? 'bg-rose-600 hover:bg-rose-700 text-white'
                      : 'bg-blue-600 hover:bg-blue-700 text-white'
                  }`}
                >
                  {cameraActive ? <CameraOff className="w-4 h-4" /> : <Camera className="w-4 h-4" />}
                  <span>{cameraActive ? 'Stop' : 'Start Camera'}</span>
                </button>

                <button
                  type="button"
                  disabled={!torchSupported || !cameraActive}
                  onClick={handleToggleTorch}
                  title={
                    torchSupported
                      ? 'Toggle camera torch'
                      : 'Torch available when rear camera is active on supported devices'
                  }
                  className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap transition-colors ${
                    torchOn
                      ? 'bg-amber-500 border-amber-500 text-slate-950 font-bold'
                      : isLight
                      ? 'bg-slate-50 border-slate-300 text-slate-800 hover:bg-slate-100'
                      : 'bg-slate-900 border-slate-700 text-slate-200 hover:bg-slate-800'
                  }`}
                >
                  <Flashlight className="w-4 h-4" />
                  <span>{torchOn ? 'Torch On' : 'Torch'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setAudioBeepEnabled((v) => !v)}
                  className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors ${
                    audioBeepEnabled
                      ? isLight
                        ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                        : 'bg-emerald-950/40 border-emerald-700 text-emerald-300'
                      : isLight
                      ? 'bg-slate-50 border-slate-300 text-slate-600'
                      : 'bg-slate-900 border-slate-700 text-slate-400'
                  }`}
                >
                  {audioBeepEnabled ? (
                    <Volume2 className="w-4 h-4" />
                  ) : (
                    <VolumeX className="w-4 h-4" />
                  )}
                  <span>{audioBeepEnabled ? 'Beep On' : 'Beep Off'}</span>
                </button>
              </div>

              {/* Hidden file input for mobile/desktop Product Photo AI Recognition */}
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handlePhotoFileSelected}
                className="hidden"
              />

              {/* Product Photo AI Identification Bar (Step 3 fallback for any unlabelled or obscure item) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {cameraActive && (
                  <button
                    type="button"
                    disabled={Boolean(lookingUpBarcode)}
                    onClick={handleCaptureCameraPhoto}
                    className="min-h-[44px] px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
                  >
                    <Camera className="w-4 h-4 shrink-0" />
                    <span>Snap Product Photo (AI ID)</span>
                  </button>
                )}
                <button
                  type="button"
                  disabled={Boolean(lookingUpBarcode)}
                  onClick={() => fileInputRef.current?.click()}
                  className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap transition-colors ${
                    cameraActive ? '' : 'sm:col-span-2'
                  } ${
                    isLight
                      ? 'bg-blue-50 border-blue-200 text-blue-700 hover:bg-blue-100'
                      : 'bg-blue-950/40 border-blue-800 text-blue-300 hover:bg-blue-900/50'
                  }`}
                >
                  <ImagePlus className="w-4 h-4 shrink-0" />
                  <span>Snap / Upload Product Photo (AI ID)</span>
                </button>
              </div>

              {/* Step 2 / Step 3 Active Lookup Loading Banner */}
              {lookingUpBarcode && (
                <div
                  className={`rounded-xl border p-3 flex items-center justify-between gap-3 ${
                    isLight
                      ? 'bg-blue-50/80 border-blue-200 text-blue-950'
                      : 'bg-blue-950/40 border-blue-800 text-blue-100'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Loader2 className="w-4 h-4 text-blue-600 dark:text-blue-400 animate-spin shrink-0" />
                    <div className="min-w-0">
                      <p className="text-xs font-bold truncate">
                        Looking up barcode {lookingUpBarcode}...
                      </p>
                      <p className={`text-[11px] truncate ${mutedText}`}>{lookupStageLabel}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={cancelActiveLookup}
                    className={`min-h-[34px] px-2.5 py-1 rounded-lg border text-[11px] font-bold cursor-pointer shrink-0 ${
                      isLight
                        ? 'bg-white border-blue-300 text-blue-800 hover:bg-blue-100'
                        : 'bg-slate-900 border-blue-700 text-blue-200 hover:bg-slate-800'
                    }`}
                  >
                    Cancel
                  </button>
                </div>
              )}

              {/* Public Registry Miss Banner — 1-Click Photo AI Prompt */}
              {!lookingUpBarcode && lastNotFoundBarcode && (
                <div
                  className={`rounded-xl border p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                    isLight
                      ? 'bg-amber-50 border-amber-200 text-amber-950'
                      : 'bg-amber-950/30 border-amber-800 text-amber-100'
                  }`}
                >
                  <div className="flex items-start gap-2 min-w-0">
                    <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <p className="text-xs font-bold">
                        Barcode <span className="font-mono">{lastNotFoundBarcode}</span> not in public DB
                      </p>
                      <p className="text-[11px] opacity-85">
                        Take a photo of the front label to auto-fill with AI, or complete Quick Add below.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      cameraActive ? handleCaptureCameraPhoto() : fileInputRef.current?.click()
                    }
                    className="min-h-[38px] px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <ImagePlus className="w-3.5 h-3.5" />
                    <span>Photo AI</span>
                  </button>
                </div>
              )}

              {/* Manual Barcode / Bluetooth HID Input + Live Dropdown */}
              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
                <form onSubmit={handleSearchSubmit} className="relative space-y-2">
                  <label className="block text-xs font-bold">
                    Any Shelf Barcode / SKU / Product Search (Auto-Lookup Ready)
                  </label>
                  <div className="flex items-center gap-2">
                    <div className="relative flex-1">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        ref={searchInputRef}
                        type="text"
                        value={searchQuery}
                        onFocus={() => setIsSearchFocused(true)}
                        onBlur={() => window.setTimeout(() => setIsSearchFocused(false), 180)}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Scan or type any barcode (e.g. 9300605121225)..."
                        className={`w-full min-h-[44px] pl-9 pr-3 rounded-xl border text-sm font-mono focus:outline-none ${inputCls}`}
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={Boolean(lookingUpBarcode)}
                      className="min-h-[44px] px-4 rounded-xl bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer whitespace-nowrap inline-flex items-center gap-1.5"
                    >
                      {lookingUpBarcode ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : null}
                      <span>{lookingUpBarcode ? 'Looking up...' : 'Add'}</span>
                    </button>
                  </div>
                  <p className={`text-[11px] ${mutedText}`}>
                    Checks local SKUs &amp; RangeCraft first, then Open Food Facts / UPCitemdb &amp; AI enrichment.
                  </p>

                  {/* Live Matching Dropdown */}
                  {(isSearchFocused || searchQuery.trim().length > 0) && searchMatches.length > 0 && (
                    <div
                      className={`rounded-xl border divide-y max-h-60 overflow-y-auto shadow-lg ${
                        isLight
                          ? 'bg-white border-slate-200 divide-slate-100'
                          : 'bg-slate-950 border-slate-800 divide-slate-800'
                      }`}
                    >
                      {searchMatches.map((item) => (
                        <button
                          key={`${item.barcode}-${item.sku}`}
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            addCatalogueItemToPo(item);
                            setSearchQuery('');
                          }}
                          className={`w-full min-h-[48px] px-3 py-2 text-left flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                            isLight ? 'hover:bg-blue-50/70' : 'hover:bg-slate-900'
                          }`}
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-bold truncate">{item.name}</p>
                            <p className={`text-[11px] font-mono truncate ${mutedText}`}>
                              {item.barcode} · {item.sku} ·{' '}
                              {item.supplierName?.trim() || 'Supplier not assigned'}
                            </p>
                          </div>
                          <div className="text-right shrink-0 tabular-nums">
                            <p className="text-xs font-mono font-bold">
                              {item.unitCostExGst > 0
                                ? `$${item.unitCostExGst.toFixed(2)}`
                                : 'Cost blank'}
                            </p>
                            <p className={`text-[10px] ${mutedText}`}>{item.packSize}/ctn</p>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </form>

                {/* Desktop Testing Simulator + Quick Add Unknown Barcode Trigger */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={handleSimulateRandomScan}
                    className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors ${
                      isLight
                        ? 'bg-indigo-50 border-indigo-200 text-indigo-700 hover:bg-indigo-100'
                        : 'bg-indigo-950/50 border-indigo-800 text-indigo-300 hover:bg-indigo-900/50'
                    }`}
                  >
                    <Sparkles className="w-4 h-4 shrink-0" />
                    <span>Simulate Random Scan</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowQuickAdd((v) => !v)}
                    className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors ${
                      showQuickAdd
                        ? 'bg-blue-600 border-blue-600 text-white'
                        : isLight
                        ? 'bg-slate-50 border-slate-300 text-slate-800 hover:bg-slate-100'
                        : 'bg-slate-900 border-slate-700 text-slate-200 hover:bg-slate-800'
                    }`}
                  >
                    <Plus className="w-4 h-4 shrink-0" />
                    <span>Quick Add Barcode</span>
                  </button>
                </div>
              </div>

              {/* Inline Quick Add Unknown Barcode Form */}
              {showQuickAdd && (
                <form
                  onSubmit={handleSaveQuickAdd}
                  className={`rounded-xl border p-3.5 space-y-3 ${
                    isLight ? 'bg-slate-50 border-slate-300' : 'bg-slate-900/80 border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                      Quick Add Product to PO &amp; Device DB
                    </h3>
                    <button
                      type="button"
                      onClick={() => setShowQuickAdd(false)}
                      className="p-1 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                      aria-label="Close Quick Add"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-semibold mb-1">Barcode *</label>
                      <input
                        type="text"
                        required
                        value={quickBarcode}
                        onChange={(e) => setQuickBarcode(e.target.value)}
                        placeholder="9310012099999"
                        className={`w-full min-h-[40px] px-3 rounded-lg border text-xs font-mono ${inputCls}`}
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold mb-1">SKU Code</label>
                      <input
                        type="text"
                        value={quickSku}
                        onChange={(e) => setQuickSku(e.target.value)}
                        placeholder="SKU-NEW-01"
                        className={`w-full min-h-[40px] px-3 rounded-lg border text-xs font-mono ${inputCls}`}
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-semibold mb-1">Product Name *</label>
                      <input
                        type="text"
                        required
                        value={quickName}
                        onChange={(e) => setQuickName(e.target.value)}
                        placeholder="e.g. Byron Bay Macadamia Cookies 200g"
                        className={`w-full min-h-[40px] px-3 rounded-lg border text-xs ${inputCls}`}
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold mb-1">Brand (optional)</label>
                      <input
                        type="text"
                        value={quickBrand}
                        onChange={(e) => setQuickBrand(e.target.value)}
                        placeholder="e.g. Kellogg's"
                        className={`w-full min-h-[40px] px-3 rounded-lg border text-xs ${inputCls}`}
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold mb-1">Net Weight / UOM</label>
                      <input
                        type="text"
                        value={quickUom}
                        onChange={(e) => setQuickUom(e.target.value)}
                        placeholder="e.g. 375g, 1L, 12-pack"
                        className={`w-full min-h-[40px] px-3 rounded-lg border text-xs ${inputCls}`}
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold mb-1">
                        Supplier Name (optional)
                      </label>
                      <input
                        type="text"
                        list="rangecraft-known-suppliers"
                        value={quickSupplier}
                        onChange={(e) => setQuickSupplier(e.target.value)}
                        placeholder="Leave blank or enter supplier..."
                        className={`w-full min-h-[40px] px-3 rounded-lg border text-xs ${inputCls}`}
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold mb-1">Supplier Email</label>
                      <input
                        type="email"
                        value={quickSupplierEmail}
                        onChange={(e) => setQuickSupplierEmail(e.target.value)}
                        placeholder="orders@supplier.com.au"
                        className={`w-full min-h-[40px] px-3 rounded-lg border text-xs ${inputCls}`}
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold mb-1">Supplier Fax</label>
                      <input
                        type="text"
                        value={quickSupplierFax}
                        onChange={(e) => setQuickSupplierFax(e.target.value)}
                        placeholder="(03) 9000 1234"
                        className={`w-full min-h-[40px] px-3 rounded-lg border text-xs font-mono ${inputCls}`}
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold mb-1">Supplier Phone</label>
                      <input
                        type="text"
                        value={quickSupplierPhone}
                        onChange={(e) => setQuickSupplierPhone(e.target.value)}
                        placeholder="1300 000 000"
                        className={`w-full min-h-[40px] px-3 rounded-lg border text-xs font-mono ${inputCls}`}
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-semibold mb-1">Supplier ABN</label>
                      <input
                        type="text"
                        value={quickSupplierAbn}
                        onChange={(e) => setQuickSupplierAbn(e.target.value)}
                        placeholder="e.g. 53 004 085 616 (optional)"
                        className={`w-full min-h-[40px] px-3 rounded-lg border text-xs font-mono ${inputCls}`}
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold mb-1">
                        Pack Size (u/ctn, optional)
                      </label>
                      <input
                        type="number"
                        min={1}
                        value={quickPackSize}
                        onChange={(e) => setQuickPackSize(e.target.value)}
                        placeholder="1"
                        className={`w-full min-h-[40px] px-3 rounded-lg border text-xs font-mono ${inputCls}`}
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold mb-1">
                        Unit Cost ex GST ($)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min={0}
                        value={quickUnitCost}
                        onChange={(e) => setQuickUnitCost(e.target.value)}
                        placeholder="Leave blank if unknown"
                        className={`w-full min-h-[40px] px-3 rounded-lg border text-xs font-mono ${inputCls}`}
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setQuickGst((v) => !v)}
                      className={`min-h-[38px] px-3 rounded-lg border text-xs font-semibold cursor-pointer ${
                        quickGst
                          ? 'bg-emerald-50 border-emerald-300 text-emerald-800 dark:bg-emerald-950/40 dark:border-emerald-700 dark:text-emerald-300'
                          : isLight
                          ? 'bg-white border-slate-300 text-slate-700'
                          : 'bg-slate-950 border-slate-700 text-slate-300'
                      }`}
                    >
                      {quickGst ? 'GST Applicable (10%)' : 'GST-Free (0%)'}
                    </button>
                    <button
                      type="submit"
                      className="min-h-[42px] px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer"
                    >
                      Save &amp; Add to PO
                    </button>
                  </div>
                </form>
              )}
            </section>
          </div>

          {/* RIGHT COLUMN (7 cols desktop): Order Mode, Metadata, Supplier Tabs & Lines */}
          <div className="lg:col-span-7 space-y-4">
            {/* Order Mode + Store Metadata Card */}
            <section className={`rounded-2xl border p-4 space-y-4 ${cardBg}`}>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-bold">Order Mode &amp; Store Details</h2>
                  <p className={`text-xs ${mutedText}`}>
                    Switch between firm Store Staff orders and Rep Replenishment drafts
                  </p>
                </div>

                {/* Mode Toggle */}
                <div
                  className={`grid grid-cols-2 p-1 rounded-xl border text-xs font-bold shrink-0 ${
                    isLight ? 'bg-slate-100 border-slate-200' : 'bg-slate-900 border-slate-800'
                  }`}
                >
                  {(
                    [
                      { id: 'store_order', label: 'Store Staff Order', icon: Store },
                      { id: 'rep_draft', label: 'Rep Draft', icon: ClipboardEdit },
                    ] as Array<{ id: ScanPoOrderMode; label: string; icon: React.FC<{ className?: string }> }>
                  ).map((modeOpt) => {
                    const ModeIcon = modeOpt.icon;
                    const active = metadata.orderMode === modeOpt.id;
                    return (
                      <button
                        key={modeOpt.id}
                        type="button"
                        onClick={() =>
                          setMetadata((prev) => ({ ...prev, orderMode: modeOpt.id }))
                        }
                        className={`min-h-[40px] px-3 py-1.5 rounded-lg inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors ${
                          active
                            ? modeOpt.id === 'rep_draft'
                              ? 'bg-amber-500 text-slate-950 shadow-xs'
                              : 'bg-blue-600 text-white shadow-xs'
                            : mutedText
                        }`}
                      >
                        <ModeIcon className="w-3.5 h-3.5 shrink-0" />
                        <span>{modeOpt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Order Metadata Grid (All Buyer / ATO Commercial Details Optional) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold mb-1">PO Number</label>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={metadata.poNumber}
                      onChange={(e) =>
                        setMetadata((prev) => ({ ...prev, poNumber: e.target.value }))
                      }
                      className={`flex-1 min-h-[42px] px-3 rounded-xl border text-xs font-mono font-bold ${inputCls}`}
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setMetadata((prev) => ({ ...prev, poNumber: generatePoNumber() }))
                      }
                      title="Generate new PO number"
                      className={`min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl border cursor-pointer ${
                        isLight
                          ? 'bg-slate-50 border-slate-300 text-slate-700 hover:bg-slate-100'
                          : 'bg-slate-900 border-slate-700 text-slate-200 hover:bg-slate-800'
                      }`}
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold mb-1">
                    PO Issue Date
                  </label>
                  <input
                    type="date"
                    value={metadata.issueDate || ''}
                    onChange={(e) =>
                      setMetadata((prev) => ({ ...prev, issueDate: e.target.value }))
                    }
                    className={`w-full min-h-[42px] px-3 rounded-xl border text-xs font-mono ${inputCls}`}
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold mb-1">
                    Requested Delivery Date
                  </label>
                  <input
                    type="date"
                    value={metadata.deliveryDate}
                    onChange={(e) =>
                      setMetadata((prev) => ({ ...prev, deliveryDate: e.target.value }))
                    }
                    className={`w-full min-h-[42px] px-3 rounded-xl border text-xs font-mono ${inputCls}`}
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold mb-1">
                    Payment Terms (optional)
                  </label>
                  <input
                    type="text"
                    value={metadata.paymentTerms || ''}
                    onChange={(e) =>
                      setMetadata((prev) => ({ ...prev, paymentTerms: e.target.value }))
                    }
                    placeholder="e.g. Net 30 Days, Net 14, COD"
                    className={`w-full min-h-[42px] px-3 rounded-xl border text-xs ${inputCls}`}
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold mb-1">
                    Store / Buyer Business Name
                  </label>
                  <input
                    type="text"
                    value={metadata.storeName}
                    onChange={(e) =>
                      setMetadata((prev) => ({ ...prev, storeName: e.target.value }))
                    }
                    placeholder="e.g. Melbourne Central Market Pty Ltd"
                    className={`w-full min-h-[42px] px-3 rounded-xl border text-xs ${inputCls}`}
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold mb-1">
                    Store ABN / Account # (optional)
                  </label>
                  <input
                    type="text"
                    value={metadata.storeAbn}
                    onChange={(e) =>
                      setMetadata((prev) => ({ ...prev, storeAbn: e.target.value }))
                    }
                    placeholder="e.g. 53 004 085 616 (ATO $1k+ orders)"
                    className={`w-full min-h-[42px] px-3 rounded-xl border text-xs font-mono ${inputCls}`}
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold mb-1">
                    Store Contact Email
                  </label>
                  <input
                    type="email"
                    value={metadata.storeEmail}
                    onChange={(e) =>
                      setMetadata((prev) => ({ ...prev, storeEmail: e.target.value }))
                    }
                    placeholder="orders@store.com.au"
                    className={`w-full min-h-[42px] px-3 rounded-xl border text-xs ${inputCls}`}
                  />
                </div>

                <div className="sm:col-span-2">
                  <button
                    type="button"
                    onClick={() => setShowMoreBuyerFields((v) => !v)}
                    className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                      isLight
                        ? 'bg-slate-50 border-slate-300 text-slate-700 hover:bg-slate-100'
                        : 'bg-slate-900 border-slate-700 text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    {showMoreBuyerFields ? (
                      <ChevronUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                    <span>
                      More Buyer &amp; Delivery Details (Contact, Phone, Billing &amp; Delivery Address)
                    </span>
                  </button>
                </div>

                {showMoreBuyerFields && (
                  <>
                    <div>
                      <label className="block text-[11px] font-semibold mb-1">
                        Buyer Contact / Ordered By
                      </label>
                      <input
                        type="text"
                        value={metadata.buyerContact || ''}
                        onChange={(e) =>
                          setMetadata((prev) => ({ ...prev, buyerContact: e.target.value }))
                        }
                        placeholder="Store Manager / Buyer name"
                        className={`w-full min-h-[42px] px-3 rounded-xl border text-xs ${inputCls}`}
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold mb-1">
                        Store Phone
                      </label>
                      <input
                        type="text"
                        value={metadata.storePhone || ''}
                        onChange={(e) =>
                          setMetadata((prev) => ({ ...prev, storePhone: e.target.value }))
                        }
                        placeholder="(03) 9000 0000"
                        className={`w-full min-h-[42px] px-3 rounded-xl border text-xs font-mono ${inputCls}`}
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-semibold mb-1">
                        Billing Street Address
                      </label>
                      <input
                        type="text"
                        value={metadata.storeAddress || ''}
                        onChange={(e) =>
                          setMetadata((prev) => ({ ...prev, storeAddress: e.target.value }))
                        }
                        placeholder="123 Elizabeth St, Melbourne VIC 3000"
                        className={`w-full min-h-[42px] px-3 rounded-xl border text-xs ${inputCls}`}
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-semibold mb-1">
                        Delivery / Receiving Dock Address
                      </label>
                      <input
                        type="text"
                        value={metadata.deliveryAddress || ''}
                        onChange={(e) =>
                          setMetadata((prev) => ({ ...prev, deliveryAddress: e.target.value }))
                        }
                        placeholder="Loading Dock B, Rear Lane (if different from billing)"
                        className={`w-full min-h-[42px] px-3 rounded-xl border text-xs ${inputCls}`}
                      />
                    </div>
                  </>
                )}

                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold mb-1">Order Notes</label>
                  <textarea
                    rows={2}
                    value={metadata.notes}
                    onChange={(e) =>
                      setMetadata((prev) => ({ ...prev, notes: e.target.value }))
                    }
                    placeholder="Receiving dock hours, promo display instructions..."
                    className={`w-full p-3 rounded-xl border text-xs resize-none ${inputCls}`}
                  />
                </div>
              </div>
            </section>

            {/* Supplier Auto-Split Tabs & PO Line Items */}
            <section className={`rounded-2xl border p-4 space-y-4 ${cardBg}`}>
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div>
                  <h2 className="text-sm font-bold">
                    Purchase Order Items ({lines.length} SKUs · {supplierGroups.length} Suppliers)
                  </h2>
                  <p className={`text-xs ${mutedText}`}>
                    Automatically grouped into separate supplier POs
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 relative">
                  {supplierGroups.length > 0 && (
                    <>
                      <button
                        type="button"
                        onClick={() => handleDownloadPdf('all')}
                        className="min-h-[40px] px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span>Download PDF</span>
                      </button>

                      <div className="relative">
                        <button
                          type="button"
                          onClick={() => setShowAllShareMenu((v) => !v)}
                          className={`min-h-[40px] px-3.5 py-2 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                            isLight
                              ? 'bg-white border-slate-300 text-slate-800 hover:bg-slate-50'
                              : 'bg-slate-800 border-slate-700 text-slate-100 hover:bg-slate-700'
                          }`}
                        >
                          <Share2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                          <span>Save &amp; Share</span>
                          <ChevronDown className="w-3.5 h-3.5 opacity-70" />
                        </button>

                        {showAllShareMenu && (
                          <div
                            className={`absolute right-0 top-full mt-1.5 w-60 rounded-xl border shadow-xl p-1.5 z-40 space-y-1 ${
                              isLight
                                ? 'bg-white border-slate-200 text-slate-900'
                                : 'bg-slate-950 border-slate-700 text-slate-100'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => handleDownloadPdf('all')}
                              className={`w-full min-h-[38px] px-3 py-1.5 rounded-lg text-left text-xs font-semibold inline-flex items-center gap-2 cursor-pointer ${
                                isLight ? 'hover:bg-slate-100' : 'hover:bg-slate-800'
                              }`}
                            >
                              <FileText className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                              <span>Download PDF (All POs)</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => triggerPrint('all')}
                              className={`w-full min-h-[38px] px-3 py-1.5 rounded-lg text-left text-xs font-semibold inline-flex items-center gap-2 cursor-pointer ${
                                isLight ? 'hover:bg-slate-100' : 'hover:bg-slate-800'
                              }`}
                            >
                              <Printer className="w-3.5 h-3.5 text-slate-600 dark:text-slate-300" />
                              <span>Print / Fax-Ready Sheet</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDownloadExcel('all')}
                              className={`w-full min-h-[38px] px-3 py-1.5 rounded-lg text-left text-xs font-semibold inline-flex items-center gap-2 cursor-pointer ${
                                isLight ? 'hover:bg-slate-100' : 'hover:bg-slate-800'
                              }`}
                            >
                              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                              <span>Download Excel (.xlsx)</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDownloadCsv('all')}
                              className={`w-full min-h-[38px] px-3 py-1.5 rounded-lg text-left text-xs font-semibold inline-flex items-center gap-2 cursor-pointer ${
                                isLight ? 'hover:bg-slate-100' : 'hover:bg-slate-800'
                              }`}
                            >
                              <Download className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                              <span>Download CSV</span>
                            </button>
                            <div className="my-1 border-t border-slate-200 dark:border-slate-800" />
                            <button
                              type="button"
                              onClick={() => handleShareOrCopyPo('all', 'copy')}
                              className={`w-full min-h-[38px] px-3 py-1.5 rounded-lg text-left text-xs font-semibold inline-flex items-center gap-2 cursor-pointer ${
                                isLight ? 'hover:bg-slate-100' : 'hover:bg-slate-800'
                              }`}
                            >
                              <Copy className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                              <span>Copy PO Text Summary</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleShareOrCopyPo('all', 'native')}
                              className={`w-full min-h-[38px] px-3 py-1.5 rounded-lg text-left text-xs font-semibold inline-flex items-center gap-2 cursor-pointer ${
                                isLight ? 'hover:bg-slate-100' : 'hover:bg-slate-800'
                              }`}
                            >
                              <Share2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                              <span>Share Summary...</span>
                            </button>
                            <button
                              type="button"
                              onClick={handleSaveAllToHistory}
                              className={`w-full min-h-[38px] px-3 py-1.5 rounded-lg text-left text-xs font-semibold inline-flex items-center gap-2 cursor-pointer ${
                                isLight ? 'hover:bg-slate-100' : 'hover:bg-slate-800'
                              }`}
                            >
                              <BookmarkCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                              <span>Save Snapshot to History</span>
                            </button>
                          </div>
                        )}
                      </div>
                    </>
                  )}
                  {lines.length > 0 && (
                    <button
                      type="button"
                      onClick={handleClearPo}
                      className={`min-h-[40px] px-3 py-2 rounded-xl border text-xs font-semibold cursor-pointer whitespace-nowrap ${
                        isLight
                          ? 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
                          : 'bg-slate-900 border-slate-700 text-slate-300 hover:bg-slate-800'
                      }`}
                    >
                      Clear Order
                    </button>
                  )}
                </div>
              </div>

              {/* Supplier Filter Tabs */}
              {supplierGroups.length > 0 && (
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
                  <button
                    type="button"
                    onClick={() => setActiveSupplierTab('all')}
                    className={`min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer border transition-colors ${
                      activeSupplierTab === 'all'
                        ? 'bg-blue-600 border-blue-600 text-white'
                        : isLight
                        ? 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                        : 'bg-slate-900 border-slate-800 text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    All Suppliers ({supplierGroups.length})
                  </button>
                  {supplierGroups.map((group) => {
                    const active = activeSupplierTab === group.supplierName;
                    return (
                      <button
                        key={group.supplierName}
                        type="button"
                        onClick={() => setActiveSupplierTab(group.supplierName)}
                        className={`min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer border transition-colors tabular-nums ${
                          active
                            ? 'bg-blue-600 border-blue-600 text-white'
                            : group.isUnassigned
                            ? isLight
                              ? 'bg-amber-50 border-amber-300 text-amber-900 hover:bg-amber-100'
                              : 'bg-amber-950/30 border-amber-700 text-amber-200 hover:bg-amber-900/40'
                            : isLight
                            ? 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                            : 'bg-slate-900 border-slate-800 text-slate-300 hover:bg-slate-800'
                        }`}
                      >
                        {group.supplierName} · ${group.totalIncGst.toFixed(2)}
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Empty State */}
              {lines.length === 0 ? (
                <div
                  className={`rounded-2xl border border-dashed p-8 text-center space-y-3 ${
                    isLight ? 'border-slate-300 bg-slate-50/60' : 'border-slate-800 bg-slate-900/40'
                  }`}
                >
                  <FileCheck2 className="w-9 h-9 text-blue-500 mx-auto" />
                  <div className="space-y-1">
                    <p className="text-sm font-bold">No items scanned onto this PO yet</p>
                    <p className={`text-xs max-w-md mx-auto ${mutedText}`}>
                      Start the rear camera, scan with a Bluetooth barcode reader, search above, or{' '}
                      <strong>re-load a past supplier order</strong> as a quick draft template.
                    </p>
                  </div>
                  <div className="pt-1 flex flex-wrap items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => setIsImporterOpen(true)}
                      className="min-h-[44px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap transition-colors"
                    >
                      <Upload className="w-4 h-4" />
                      <span>Import Catalogue CSV</span>
                    </button>
                    {catalogue.length === 0 && (
                      <button
                        type="button"
                        onClick={handleLoadSampleScanCatalogue}
                        className={`min-h-[44px] px-4 py-2 rounded-xl border text-xs font-bold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap transition-colors ${
                          isLight
                            ? 'bg-amber-50 border-amber-300 text-amber-900 hover:bg-amber-100'
                            : 'bg-amber-950/40 border-amber-700 text-amber-200 hover:bg-amber-900/50'
                        }`}
                      >
                        <Sparkles className="w-4 h-4" />
                        <span>Load Sample Scan SKUs</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => openSupplierHistoryModal(null)}
                      className={`min-h-[44px] px-4 py-2 rounded-xl border text-xs font-bold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap transition-colors ${
                        isLight
                          ? 'bg-white border-slate-300 text-slate-800 hover:bg-slate-100'
                          : 'bg-slate-800 border-slate-700 text-slate-100 hover:bg-slate-700'
                      }`}
                    >
                      <History className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                      <span>View Order History ({orderHistory.length})</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-5">
                  {visibleGroups.map((group) => {
                    const isSupExpanded =
                      Boolean(expandedSupplierDetails[group.supplierName]) || Boolean(group.isUnassigned);
                    const supplierHistoryCount = orderHistory.filter(
                      (h) => h.supplierName.toLowerCase() === group.supplierName.toLowerCase()
                    ).length;
                    const contactSummary = [
                      group.supplierEmail ? `Email: ${group.supplierEmail}` : '',
                      group.supplierFax ? `Fax: ${group.supplierFax}` : '',
                      group.supplierPhone ? `Ph: ${group.supplierPhone}` : '',
                      group.supplierAbn ? `ABN: ${group.supplierAbn}` : '',
                    ]
                      .filter(Boolean)
                      .join(' · ');
                    const groupNameDraft =
                      groupSupplierNameDrafts[group.supplierName] !== undefined
                        ? groupSupplierNameDrafts[group.supplierName]
                        : group.isUnassigned
                        ? ''
                        : group.supplierName;

                    return (
                      <div
                        key={group.supplierName}
                        className={`rounded-2xl border overflow-visible ${
                          group.isUnassigned
                            ? isLight
                              ? 'border-amber-300 bg-amber-50/20'
                              : 'border-amber-800/80 bg-amber-950/10'
                            : isLight
                            ? 'border-slate-200 bg-slate-50/40'
                            : 'border-slate-800 bg-slate-900/30'
                        }`}
                      >
                        {/* Supplier Group Header + Expand Supplier Details + Separate Save/Share Actions */}
                        <div
                          className={`p-3.5 border-b flex flex-col gap-3 rounded-t-2xl ${
                            group.isUnassigned
                              ? isLight
                                ? 'bg-amber-50/80 border-amber-200'
                                : 'bg-amber-950/30 border-amber-800/70'
                              : isLight
                              ? 'bg-slate-100/80 border-slate-200'
                              : 'bg-slate-900 border-slate-800'
                          }`}
                        >
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <h3 className="text-sm font-extrabold truncate">
                                  {group.supplierName}
                                </h3>
                                <span className={`text-xs tabular-nums ${mutedText}`}>
                                  {group.lines.length} lines · {group.totalCartons} ctn ({group.totalUnits}{' '}
                                  units)
                                </span>
                              </div>
                              <p className={`text-[11px] mt-0.5 truncate ${mutedText}`}>
                                {group.isUnassigned
                                  ? 'Assign a supplier below to group these scanned items into a supplier Purchase Order.'
                                  : contactSummary ||
                                    'No supplier email, fax, or ABN saved yet — add details below'}
                              </p>
                            </div>

                            <div className="flex flex-wrap items-center gap-2 relative">
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedSupplierDetails((prev) => ({
                                    ...prev,
                                    [group.supplierName]: !isSupExpanded,
                                  }))
                                }
                                className={`min-h-[40px] px-3 py-1.5 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                                  isSupExpanded
                                    ? 'bg-blue-600 border-blue-600 text-white'
                                    : isLight
                                    ? 'bg-white border-slate-300 text-slate-800 hover:bg-slate-50'
                                    : 'bg-slate-800 border-slate-700 text-slate-100 hover:bg-slate-700'
                                }`}
                              >
                                <Building2 className="w-3.5 h-3.5" />
                                <span>
                                  {group.isUnassigned ? 'Assign Supplier' : 'Supplier Details'}
                                </span>
                              </button>

                              <button
                                type="button"
                                onClick={() => openSupplierHistoryModal(group.supplierName)}
                                className={`min-h-[40px] px-3 py-1.5 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                                  isLight
                                    ? 'bg-white border-slate-300 text-slate-800 hover:bg-slate-50'
                                    : 'bg-slate-800 border-slate-700 text-slate-100 hover:bg-slate-700'
                                }`}
                              >
                                <History className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                                <span>
                                  History{supplierHistoryCount > 0 ? ` (${supplierHistoryCount})` : ''}
                                </span>
                              </button>

                              <div className="relative">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setEmailPopoverSupplier((curr) =>
                                      curr === group.supplierName ? null : group.supplierName
                                    )
                                  }
                                  className={`min-h-[40px] px-3 py-1.5 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                                    isLight
                                      ? 'bg-white border-slate-300 text-slate-800 hover:bg-slate-50'
                                      : 'bg-slate-800 border-slate-700 text-slate-100 hover:bg-slate-700'
                                  }`}
                                >
                                  <Mail className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                                  <span>Email PO</span>
                                </button>

                                {emailPopoverSupplier === group.supplierName && (
                                  <div
                                    className={`absolute right-0 top-full mt-1.5 w-52 rounded-xl border shadow-xl p-1.5 z-40 space-y-1 ${
                                      isLight
                                        ? 'bg-white border-slate-200 text-slate-900'
                                        : 'bg-slate-950 border-slate-700 text-slate-100'
                                    }`}
                                  >
                                    <button
                                      type="button"
                                      onClick={() => handleEmailPo(group, 'supplier')}
                                      className={`w-full min-h-[38px] px-3 py-1.5 rounded-lg text-left text-xs font-semibold cursor-pointer ${
                                        isLight ? 'hover:bg-slate-100' : 'hover:bg-slate-800'
                                      }`}
                                    >
                                      Email Supplier
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleEmailPo(group, 'store')}
                                      className={`w-full min-h-[38px] px-3 py-1.5 rounded-lg text-left text-xs font-semibold cursor-pointer ${
                                        isLight ? 'hover:bg-slate-100' : 'hover:bg-slate-800'
                                      }`}
                                    >
                                      Email Store
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleEmailPo(group, 'both')}
                                      className={`w-full min-h-[38px] px-3 py-1.5 rounded-lg text-left text-xs font-bold cursor-pointer text-blue-600 dark:text-blue-400 ${
                                        isLight ? 'hover:bg-blue-50' : 'hover:bg-blue-950/40'
                                      }`}
                                    >
                                      Email Both
                                    </button>
                                  </div>
                                )}
                              </div>

                              <div className="relative">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setShareMenuTarget((curr) =>
                                      curr === group.supplierName ? null : group.supplierName
                                    )
                                  }
                                  className="min-h-[40px] px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                                >
                                  <Download className="w-3.5 h-3.5" />
                                  <span>Export / Share</span>
                                  <ChevronDown className="w-3.5 h-3.5 opacity-85" />
                                </button>

                                {shareMenuTarget === group.supplierName && (
                                  <div
                                    className={`absolute right-0 top-full mt-1.5 w-56 rounded-xl border shadow-xl p-1.5 z-40 space-y-1 ${
                                      isLight
                                        ? 'bg-white border-slate-200 text-slate-900'
                                        : 'bg-slate-950 border-slate-700 text-slate-100'
                                    }`}
                                  >
                                    <button
                                      type="button"
                                      onClick={() => handleDownloadPdf(group.supplierName)}
                                      className={`w-full min-h-[38px] px-3 py-1.5 rounded-lg text-left text-xs font-semibold inline-flex items-center gap-2 cursor-pointer ${
                                        isLight ? 'hover:bg-slate-100' : 'hover:bg-slate-800'
                                      }`}
                                    >
                                      <FileText className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                                      <span>Download PDF</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => triggerPrint(group.supplierName)}
                                      className={`w-full min-h-[38px] px-3 py-1.5 rounded-lg text-left text-xs font-semibold inline-flex items-center gap-2 cursor-pointer ${
                                        isLight ? 'hover:bg-slate-100' : 'hover:bg-slate-800'
                                      }`}
                                    >
                                      <Printer className="w-3.5 h-3.5 text-slate-600 dark:text-slate-300" />
                                      <span>Print / Fax Sheet</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleDownloadExcel(group.supplierName)}
                                      className={`w-full min-h-[38px] px-3 py-1.5 rounded-lg text-left text-xs font-semibold inline-flex items-center gap-2 cursor-pointer ${
                                        isLight ? 'hover:bg-slate-100' : 'hover:bg-slate-800'
                                      }`}
                                    >
                                      <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                                      <span>Download Excel (.xlsx)</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleDownloadCsv(group.supplierName)}
                                      className={`w-full min-h-[38px] px-3 py-1.5 rounded-lg text-left text-xs font-semibold inline-flex items-center gap-2 cursor-pointer ${
                                        isLight ? 'hover:bg-slate-100' : 'hover:bg-slate-800'
                                      }`}
                                    >
                                      <Download className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                                      <span>Download CSV</span>
                                    </button>
                                    <div className="my-1 border-t border-slate-200 dark:border-slate-800" />
                                    <button
                                      type="button"
                                      onClick={() => handleShareOrCopyPo(group.supplierName, 'copy')}
                                      className={`w-full min-h-[38px] px-3 py-1.5 rounded-lg text-left text-xs font-semibold inline-flex items-center gap-2 cursor-pointer ${
                                        isLight ? 'hover:bg-slate-100' : 'hover:bg-slate-800'
                                      }`}
                                    >
                                      <Copy className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                                      <span>Copy Text Summary</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleShareOrCopyPo(group.supplierName, 'native')}
                                      className={`w-full min-h-[38px] px-3 py-1.5 rounded-lg text-left text-xs font-semibold inline-flex items-center gap-2 cursor-pointer ${
                                        isLight ? 'hover:bg-slate-100' : 'hover:bg-slate-800'
                                      }`}
                                    >
                                      <Share2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                                      <span>Share...</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setOrderHistory((prev) =>
                                          recordSupplierPoSnapshot(prev, metadata, group, 'manual')
                                        );
                                        setShareMenuTarget(null);
                                        showToast(
                                          `Saved ${group.supplierName} (${metadata.poNumber}) to Order History.`,
                                          'success'
                                        );
                                      }}
                                      className={`w-full min-h-[38px] px-3 py-1.5 rounded-lg text-left text-xs font-semibold inline-flex items-center gap-2 cursor-pointer ${
                                        isLight ? 'hover:bg-slate-100' : 'hover:bg-slate-800'
                                      }`}
                                    >
                                      <BookmarkCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                                      <span>Save to History</span>
                                    </button>
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>

                          {/* Expandable Supplier Details Editor (All Optional & Remembered Locally) */}
                          {isSupExpanded && (
                            <div
                              className={`rounded-xl border p-3 grid grid-cols-1 sm:grid-cols-3 gap-2.5 ${
                                isLight
                                  ? 'bg-white border-slate-200'
                                  : 'bg-slate-950/90 border-slate-800'
                              }`}
                            >
                              <div className="sm:col-span-2">
                                <label className="block text-[10px] font-semibold mb-1">
                                  Supplier / Wholesaler Name
                                </label>
                                <div className="flex items-center gap-1.5">
                                  <input
                                    type="text"
                                    list="rangecraft-known-suppliers"
                                    value={groupNameDraft}
                                    onChange={(e) =>
                                      setGroupSupplierNameDrafts((prev) => ({
                                        ...prev,
                                        [group.supplierName]: e.target.value,
                                      }))
                                    }
                                    onBlur={() => {
                                      const val = (groupSupplierNameDrafts[group.supplierName] ?? '').trim();
                                      setGroupSupplierNameDrafts((prev) => {
                                        const next = { ...prev };
                                        delete next[group.supplierName];
                                        return next;
                                      });
                                      if (val && val !== group.supplierName) {
                                        updateSupplierGroupDetails(
                                          group.supplierName,
                                          { supplierName: val },
                                          { commitRename: true }
                                        );
                                      }
                                    }}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') {
                                        (e.currentTarget as HTMLInputElement).blur();
                                      }
                                    }}
                                    placeholder="Enter supplier name (e.g. Metcash, Bidfood, Direct Farm)"
                                    className={`flex-1 min-h-[38px] px-2.5 rounded-lg border text-xs font-semibold ${inputCls}`}
                                  />
                                  {group.isUnassigned && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const val = (groupSupplierNameDrafts[group.supplierName] ?? '').trim();
                                        if (!val) {
                                          showToast('Type a supplier name first.', 'info');
                                          return;
                                        }
                                        updateSupplierGroupDetails(
                                          group.supplierName,
                                          { supplierName: val },
                                          { commitRename: true }
                                        );
                                      }}
                                      className="min-h-[38px] px-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer whitespace-nowrap"
                                    >
                                      Assign
                                    </button>
                                  )}
                                </div>
                              </div>

                              <div>
                                <label className="block text-[10px] font-semibold mb-1">
                                  Supplier ABN
                                </label>
                                <input
                                  type="text"
                                  value={group.supplierAbn || ''}
                                  onChange={(e) =>
                                    updateSupplierGroupDetails(group.supplierName, {
                                      supplierAbn: e.target.value,
                                    })
                                  }
                                  placeholder="e.g. 53 004 085 616"
                                  className={`w-full min-h-[38px] px-2.5 rounded-lg border text-xs font-mono ${inputCls}`}
                                />
                              </div>

                              <div>
                                <label className="block text-[10px] font-semibold mb-1">
                                  Order Email
                                </label>
                                <input
                                  type="email"
                                  value={group.supplierEmail || ''}
                                  onChange={(e) =>
                                    updateSupplierGroupDetails(group.supplierName, {
                                      supplierEmail: e.target.value,
                                    })
                                  }
                                  placeholder="orders@supplier.com.au"
                                  className={`w-full min-h-[38px] px-2.5 rounded-lg border text-xs ${inputCls}`}
                                />
                              </div>

                              <div>
                                <label className="block text-[10px] font-semibold mb-1">
                                  Order Fax
                                </label>
                                <input
                                  type="text"
                                  value={group.supplierFax || ''}
                                  onChange={(e) =>
                                    updateSupplierGroupDetails(group.supplierName, {
                                      supplierFax: e.target.value,
                                    })
                                  }
                                  placeholder="(03) 9000 1234"
                                  className={`w-full min-h-[38px] px-2.5 rounded-lg border text-xs font-mono ${inputCls}`}
                                />
                              </div>

                              <div>
                                <label className="block text-[10px] font-semibold mb-1">
                                  Supplier Phone
                                </label>
                                <input
                                  type="text"
                                  value={group.supplierPhone || ''}
                                  onChange={(e) =>
                                    updateSupplierGroupDetails(group.supplierName, {
                                      supplierPhone: e.target.value,
                                    })
                                  }
                                  placeholder="1300 000 000"
                                  className={`w-full min-h-[38px] px-2.5 rounded-lg border text-xs font-mono ${inputCls}`}
                                />
                              </div>

                              <div>
                                <label className="block text-[10px] font-semibold mb-1">
                                  Rep / Contact Person
                                </label>
                                <input
                                  type="text"
                                  value={group.supplierContact || ''}
                                  onChange={(e) =>
                                    updateSupplierGroupDetails(group.supplierName, {
                                      supplierContact: e.target.value,
                                    })
                                  }
                                  placeholder="Account Manager"
                                  className={`w-full min-h-[38px] px-2.5 rounded-lg border text-xs ${inputCls}`}
                                />
                              </div>

                              <div>
                                <label className="block text-[10px] font-semibold mb-1">
                                  Customer Account #
                                </label>
                                <input
                                  type="text"
                                  value={group.supplierAccountNumber || ''}
                                  onChange={(e) =>
                                    updateSupplierGroupDetails(group.supplierName, {
                                      supplierAccountNumber: e.target.value,
                                    })
                                  }
                                  placeholder="ACC-1042"
                                  className={`w-full min-h-[38px] px-2.5 rounded-lg border text-xs font-mono ${inputCls}`}
                                />
                              </div>

                              <div>
                                <label className="block text-[10px] font-semibold mb-1">
                                  Payment Terms
                                </label>
                                <input
                                  type="text"
                                  value={group.paymentTerms || ''}
                                  onChange={(e) =>
                                    updateSupplierGroupDetails(group.supplierName, {
                                      paymentTerms: e.target.value,
                                    })
                                  }
                                  placeholder={metadata.paymentTerms || 'Net 30 Days'}
                                  className={`w-full min-h-[38px] px-2.5 rounded-lg border text-xs ${inputCls}`}
                                />
                              </div>

                              <div className="sm:col-span-3">
                                <label className="block text-[10px] font-semibold mb-1">
                                  Supplier Business Address
                                </label>
                                <input
                                  type="text"
                                  value={group.supplierAddress || ''}
                                  onChange={(e) =>
                                    updateSupplierGroupDetails(group.supplierName, {
                                      supplierAddress: e.target.value,
                                    })
                                  }
                                  placeholder="Warehouse / head office street address"
                                  className={`w-full min-h-[38px] px-2.5 rounded-lg border text-xs ${inputCls}`}
                                />
                              </div>
                            </div>
                          )}
                        </div>

                        {/* Line Items */}
                        <div className="divide-y divide-slate-200 dark:divide-slate-800">
                          {group.lines.map((line) => {
                            const cartonCostExGst = line.unitCostExGst * Math.max(1, line.packSize);
                            const totalUnits = line.cartonQty * Math.max(1, line.packSize);
                            const lineExGst = totalUnits * line.unitCostExGst;
                            const est = line.estimatedFields;
                            const needsSupplierOrCost =
                              !line.supplierName.trim() ||
                              (line.unitCostExGst === 0 && Boolean(est?.unitCost));
                            const supplierDraftVal =
                              supplierDrafts[line.id] !== undefined
                                ? supplierDrafts[line.id]
                                : line.supplierName;
                            const packDraftVal =
                              packSizeDrafts[line.id] !== undefined
                                ? packSizeDrafts[line.id]
                                : String(line.packSize);
                            const costDraftVal =
                              unitCostDrafts[line.id] !== undefined
                                ? unitCostDrafts[line.id]
                                : line.unitCostExGst === 0 && est?.unitCost
                                ? ''
                                : String(line.unitCostExGst);
                            const blankPromptInputCls = isLight
                              ? 'bg-amber-50/60 border-amber-300 text-slate-900 placeholder:text-amber-700/70 focus:border-amber-500 focus:bg-white'
                              : 'bg-amber-950/20 border-amber-700/80 text-slate-100 placeholder:text-amber-300/60 focus:border-amber-500';

                            return (
                              <div
                                key={line.id}
                                className={`p-3.5 space-y-3 ${
                                  isLight ? 'bg-white' : 'bg-[#111726]'
                                }`}
                              >
                                <div className="flex items-start justify-between gap-3">
                                  <div className="flex items-start gap-3 min-w-0">
                                    {/* Optional Product Thumbnail */}
                                    <div
                                      className={`w-11 h-11 rounded-xl border flex items-center justify-center overflow-hidden shrink-0 ${
                                        isLight
                                          ? 'bg-slate-50 border-slate-200'
                                          : 'bg-slate-900 border-slate-800'
                                      }`}
                                    >
                                      {line.imageUrl ? (
                                        <img
                                          src={line.imageUrl}
                                          alt={line.name}
                                          className="w-full h-full object-contain p-0.5"
                                          onError={(e) => {
                                            (e.currentTarget as HTMLImageElement).style.display = 'none';
                                          }}
                                        />
                                      ) : (
                                        <Package className={`w-4 h-4 ${mutedText}`} />
                                      )}
                                    </div>

                                    <div className="min-w-0 space-y-1">
                                      <p className="text-sm font-bold leading-snug">{line.name}</p>
                                      <div
                                        className={`flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-mono ${mutedText}`}
                                      >
                                        <span>SKU {line.sku}</span>
                                        <span aria-hidden="true">·</span>
                                        <span>EAN {line.barcode}</span>
                                        {line.uomLabel && (
                                          <>
                                            <span aria-hidden="true">·</span>
                                            <span className="font-sans font-semibold">
                                              {line.uomLabel}
                                            </span>
                                          </>
                                        )}
                                        {line.source && line.source !== 'local' && (
                                          <>
                                            <span aria-hidden="true">·</span>
                                            <span className="font-sans font-semibold text-blue-600 dark:text-blue-400">
                                              {formatDiscoverySourceLabel(line.source)}
                                            </span>
                                          </>
                                        )}
                                      </div>
                                      {(line.brand || line.category) && (
                                        <p className={`text-[11px] truncate ${mutedText}`}>
                                          {[line.brand, line.category].filter(Boolean).join(' · ')}
                                        </p>
                                      )}
                                      {needsSupplierOrCost ? (
                                        <p className="text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                                          Enter missing supplier or cost below
                                          {line.aiNotes ? ` · ${line.aiNotes}` : ''}
                                        </p>
                                      ) : line.aiNotes ? (
                                        <p className={`text-[11px] truncate ${mutedText}`}>
                                          {line.aiNotes}
                                        </p>
                                      ) : null}
                                    </div>
                                  </div>

                                  <button
                                    type="button"
                                    onClick={() => deleteLine(line.id)}
                                    className={`min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl cursor-pointer transition-colors shrink-0 ${
                                      isLight
                                        ? 'text-slate-500 hover:bg-rose-50 hover:text-rose-600'
                                        : 'text-slate-400 hover:bg-rose-950/40 hover:text-rose-400'
                                    }`}
                                    aria-label={`Remove ${line.name}`}
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                </div>

                                {/* Inline Commercial Details Editor (Supplier, Pack Size, Unit Cost ex GST) */}
                                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                                  <div className="sm:col-span-6">
                                    <label className="flex items-center justify-between text-[10px] font-semibold mb-1">
                                      <span className={mutedText}>Supplier</span>
                                      {!line.supplierName.trim() && (
                                        <span className="text-amber-700 dark:text-amber-400 font-bold">
                                          Blank
                                        </span>
                                      )}
                                    </label>
                                    <input
                                      type="text"
                                      list="rangecraft-known-suppliers"
                                      value={supplierDraftVal}
                                      placeholder="Enter supplier name..."
                                      onChange={(e) =>
                                        setSupplierDrafts((prev) => ({
                                          ...prev,
                                          [line.id]: e.target.value,
                                        }))
                                      }
                                      onBlur={() => {
                                        const trimmed = (
                                          supplierDrafts[line.id] ?? line.supplierName
                                        ).trim();
                                        setSupplierDrafts((prev) => {
                                          const next = { ...prev };
                                          delete next[line.id];
                                          return next;
                                        });
                                        if (trimmed !== line.supplierName) {
                                          updateLineFields(
                                            line.id,
                                            { supplierName: trimmed },
                                            ['supplier']
                                          );
                                        }
                                      }}
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter') {
                                          (e.currentTarget as HTMLInputElement).blur();
                                        }
                                      }}
                                      className={`w-full min-h-[38px] px-2.5 rounded-lg border text-xs font-medium ${
                                        !line.supplierName.trim() ? blankPromptInputCls : inputCls
                                      }`}
                                    />
                                  </div>

                                  <div className="sm:col-span-3">
                                    <label className="flex items-center justify-between text-[10px] font-semibold mb-1">
                                      <span className={mutedText}>Pack (u/ctn)</span>
                                      {est?.packSize && (
                                        <span className="text-amber-700 dark:text-amber-400 font-bold">
                                          Default
                                        </span>
                                      )}
                                    </label>
                                    <input
                                      type="number"
                                      min={1}
                                      value={packDraftVal}
                                      placeholder="1"
                                      onChange={(e) => {
                                        const val = e.target.value;
                                        setPackSizeDrafts((prev) => ({ ...prev, [line.id]: val }));
                                        const parsed = Number(val);
                                        if (val !== '' && !isNaN(parsed) && parsed >= 1) {
                                          updateLineFields(
                                            line.id,
                                            { packSize: Math.round(parsed) },
                                            ['packSize']
                                          );
                                        }
                                      }}
                                      onBlur={() => {
                                        const raw = packSizeDrafts[line.id];
                                        if (raw !== undefined) {
                                          const parsed = Number(raw);
                                          const finalPack =
                                            !isNaN(parsed) && parsed >= 1 ? Math.round(parsed) : 1;
                                          updateLineFields(
                                            line.id,
                                            { packSize: finalPack },
                                            ['packSize']
                                          );
                                          setPackSizeDrafts((prev) => {
                                            const next = { ...prev };
                                            delete next[line.id];
                                            return next;
                                          });
                                        }
                                      }}
                                      className={`w-full min-h-[38px] px-2.5 rounded-lg border text-xs font-mono tabular-nums ${inputCls}`}
                                    />
                                  </div>

                                  <div className="sm:col-span-3">
                                    <label className="flex items-center justify-between text-[10px] font-semibold mb-1">
                                      <span className={mutedText}>Unit Cost ($)</span>
                                      {line.unitCostExGst === 0 && est?.unitCost && (
                                        <span className="text-amber-700 dark:text-amber-400 font-bold">
                                          Blank
                                        </span>
                                      )}
                                    </label>
                                    <input
                                      type="number"
                                      min={0}
                                      step="0.01"
                                      value={costDraftVal}
                                      placeholder="Enter cost"
                                      onChange={(e) => {
                                        const val = e.target.value;
                                        setUnitCostDrafts((prev) => ({ ...prev, [line.id]: val }));
                                        if (val === '') {
                                          updateLineFields(
                                            line.id,
                                            { unitCostExGst: 0 },
                                            ['unitCost']
                                          );
                                        } else {
                                          const parsed = parseFloat(val);
                                          if (!isNaN(parsed) && parsed >= 0) {
                                            updateLineFields(
                                              line.id,
                                              { unitCostExGst: Number(parsed.toFixed(2)) },
                                              ['unitCost']
                                            );
                                          }
                                        }
                                      }}
                                      onBlur={() => {
                                        setUnitCostDrafts((prev) => {
                                          const next = { ...prev };
                                          delete next[line.id];
                                          return next;
                                        });
                                      }}
                                      className={`w-full min-h-[38px] px-2.5 rounded-lg border text-xs font-mono tabular-nums ${
                                        line.unitCostExGst === 0 && est?.unitCost
                                          ? blankPromptInputCls
                                          : inputCls
                                      }`}
                                    />
                                  </div>
                                </div>

                                {/* Controls Row: Carton Stepper + Carton Cost + GST Toggle + Line Total */}
                                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                                  <div className="flex items-center gap-2">
                                    <button
                                      type="button"
                                      onClick={() => updateLineCartons(line.id, -1)}
                                      className={`min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border cursor-pointer ${
                                        isLight
                                          ? 'bg-slate-50 border-slate-300 text-slate-800 hover:bg-slate-100'
                                          : 'bg-slate-900 border-slate-700 text-slate-100 hover:bg-slate-800'
                                      }`}
                                      aria-label="Decrease carton quantity"
                                    >
                                      <Minus className="w-4 h-4" />
                                    </button>
                                    <div className="min-w-[68px] text-center tabular-nums">
                                      <p className="text-base font-mono font-extrabold leading-none">
                                        {line.cartonQty}
                                      </p>
                                      <p className={`text-[10px] mt-0.5 ${mutedText}`}>
                                        ctn ({totalUnits} u)
                                      </p>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => updateLineCartons(line.id, 1)}
                                      className={`min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border cursor-pointer ${
                                        isLight
                                          ? 'bg-slate-50 border-slate-300 text-slate-800 hover:bg-slate-100'
                                          : 'bg-slate-900 border-slate-700 text-slate-100 hover:bg-slate-800'
                                      }`}
                                      aria-label="Increase carton quantity"
                                    >
                                      <Plus className="w-4 h-4" />
                                    </button>
                                    <span
                                      className={`text-[11px] font-mono tabular-nums hidden sm:inline ${mutedText}`}
                                    >
                                      Ctn ${cartonCostExGst.toFixed(2)} ex GST
                                    </span>
                                  </div>

                                  <div className="flex items-center gap-3">
                                    <button
                                      type="button"
                                      onClick={() => toggleLineGst(line.id)}
                                      title={line.aiNotes || 'Click to toggle AU GST status'}
                                      className={`min-h-[40px] px-3 py-1.5 rounded-xl border text-xs font-bold cursor-pointer whitespace-nowrap transition-colors ${
                                        est?.gst
                                          ? isLight
                                            ? 'bg-amber-50 border-amber-300 text-amber-800'
                                            : 'bg-amber-950/30 border-amber-700 text-amber-300'
                                          : line.gstApplicable
                                          ? isLight
                                            ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                                            : 'bg-emerald-950/40 border-emerald-700 text-emerald-300'
                                          : isLight
                                          ? 'bg-slate-100 border-slate-300 text-slate-700'
                                          : 'bg-slate-800 border-slate-700 text-slate-300'
                                      }`}
                                    >
                                      {line.gstApplicable ? '10% GST' : 'GST-Free'}
                                      {est?.gst ? ' (Est.)' : ''}
                                    </button>

                                    <div className="text-right tabular-nums min-w-[84px]">
                                      <p className="text-sm font-mono font-extrabold">
                                        ${lineExGst.toFixed(2)}
                                      </p>
                                      <p className={`text-[10px] ${mutedText}`}>ex GST</p>
                                    </div>
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>

                        {/* Supplier Subtotal Bar */}
                        <div
                          className={`p-3.5 border-t rounded-b-2xl flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums ${
                            isLight
                              ? 'bg-slate-50 border-slate-200 text-slate-800'
                              : 'bg-slate-900/70 border-slate-800 text-slate-200'
                          }`}
                        >
                          <span>
                            Subtotal ex GST:{' '}
                            <strong className="font-mono">${group.subtotalExGst.toFixed(2)}</strong>
                            <span className="mx-2" aria-hidden="true">
                              ·
                            </span>
                            GST: <strong className="font-mono">${group.gstAmount.toFixed(2)}</strong>
                          </span>
                          <span className="text-sm font-extrabold">
                            {group.supplierName} Total:{' '}
                            <span className="font-mono text-blue-600 dark:text-blue-400">
                              ${group.totalIncGst.toFixed(2)} inc GST
                            </span>
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        </div>
      </div>

      {/* Compact Sticky Bottom Summary Bar (no-print, positioned cleanly above mobile bottom nav) */}
      <div
        className={`no-print fixed bottom-16 md:bottom-0 inset-x-0 z-30 border-t backdrop-blur-md px-3 sm:px-6 py-2.5 transition-colors ${
          isLight
            ? 'bg-white/95 border-slate-200 text-slate-900'
            : 'bg-[#0b0f19]/95 border-slate-800 text-slate-100'
        }`}
      >
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-3 tabular-nums">
          <div className="min-w-0">
            <p className="text-xs sm:text-sm font-extrabold truncate">
              {grandTotals.cartons} Cartons ({grandTotals.units} units) ·{' '}
              <span className="font-mono text-blue-600 dark:text-blue-400">
                ${grandTotals.totalIncGst.toFixed(2)} inc GST
              </span>
            </p>
            <p className={`text-[11px] truncate ${mutedText}`}>
              {supplierGroups.length} supplier PO{supplierGroups.length === 1 ? '' : 's'} · Ex GST $
              {grandTotals.subtotalExGst.toFixed(2)} + GST ${grandTotals.gstAmount.toFixed(2)}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={lines.length === 0}
              onClick={() => handleDownloadExcel(activeSupplierTab)}
              className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-bold hidden sm:inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap ${
                isLight
                  ? 'bg-white border-slate-300 text-slate-800 hover:bg-slate-50'
                  : 'bg-slate-900 border-slate-700 text-slate-100 hover:bg-slate-800'
              }`}
            >
              <FileSpreadsheet className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span>Excel (.xlsx)</span>
            </button>

            <button
              type="button"
              disabled={lines.length === 0}
              onClick={() => triggerPrint(activeSupplierTab)}
              className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-bold hidden md:inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap ${
                isLight
                  ? 'bg-white border-slate-300 text-slate-800 hover:bg-slate-50'
                  : 'bg-slate-900 border-slate-700 text-slate-100 hover:bg-slate-800'
              }`}
            >
              <Printer className="w-4 h-4 text-slate-600 dark:text-slate-300" />
              <span>Print / Fax</span>
            </button>

            <button
              type="button"
              disabled={lines.length === 0}
              onClick={() => handleDownloadPdf(activeSupplierTab)}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <FileText className="w-4 h-4" />
              <span>{activeSupplierTab === 'all' ? 'Download PDF' : 'Supplier PDF'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Catalogue Importer Modal */}
      <ScanCatalogueImportModal
        isOpen={isImporterOpen}
        onClose={() => setIsImporterOpen(false)}
        currentTheme={currentTheme}
        existingCount={catalogue.length}
        onImportComplete={handleImportComplete}
      />

      {/* Supplier Order History & Template Reloader Modal */}
      <ScanSupplierOrderHistoryModal
        isOpen={isHistoryModalOpen}
        onClose={() => setIsHistoryModalOpen(false)}
        currentTheme={currentTheme}
        supplierFilter={historySupplierFilter}
        onChangeSupplierFilter={setHistorySupplierFilter}
        history={orderHistory}
        hasActiveLines={lines.length > 0}
        canSaveActiveSupplier={
          Boolean(historySupplierFilter) &&
          supplierGroups.some(
            (g) => g.supplierName.toLowerCase() === historySupplierFilter?.toLowerCase()
          )
        }
        onSaveCurrentSupplierToHistory={handleSaveCurrentSupplierSnapshot}
        onLoadTemplate={handleLoadHistoryTemplate}
        onDeleteHistoryEntry={handleDeleteHistoryEntry}
      />

      {/* Known Suppliers Autocomplete Datalist */}
      <datalist id="rangecraft-known-suppliers">
        {knownSuppliers.map((supplier) => (
          <option key={supplier} value={supplier} />
        ))}
      </datalist>

      {/* A4 Australian Purchase Order Print Layout */}
      <ScanPoPrintSheet
        metadata={metadata}
        supplierGroups={supplierGroups}
        targetSupplier={printTargetSupplier}
      />
    </>
  );
};
