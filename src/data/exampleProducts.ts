import { Product } from '../types';

/**
 * Disabled mock starter products array — all accounts begin completely blank.
 */
export const EXAMPLE_STARTER_PRODUCTS: Product[] = [];

export function isExamplePortfolio(products: Product[]): boolean {
  if (!products || products.length === 0) return false;
  return products.every(
    (p) => p.sku.startsWith('SKU-EXAMPLE-') || (p.tags || []).includes('Example Data')
  );
}
