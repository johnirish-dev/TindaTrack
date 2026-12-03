/**
 * A 12-digit UPC-A and the same number with a leading 0 (EAN-13) are one
 * barcode. Cameras and external scanners may report either.
 */
export function normalizeBarcode(code: string): string {
  const trimmed = code.trim();
  return /^\d{12}$/.test(trimmed) ? `0${trimmed}` : trimmed;
}
