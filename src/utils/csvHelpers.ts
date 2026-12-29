import { Product, WeekPromotion, PerformanceTier, CaseDealType } from '../types';
import { normalizeOptionalStock } from './inventoryForecast';

export interface RangePortfolioAnalysis {
  totalSkus: number;
  categoriesCount: number;
  overallAvgRrp: number;
  overallAvgCost: number;
  overallAvgMargin: number;
  totalAnnualBaselineUnits: number;
  totalAnnualBaselineRevenueAud: number;
  tierBreakdown: {
    tier1_hero: number;
    tier2_margin: number;
    tier3_niche: number;
    tier4_clearance: number;
  };
  coOpEligibleCount: number;
  coOpEligiblePercent: number;
  categoryStats: Array<{
    category: string;
    skuCount: number;
    avgRrp: number;
    avgCost: number;
    avgMargin: number;
    totalWeeklyUnits: number;
    estAnnualRevenue: number;
  }>;
  validationIssues: string[];
}

export function exportPromotionsToCsv(promotions: WeekPromotion[], products: Product[]): string {
  const getProduct = (sku: string) => products.find(p => p.sku === sku);

  const headers = [
    'Week #',
    'Quarter',
    'Month',
    'Date Range',
    'Australian Retail Event',
    'Campaign Theme',
    'Strategic Objective',
    'Hero SKU',
    'Hero Product Name',
    'Category',
    'Subcategory',
    'Regular RRP (AUD)',
    'Promo RRP (AUD)',
    'Discount Mechanic',
    'Projected Units',
    'Projected Revenue (AUD)',
    'Gross Margin %',
    'Gross Profit (AUD)',
    'Supplier Co-Op Funding (AUD)',
    'Catalogue Placement',
    'Secondary SKUs',
    'Active Channels',
    'Clash Warnings'
  ];

  const rows = promotions.map(p => {
    const hero = getProduct(p.heroSku);
    return [
      p.weekNumber,
      p.quarter,
      p.month,
      `"${p.startDate} - ${p.endDate}"`,
      `"${p.australianEvent || 'Standard Trade'}"`,
      `"${(p.campaignTheme || '').replace(/"/g, '""')}"`,
      p.strategicObjective,
      p.heroSku,
      `"${hero ? hero.name.replace(/"/g, '""') : 'Unknown'}"`,
      `"${hero ? hero.category : ''}"`,
      `"${hero ? hero.subcategory : ''}"`,
      hero ? hero.rrp.toFixed(2) : '0.00',
      p.mechanic.promoRrp.toFixed(2),
      `"${p.mechanic.label}"`,
      p.projectedUnits,
      p.projectedRevenueAud.toFixed(2),
      `${p.projectedMarginPercent}%`,
      p.projectedMarginAud.toFixed(2),
      p.tradeSpendAud.toFixed(2),
      p.cataloguePlacement,
      `"${p.secondarySkus.join(', ')}"`,
      `"${p.activeChannels.join(', ')}"`,
      `"${p.clashWarnings.map(c => c.message).join(' | ').replace(/"/g, '""')}"`
    ];
  });

  return [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
}

export function exportProductsToCsv(products: Product[]): string {
  const headers = [
    'SKU',
    'Product Name',
    'Category',
    'Subcategory',
    'RRP (AUD)',
    'Unit Cost (AUD)',
    'Margin %',
    'Baseline Weekly Units',
    'Performance Tier',
    'Seasonal Peak',
    'Target Weeks',
    'Min Hiatus Weeks',
    'Supplier Co-Op Eligible',
    'Tags',
    'Min Margin %',
    'Max Discount Depth %',
    'Target Volume Lift %',
    'Inventory On Hand (Optional)',
    'Supplier / Brand',
    'Variant Group',
    'Units Per Carton',
    'Case Deal Type',
    'Case Deal Value'
  ];

  const rows = products.map(p => [
    p.sku,
    `"${p.name.replace(/"/g, '""')}"`,
    `"${p.category}"`,
    `"${p.subcategory}"`,
    p.rrp.toFixed(2),
    p.cost.toFixed(2),
    p.marginPercent.toFixed(1),
    p.weeklyUnitsBaseline,
    p.performanceTier,
    `"${p.seasonalPeak}"`,
    `"${p.targetWeeks.join(';')}"`,
    p.minPromoGapWeeks,
    p.supplierCoOpEligible ? 'YES' : 'NO',
    `"${p.tags.join(';')}"`,
    p.minMarginPercent?.toFixed(1) || '',
    p.maxDiscountDepthPercent?.toFixed(1) || '',
    p.targetVolumeLiftPercent?.toFixed(1) || '',
    p.stockLevel !== undefined && p.stockLevel !== null ? String(p.stockLevel) : '',
    `"${(p.supplierBrand || '').replace(/"/g, '""')}"`,
    `"${(p.variantGroup || '').replace(/"/g, '""')}"`,
    p.unitsPerCarton !== undefined ? String(p.unitsPerCarton) : '12',
    p.defaultCaseDealType || 'none',
    p.defaultCaseDealValue !== undefined ? String(p.defaultCaseDealValue) : '0'
  ]);

  return [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
}

/**
 * Generates an official, ready-to-fill CSV template with header definitions and sample Australian retail SKUs
 */
export function generateProductCsvTemplate(): string {
  const headers = [
    'SKU',
    'Product Name',
    'Category',
    'Subcategory',
    'RRP (AUD)',
    'Unit Cost (AUD)',
    'Margin %',
    'Baseline Weekly Units',
    'Performance Tier',
    'Seasonal Peak',
    'Target Weeks',
    'Min Hiatus Weeks',
    'Supplier Co-Op Eligible',
    'Tags',
    'Min Margin %',
    'Max Discount Depth %',
    'Target Volume Lift %',
    'Inventory On Hand (Optional)',
    'Supplier / Brand',
    'Variant Group',
    'Units Per Carton',
    'Case Deal Type',
    'Case Deal Value'
  ];

  const sampleRows = [
    [
      'SKU-OUT-001',
      '"Premium Hardwood BBQ Lump Charcoal 4kg"',
      '"Outdoor & Hardware"',
      '"BBQ & Fireplace"',
      '24.95',
      '11.50',
      '53.9',
      '140',
      'tier1_hero',
      '"Summer / Australia Day"',
      '"4;13;22;37;47"',
      '4',
      'YES',
      '"Australia Day; BBQ; Hero; High Volume"',
      '45.0',
      '25.0',
      '15.0',
      '',
      '"Outback Flame"',
      '"BBQ Fuel"',
      '6',
      'dollar_off_case',
      '6.00'
    ],
    [
      'SKU-HOM-001',
      '"2400W Precision Oil Column Radiant Heater"',
      '"Home & Appliances"',
      '"Heating & Cooling"',
      '229.00',
      '128.00',
      '44.1',
      '65',
      'tier1_hero',
      '"Winter Warmers"',
      '"18;20;24;28"',
      '4',
      'YES',
      '"Winter; Heating; Energy Efficient; High Value"',
      '',
      '',
      '',
      '850',
      '"ThermoHome"',
      '"Oil Heaters"',
      '2',
      'percent_off_cost',
      '8'
    ],
    [
      'SKU-FMC-001',
      '"Artisan Sweet Chilli Kettle Cooked Chips 165g"',
      '"Food & FMCG"',
      '"Snacks & Confectionery"',
      '5.95',
      '2.40',
      '59.7',
      '380',
      'tier2_margin',
      '"Footy Finals / Summer"',
      '"4;13;36;37;49;51"',
      '3',
      'YES',
      '"Multi-Buy; Footy Finals; Impulse; High Margin"',
      '',
      '',
      '',
      '',
      '"Kettle Artisans"',
      '"Kettle Chips 165g"',
      '18',
      'percent_off_cost',
      '10'
    ],
    [
      'SKU-ELE-001',
      '"Heavy-Duty Waterproof Portable Bluetooth Speaker"',
      '"Consumer Tech & Audio"',
      '"Audio & Visual"',
      '199.95',
      '118.00',
      '41.0',
      '85',
      'tier1_hero',
      '"Spring / Black Friday / Xmas"',
      '"13;34;47;48;50"',
      '4',
      'YES',
      '"Black Friday; Gifting; Father\'s Day; Hero"',
      '',
      '',
      '',
      '',
      '"SoundPulse"',
      '"Portable Speakers"',
      '4',
      'dollar_off_unit',
      '8.00'
    ],
    [
      'SKU-APP-001',
      '"Thermal 600-Fill Goose Down Winter Jacket"',
      '"Apparel & Footwear"',
      '"Winter Outerwear"',
      '299.95',
      '115.00',
      '61.7',
      '70',
      'tier2_margin',
      '"Winter Snow & Chill"',
      '"18;20;25;30"',
      '4',
      'NO',
      '"Winter Warmers; Premium Margin; Outerwear"',
      '',
      '',
      '',
      '',
      '"AlpinePeak"',
      '"Down Jackets"',
      '10',
      'none',
      '0'
    ],
    [
      'SKU-CLR-001',
      '"Sunseeker UV50+ Pop-Up Beach Shelter 2m"',
      '"Clearance & Seasonal"',
      '"Beach & Camping"',
      '79.95',
      '32.00',
      '59.9',
      '40',
      'tier4_clearance',
      '"Late Summer Stocktake"',
      '"8;25;26"',
      '4',
      'NO',
      '"Clearance; EOFY; Markdown; Seasonal Exit"',
      '',
      '',
      '',
      '',
      '"Sunseeker"',
      '"Beach Shelters"',
      '6',
      'none',
      '0'
    ]
  ];

  return [headers.join(','), ...sampleRows.map(r => r.join(','))].join('\n');
}

/**
 * Strips HTML tags and unescapes common HTML entities from raw strings
 */
export function stripHtml(str: string | undefined | null): string {
  if (!str) return '';
  return str
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

export type CsvMappedFieldKey =
  | 'sku'
  | 'name'
  | 'category'
  | 'subcategory'
  | 'rrp'
  | 'cost'
  | 'marginPercent'
  | 'weeklyUnitsBaseline'
  | 'stockLevel'
  | 'supplierBrand'
  | 'variantGroup'
  | 'unitsPerCarton'
  | 'performanceTier'
  | 'tags'
  | 'supplierCoOpEligible'
  | 'minPromoGapWeeks'
  | 'targetWeeks'
  | 'defaultCaseDealType'
  | 'defaultCaseDealValue';

export type CsvColumnMapping = Record<CsvMappedFieldKey, number>;

export interface CsvFieldDefinition {
  key: CsvMappedFieldKey;
  label: string;
  group: 'core' | 'commercial';
  requiredHint?: string;
  aliases: string[];
}

export const CSV_FIELD_DEFINITIONS: CsvFieldDefinition[] = [
  {
    key: 'sku',
    label: 'Product Code / SKU',
    group: 'core',
    requiredHint: 'Unique identifier',
    aliases: ['variant sku', 'sku', 'product code', 'item code', 'item number', 'barcode', 'ean', 'gtin', 'handle', 'id'],
  },
  {
    key: 'name',
    label: 'Product Name / Title',
    group: 'core',
    requiredHint: 'Display name',
    aliases: ['product name', 'title', 'item name', 'product title', 'name', 'sku description', 'description'],
  },
  {
    key: 'rrp',
    label: 'Retail RRP (AUD)',
    group: 'core',
    requiredHint: 'Shelf / regular price',
    aliases: ['rrp (aud)', 'variant price', 'regular price', 'retail price', 'rrp', 'selling price', 'unit price', 'price', 'variant compare at price'],
  },
  {
    key: 'cost',
    label: 'Unit Cost / COGS (AUD)',
    group: 'core',
    requiredHint: 'Buy / wholesale cost',
    aliases: ['unit cost (aud)', 'cost per item', 'variant cost', 'unit cost', 'cogs', 'buy price', 'wholesale cost', 'cost', 'wholesale'],
  },
  {
    key: 'weeklyUnitsBaseline',
    label: 'Weekly Units Baseline',
    group: 'core',
    aliases: ['baseline weekly units', 'weekly units', 'units baseline', 'weekly sales', 'weekly run rate', 'units / wk', 'weekly volume', 'baseline', 'qty/wk'],
  },
  {
    key: 'category',
    label: 'Category / Department',
    group: 'core',
    aliases: ['category', 'product category', 'type', 'product type', 'department'],
  },
  {
    key: 'stockLevel',
    label: 'Inventory On Hand (Units)',
    group: 'core',
    aliases: ['inventory on hand (optional)', 'inventory on hand', 'variant inventory qty', 'stock level', 'on hand', 'soh', 'stock', 'inventory qty', 'inventory', 'available'],
  },
  {
    key: 'supplierBrand',
    label: 'Supplier / Brand',
    group: 'commercial',
    aliases: ['supplier / brand', 'vendor', 'brand', 'supplier brand', 'manufacturer', 'supplier'],
  },
  {
    key: 'subcategory',
    label: 'Subcategory',
    group: 'commercial',
    aliases: ['subcategory', 'sub category', 'sub-category', 'collection', 'segment'],
  },
  {
    key: 'marginPercent',
    label: 'Gross Margin %',
    group: 'commercial',
    aliases: ['margin %', 'gross margin %', 'gross margin', 'margin'],
  },
  {
    key: 'unitsPerCarton',
    label: 'Units Per Carton',
    group: 'commercial',
    aliases: ['units per carton', 'carton qty', 'pack size', 'units/case', 'case pack', 'case qty'],
  },
  {
    key: 'variantGroup',
    label: 'Variant Group',
    group: 'commercial',
    aliases: ['variant group', 'option1 value', 'flavour', 'flavor', 'size', 'family', 'variant'],
  },
  {
    key: 'performanceTier',
    label: 'Performance Tier',
    group: 'commercial',
    aliases: ['performance tier', 'tier', 'priority', 'sku role'],
  },
  {
    key: 'tags',
    label: 'Tags / Keywords',
    group: 'commercial',
    aliases: ['tags', 'keywords', 'labels'],
  },
  {
    key: 'targetWeeks',
    label: 'Target Promo Weeks',
    group: 'commercial',
    aliases: ['target weeks', 'promotional weeks', 'promo weeks', 'weeks'],
  },
  {
    key: 'minPromoGapWeeks',
    label: 'Min Hiatus Gap (Weeks)',
    group: 'commercial',
    aliases: ['min hiatus weeks', 'min promo gap', 'hiatus', 'gap weeks'],
  },
  {
    key: 'supplierCoOpEligible',
    label: 'Co-Op Eligible (Yes/No)',
    group: 'commercial',
    aliases: ['supplier co-op eligible', 'co-op', 'coop', 'supplier funding', 'rebate eligible'],
  },
  {
    key: 'defaultCaseDealType',
    label: 'Case Deal Type',
    group: 'commercial',
    aliases: ['case deal type', 'deal type'],
  },
  {
    key: 'defaultCaseDealValue',
    label: 'Case Deal Value',
    group: 'commercial',
    aliases: ['case deal value', 'case deal', 'deal value'],
  },
];

export interface TabularSheetData {
  sheetName: string;
  headers: string[];
  rows: string[][];
}

export interface ParsedImportWorkbook {
  fileName: string;
  sourceFormat: 'csv' | 'tsv' | 'xlsx' | 'xls';
  sheets: TabularSheetData[];
}

/**
 * Strips leading UTF-8 BOM and detects delimiter (comma, semicolon, or tab) outside quotes on the first line.
 */
function detectDelimiter(text: string): ',' | ';' | '\t' {
  const firstBreak = text.search(/\r?\n/);
  const headerSample = firstBreak === -1 ? text : text.slice(0, firstBreak);
  let inQuotes = false;
  let commas = 0;
  let semis = 0;
  let tabs = 0;
  for (let i = 0; i < headerSample.length; i++) {
    const ch = headerSample[i];
    if (ch === '"') inQuotes = !inQuotes;
    else if (!inQuotes) {
      if (ch === ',') commas++;
      else if (ch === ';') semis++;
      else if (ch === '\t') tabs++;
    }
  }
  if (tabs > commas && tabs >= semis) return '\t';
  if (semis > commas && semis > tabs) return ';';
  return ',';
}

/**
 * Robust RFC 4180 compliant delimited text tokenizer supporting comma, semicolon, and tab delimiters.
 */
export function parseCsvRecords(rawInput: string, forcedDelimiter?: ',' | ';' | '\t'): string[][] {
  const csvText = rawInput.replace(/^\uFEFF/, '');
  const delimiter = forcedDelimiter || detectDelimiter(csvText);
  const records: string[][] = [];
  let currentRecord: string[] = [];
  let currentField = '';
  let inQuotes = false;
  let i = 0;
  const len = csvText.length;

  while (i < len) {
    const char = csvText[i];
    const nextChar = i + 1 < len ? csvText[i + 1] : '';

    if (inQuotes) {
      if (char === '"') {
        if (nextChar === '"') {
          currentField += '"';
          i += 2;
          continue;
        } else {
          inQuotes = false;
          i++;
          continue;
        }
      } else {
        currentField += char;
        i++;
        continue;
      }
    } else {
      if (char === '"') {
        inQuotes = true;
        i++;
        continue;
      } else if (char === delimiter) {
        currentRecord.push(currentField.trim());
        currentField = '';
        i++;
        continue;
      } else if (char === '\r') {
        if (nextChar === '\n') {
          i++;
        }
        currentRecord.push(currentField.trim());
        currentField = '';
        if (currentRecord.some(f => f.length > 0)) {
          records.push(currentRecord);
        }
        currentRecord = [];
        i++;
        continue;
      } else if (char === '\n') {
        currentRecord.push(currentField.trim());
        currentField = '';
        if (currentRecord.some(f => f.length > 0)) {
          records.push(currentRecord);
        }
        currentRecord = [];
        i++;
        continue;
      } else {
        currentField += char;
        i++;
        continue;
      }
    }
  }

  if (currentField.length > 0 || currentRecord.length > 0) {
    currentRecord.push(currentField.trim());
    if (currentRecord.some(f => f.length > 0)) {
      records.push(currentRecord);
    }
  }

  return records;
}

function normalizeTabularRows(rawMatrix: string[][]): { headers: string[]; rows: string[][] } {
  if (!rawMatrix || rawMatrix.length === 0) return { headers: [], rows: [] };
  // Skip leading title/banner rows (fewer than 2 populated cells) if a richer header row follows within 5 rows
  let headerIdx = 0;
  for (let r = 0; r < Math.min(rawMatrix.length - 1, 5); r++) {
    const nonEmptyCount = rawMatrix[r].filter(cell => String(cell ?? '').trim().length > 0).length;
    if (nonEmptyCount >= 2) {
      headerIdx = r;
      break;
    }
  }

  const rawHeaderRow = rawMatrix[headerIdx] || [];
  const maxCols = Math.max(
    rawHeaderRow.length,
    ...rawMatrix.slice(headerIdx + 1, headerIdx + 25).map(r => r.length)
  );
  const headers: string[] = [];
  for (let c = 0; c < maxCols; c++) {
    const cleaned = stripHtml(String(rawHeaderRow[c] ?? '')).trim();
    headers.push(cleaned || `Column ${c + 1}`);
  }

  const rows = rawMatrix
    .slice(headerIdx + 1)
    .map(r => headers.map((_, c) => String(r[c] ?? '').trim()))
    .filter(r => r.some(cell => cell.length > 0));

  return { headers, rows };
}

/**
 * Parses a .csv, .tsv, .xlsx, or .xls file into normalised tabular sheet structures
 * ready for interactive column auto-mapping.
 */
export async function parseSpreadsheetFile(file: File): Promise<ParsedImportWorkbook> {
  const lowerName = file.name.toLowerCase();
  const isExcel = lowerName.endsWith('.xlsx') || lowerName.endsWith('.xls');

  if (isExcel) {
    const buffer = await file.arrayBuffer();
    const XLSX = await import('xlsx');
    const workbook = XLSX.read(buffer, { type: 'array' });
    const sheets: TabularSheetData[] = workbook.SheetNames.map((sheetName) => {
      const sheet = workbook.Sheets[sheetName];
      const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
        header: 1,
        raw: false,
        defval: '',
      });
      const stringMatrix = matrix.map((row) =>
        Array.isArray(row) ? row.map((cell) => String(cell ?? '').trim()) : []
      );
      const { headers, rows } = normalizeTabularRows(stringMatrix);
      return { sheetName, headers, rows };
    }).filter((s) => s.headers.length > 0 && s.rows.length > 0);

    return {
      fileName: file.name,
      sourceFormat: lowerName.endsWith('.xls') && !lowerName.endsWith('.xlsx') ? 'xls' : 'xlsx',
      sheets,
    };
  }

  const text = await file.text();
  const records = parseCsvRecords(text);
  const { headers, rows } = normalizeTabularRows(records);
  return {
    fileName: file.name,
    sourceFormat: lowerName.endsWith('.tsv') ? 'tsv' : 'csv',
    sheets: headers.length > 0 && rows.length > 0 ? [{ sheetName: 'Sheet1', headers, rows }] : [],
  };
}

export function detectSourcePreset(headers: string[]): string {
  const lower = headers.map((h) => h.toLowerCase().trim());
  if (lower.includes('variant sku') || (lower.includes('handle') && lower.includes('variant price'))) {
    return 'Shopify Product Export';
  }
  if (lower.includes('sku') && lower.includes('rrp (aud)') && lower.includes('unit cost (aud)')) {
    return 'RangeCraft Template';
  }
  if (lower.includes('regular price') && (lower.includes('post_title') || lower.includes('categories') || lower.includes('stock'))) {
    return 'WooCommerce Export';
  }
  return 'Custom Spreadsheet';
}

export function autoDetectCsvColumnMapping(headers: string[]): CsvColumnMapping {
  const normalizedHeaders = headers.map((h) => stripHtml(h).toLowerCase().replace(/\s+/g, ' ').trim());
  const usedCols = new Set<number>();

  const mapping = {} as CsvColumnMapping;
  for (const def of CSV_FIELD_DEFINITIONS) {
    mapping[def.key] = -1;
  }

  // Pass 1: exact alias equality match
  for (const def of CSV_FIELD_DEFINITIONS) {
    for (const alias of def.aliases) {
      const idx = normalizedHeaders.findIndex((h, cIdx) => !usedCols.has(cIdx) && h === alias);
      if (idx !== -1) {
        mapping[def.key] = idx;
        usedCols.add(idx);
        break;
      }
    }
  }

  // Pass 2: fuzzy substring match for remaining unmapped fields
  for (const def of CSV_FIELD_DEFINITIONS) {
    if (mapping[def.key] !== -1) continue;
    for (const alias of def.aliases) {
      const idx = normalizedHeaders.findIndex((h, cIdx) => !usedCols.has(cIdx) && h.includes(alias));
      if (idx !== -1) {
        mapping[def.key] = idx;
        usedCols.add(idx);
        break;
      }
    }
  }

  return mapping;
}

/**
 * Builds sanitized Product[] from mapped tabular rows, including Shopify multi-variant
 * Handle carry-forward and filtering out image-only rows.
 */
export function buildProductsFromMappedRows(
  headers: string[],
  rows: string[][],
  mapping: CsvColumnMapping
): Product[] {
  if (!rows || rows.length === 0) return [];

  const lowerHeaders = headers.map((h) => stripHtml(h).toLowerCase().trim());
  const handleColIdx = lowerHeaders.findIndex((h) => h === 'handle');
  const handleMetaCache = new Map<string, { title?: string; category?: string; vendor?: string; tags?: string }>();

  const cleanNum = (val: string | undefined, defaultVal: number): number => {
    if (!val) return defaultVal;
    const cleaned = val.replace(/[\$,%\s]/g, '').replace(/aud/gi, '').trim();
    const num = parseFloat(cleaned);
    return isNaN(num) ? defaultVal : num;
  };

  const getCell = (tokens: string[], key: CsvMappedFieldKey): string => {
    const idx = mapping[key];
    return idx >= 0 && idx < tokens.length ? (tokens[idx] ?? '').trim() : '';
  };

  const rawProducts: Product[] = [];

  for (let i = 0; i < rows.length; i++) {
    const tokens = rows[i];
    if (!tokens || tokens.every((t) => !t || t.trim().length === 0)) continue;

    const rowHandle = handleColIdx >= 0 ? (tokens[handleColIdx] ?? '').trim() : '';
    let rawSku = getCell(tokens, 'sku');
    let rawName = getCell(tokens, 'name');
    let rawCategory = getCell(tokens, 'category');
    let rawBrand = stripHtml(getCell(tokens, 'supplierBrand'));
    let rawTags = getCell(tokens, 'tags');
    const rawRrpStr = getCell(tokens, 'rrp');
    const rawCostStr = getCell(tokens, 'cost');

    // Shopify exports include secondary image-only rows with Handle + Image Src and empty SKU/Title/Price
    if (rowHandle && !rawSku && !rawName && !rawRrpStr && !rawCostStr) {
      continue;
    }

    if (rowHandle) {
      const cached = handleMetaCache.get(rowHandle) || {};
      if (rawName && !cached.title) cached.title = rawName;
      if (rawCategory && !cached.category) cached.category = rawCategory;
      if (rawBrand && !cached.vendor) cached.vendor = rawBrand;
      if (rawTags && !cached.tags) cached.tags = rawTags;
      handleMetaCache.set(rowHandle, cached);

      if (!rawName && cached.title) rawName = cached.title;
      if (!rawCategory && cached.category) rawCategory = cached.category;
      if (!rawBrand && cached.vendor) rawBrand = cached.vendor;
      if (!rawTags && cached.tags) rawTags = cached.tags;
    }

    if (rawSku.includes('<') || rawSku.includes('>') || rawSku.length > 50) {
      rawSku = `SKU-IMP-${i + 1}`;
    }

    let cleanSku = stripHtml(rawSku).replace(/[^\w\d\-_.]+/g, '-').replace(/^-+|-+$/g, '').toUpperCase();
    if (!cleanSku || cleanSku.length < 2) {
      cleanSku = `SKU-IMP-${i + 1}`;
    }

    let cleanName = stripHtml(rawName);
    if (cleanName.length > 120) {
      cleanName = cleanName.slice(0, 120);
    }
    if (!cleanName) {
      cleanName = `Range Product ${i + 1}`;
    }

    let cleanCategory = stripHtml(rawCategory || 'General Merchandise');
    if (!cleanCategory || cleanCategory.length > 50 || cleanCategory.includes('http')) {
      cleanCategory = 'General Merchandise';
    }

    let cleanSubcategory = stripHtml(getCell(tokens, 'subcategory') || 'General Range');
    if (!cleanSubcategory || cleanSubcategory.length > 50) {
      cleanSubcategory = 'General Range';
    }

    const rrp = Math.max(0, cleanNum(rawRrpStr, 0));
    const cost = Math.max(0, cleanNum(rawCostStr, 0));

    let marginPercent = cleanNum(getCell(tokens, 'marginPercent'), 0);
    if (marginPercent <= 0 && rrp > 0) {
      marginPercent = Number((((rrp - cost) / rrp) * 100).toFixed(1));
    }

    const weeklyUnitsBaseline = Math.max(0, Math.round(cleanNum(getCell(tokens, 'weeklyUnitsBaseline'), 0)));

    const rawTier = getCell(tokens, 'performanceTier').toLowerCase().replace(/[^a-z0-9_]/g, '');
    let performanceTier: PerformanceTier = 'tier2_margin';
    if (rawTier.includes('hero') || rawTier.includes('tier1') || rawTier.includes('1')) {
      performanceTier = 'tier1_hero';
    } else if (rawTier.includes('clearance') || rawTier.includes('tier4') || rawTier.includes('4')) {
      performanceTier = 'tier4_clearance';
    } else if (rawTier.includes('niche') || rawTier.includes('tier3') || rawTier.includes('3') || rawTier.includes('premium')) {
      performanceTier = 'tier3_niche';
    }

    let targetWeeks: number[] = [];
    const rawWeeks = getCell(tokens, 'targetWeeks');
    if (rawWeeks) {
      const parsedWeeks = rawWeeks
        .replace(/^"|"$/g, '')
        .split(/[;,-]/)
        .map((w) => parseInt(w.trim(), 10))
        .filter((w) => !isNaN(w) && w >= 1 && w <= 52);
      if (parsedWeeks.length > 0) {
        targetWeeks = parsedWeeks;
      }
    }

    const minPromoGapWeeks = Math.max(2, Math.min(12, Math.round(cleanNum(getCell(tokens, 'minPromoGapWeeks'), 4))));

    const rawCoop = getCell(tokens, 'supplierCoOpEligible').toUpperCase();
    const supplierCoOpEligible = rawCoop.includes('Y') || rawCoop.includes('TRUE') || rawCoop.includes('1');

    const tags = rawTags
      ? rawTags.split(/[;,]/).map((t) => stripHtml(t)).filter((t) => t.length > 0 && t.length < 40).slice(0, 6)
      : [cleanCategory, 'Imported'];

    const stockStr = getCell(tokens, 'stockLevel');
    const parsedStock = mapping.stockLevel >= 0 && stockStr ? normalizeOptionalStock(stockStr) : undefined;
    const rawVariant = stripHtml(getCell(tokens, 'variantGroup'));
    const unitsPerCarton = mapping.unitsPerCarton >= 0 ? Math.max(0, Math.round(cleanNum(getCell(tokens, 'unitsPerCarton'), 0))) : 0;

    const rawDealType = getCell(tokens, 'defaultCaseDealType').toLowerCase().trim();
    let defaultCaseDealType: CaseDealType = 'none';
    if (rawDealType.includes('percent') || rawDealType.includes('%')) defaultCaseDealType = 'percent_off_cost';
    else if (rawDealType.includes('case') || rawDealType.includes('carton')) defaultCaseDealType = 'dollar_off_case';
    else if (rawDealType.includes('unit') || rawDealType.includes('$')) defaultCaseDealType = 'dollar_off_unit';

    const defaultCaseDealValue = mapping.defaultCaseDealValue >= 0
      ? Math.max(0, cleanNum(getCell(tokens, 'defaultCaseDealValue'), 0))
      : 0;

    const productItem: Product = {
      sku: cleanSku,
      name: cleanName,
      category: cleanCategory,
      subcategory: cleanSubcategory,
      ...(rawBrand ? { supplierBrand: rawBrand } : {}),
      ...(rawVariant ? { variantGroup: rawVariant } : {}),
      unitsPerCarton,
      defaultCaseDealType,
      defaultCaseDealValue,
      rrp: Math.max(0, rrp),
      cost: Math.max(0, cost),
      marginPercent,
      weeklyUnitsBaseline,
      performanceTier,
      seasonalPeak: 'All Year Trade',
      targetWeeks,
      minPromoGapWeeks,
      supplierCoOpEligible,
      tags: tags.length > 0 ? tags : [cleanCategory],
    };

    if (parsedStock !== undefined) {
      productItem.stockLevel = parsedStock;
    }

    rawProducts.push(productItem);
  }

  return sanitizeProducts(rawProducts);
}

/**
 * Sanitizes any list of products to guarantee:
 * 1. 100% unique, non-empty, non-HTML SKUs
 * 2. Cleaned display names with stripped HTML
 * 3. Valid non-negative numbers for pricing, margins, baseline units
 * 4. Safe tags array
 */
export function sanitizeProducts(products: Product[]): Product[] {
  if (!Array.isArray(products)) return [];
  const seenSkus = new Set<string>();

  return products.map((p, index) => {
    let cleanSku = stripHtml(p.sku || '')
      .replace(/[\r\n\t]+/g, ' ')
      .replace(/[^\w\d\-_.]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .toUpperCase();

    if (!cleanSku || cleanSku.length < 2) {
      cleanSku = `SKU-PROD-${index + 1}`;
    }

    // Ensure uniqueness
    let finalSku = cleanSku;
    let counter = 1;
    while (seenSkus.has(finalSku)) {
      counter++;
      finalSku = `${cleanSku}-${counter}`;
    }
    seenSkus.add(finalSku);

    let cleanName = stripHtml(p.name || '').slice(0, 140);
    if (!cleanName) {
      cleanName = `Range Product ${index + 1}`;
    }

    let cleanCategory = stripHtml(p.category || '').slice(0, 60);
    if (!cleanCategory || cleanCategory.toLowerCase().includes('http') || cleanCategory.startsWith('<')) {
      cleanCategory = 'General Merchandise';
    }

    let cleanSubcategory = stripHtml(p.subcategory || '').slice(0, 60);
    if (!cleanSubcategory || cleanSubcategory.startsWith('<')) {
      cleanSubcategory = 'General Range';
    }

    const rrp = Math.max(0, typeof p.rrp === 'number' && Number.isFinite(p.rrp) ? p.rrp : 0);
    const cost = Math.max(0, typeof p.cost === 'number' && Number.isFinite(p.cost) ? p.cost : 0);
    
    const marginPercent = rrp > 0
      ? Number((((rrp - cost) / rrp) * 100).toFixed(1))
      : 0;

    const weeklyUnitsBaseline = Math.max(0, typeof p.weeklyUnitsBaseline === 'number' && Number.isFinite(p.weeklyUnitsBaseline) ? Math.round(p.weeklyUnitsBaseline) : 0);

    const tags = Array.isArray(p.tags) 
      ? p.tags.map(t => stripHtml(t)).filter(t => t.length > 0 && t.length < 40).slice(0, 8)
      : [cleanCategory, 'Active Trade'];

    const normalizedStock = normalizeOptionalStock(p.stockLevel);
    const validDealTypes: CaseDealType[] = ['none', 'dollar_off_unit', 'dollar_off_case', 'percent_off_cost'];
    const dealType = p.defaultCaseDealType && validDealTypes.includes(p.defaultCaseDealType) ? p.defaultCaseDealType : 'none';
    const dealValue = typeof p.defaultCaseDealValue === 'number' && Number.isFinite(p.defaultCaseDealValue) ? Math.max(0, p.defaultCaseDealValue) : 0;
    const unitsPerCarton = typeof p.unitsPerCarton === 'number' && Number.isFinite(p.unitsPerCarton) && p.unitsPerCarton >= 1 ? Math.round(p.unitsPerCarton) : 0;

    const cleaned: Product = {
      ...p,
      sku: finalSku,
      name: cleanName,
      category: cleanCategory,
      subcategory: cleanSubcategory,
      supplierBrand: p.supplierBrand ? stripHtml(p.supplierBrand).slice(0, 60) : undefined,
      variantGroup: p.variantGroup ? stripHtml(p.variantGroup).slice(0, 60) : undefined,
      unitsPerCarton,
      defaultCaseDealType: dealType,
      defaultCaseDealValue: dealValue,
      rrp,
      cost,
      marginPercent,
      weeklyUnitsBaseline,
      tags: tags.length > 0 ? tags : [cleanCategory],
      minPromoGapWeeks: typeof p.minPromoGapWeeks === 'number' && Number.isFinite(p.minPromoGapWeeks) ? Math.max(0, Math.min(12, p.minPromoGapWeeks)) : 4,
      seasonalPeak: p.seasonalPeak ? stripHtml(p.seasonalPeak).slice(0, 50) : 'All Year Trade',
      targetWeeks: Array.isArray(p.targetWeeks) && p.targetWeeks.length > 0 ? p.targetWeeks.filter(w => typeof w === 'number' && w >= 1 && w <= 52) : [],
    };

    if (!cleaned.supplierBrand) delete cleaned.supplierBrand;
    if (!cleaned.variantGroup) delete cleaned.variantGroup;

    if (normalizedStock !== undefined) {
      cleaned.stockLevel = normalizedStock;
    } else {
      delete cleaned.stockLevel;
    }

    return cleaned;
  });
}

/**
 * Robust parser that cleans dollar signs, percentages, quotes, and empty fields
 * with intelligent column mapping for standard, Shopify, WooCommerce and generic CSV formats.
 */
export function parseProductsCsv(csvText: string): Product[] {
  const records = parseCsvRecords(csvText);
  const { headers, rows } = normalizeTabularRows(records);
  if (headers.length === 0 || rows.length === 0) return [];
  const mapping = autoDetectCsvColumnMapping(headers);
  return buildProductsFromMappedRows(headers, rows, mapping);
}

/**
 * Analyzes an imported or existing product range and calculates portfolio diagnostics
 */
export function analyzeProductRangePortfolio(products: Product[]): RangePortfolioAnalysis {
  const totalSkus = products.length;
  if (totalSkus === 0) {
    return {
      totalSkus: 0,
      categoriesCount: 0,
      overallAvgRrp: 0,
      overallAvgCost: 0,
      overallAvgMargin: 0,
      totalAnnualBaselineUnits: 0,
      totalAnnualBaselineRevenueAud: 0,
      tierBreakdown: { tier1_hero: 0, tier2_margin: 0, tier3_niche: 0, tier4_clearance: 0 },
      coOpEligibleCount: 0,
      coOpEligiblePercent: 0,
      categoryStats: [],
      validationIssues: ['No products in range.']
    };
  }

  const validationIssues: string[] = [];
  const tierBreakdown = { tier1_hero: 0, tier2_margin: 0, tier3_niche: 0, tier4_clearance: 0 };
  let totalRrp = 0;
  let totalCost = 0;
  let totalMargin = 0;
  let totalWeeklyUnits = 0;
  let totalAnnualBaselineRevenueAud = 0;
  let coOpEligibleCount = 0;

  const categoryMap: { [cat: string]: Product[] } = {};

  products.forEach(p => {
    totalRrp += p.rrp;
    totalCost += p.cost;
    totalMargin += p.marginPercent;
    totalWeeklyUnits += p.weeklyUnitsBaseline;
    totalAnnualBaselineRevenueAud += (p.weeklyUnitsBaseline * 52 * p.rrp);

    if (p.performanceTier in tierBreakdown) {
      tierBreakdown[p.performanceTier]++;
    }

    if (p.supplierCoOpEligible) {
      coOpEligibleCount++;
    }

    if (p.cost >= p.rrp) {
      validationIssues.push(`SKU ${p.sku} (${p.name}): Cost ($${p.cost}) is equal to or higher than RRP ($${p.rrp}), resulting in negative or 0% gross margin.`);
    }

    if (p.rrp <= 0) {
      validationIssues.push(`SKU ${p.sku} (${p.name}): Has $0.00 RRP.`);
    }

    const cat = p.category || 'Uncategorized';
    if (!categoryMap[cat]) categoryMap[cat] = [];
    categoryMap[cat].push(p);
  });

  const categoryStats = Object.keys(categoryMap).map(category => {
    const items = categoryMap[category];
    const skuCount = items.length;
    const catAvgRrp = items.reduce((acc, i) => acc + i.rrp, 0) / skuCount;
    const catAvgCost = items.reduce((acc, i) => acc + i.cost, 0) / skuCount;
    const catAvgMargin = items.reduce((acc, i) => acc + i.marginPercent, 0) / skuCount;
    const catTotalWeeklyUnits = items.reduce((acc, i) => acc + i.weeklyUnitsBaseline, 0);
    const estAnnualRevenue = items.reduce(
      (acc, i) => acc + Math.max(0, i.weeklyUnitsBaseline) * 52 * Math.max(0, i.rrp),
      0
    );

    return {
      category,
      skuCount,
      avgRrp: Number(catAvgRrp.toFixed(2)),
      avgCost: Number(catAvgCost.toFixed(2)),
      avgMargin: Number(catAvgMargin.toFixed(1)),
      totalWeeklyUnits: catTotalWeeklyUnits,
      estAnnualRevenue: Number(estAnnualRevenue.toFixed(2))
    };
  }).sort((a, b) => b.estAnnualRevenue - a.estAnnualRevenue);

  return {
    totalSkus,
    categoriesCount: Object.keys(categoryMap).length,
    overallAvgRrp: totalSkus > 0 ? Number((totalRrp / totalSkus).toFixed(2)) : 0,
    overallAvgCost: totalSkus > 0 ? Number((totalCost / totalSkus).toFixed(2)) : 0,
    overallAvgMargin: totalSkus > 0 ? Number((totalMargin / totalSkus).toFixed(1)) : 0,
    totalAnnualBaselineUnits: totalWeeklyUnits * 52,
    totalAnnualBaselineRevenueAud: totalSkus > 0 ? Number(totalAnnualBaselineRevenueAud.toFixed(2)) : 0,
    tierBreakdown,
    coOpEligibleCount,
    coOpEligiblePercent: totalSkus > 0 ? Number(((coOpEligibleCount / totalSkus) * 100).toFixed(1)) : 0,
    categoryStats,
    validationIssues
  };
}
