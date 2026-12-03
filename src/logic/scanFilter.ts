/** How many identical camera reads in a row are needed before a code counts. */
export const REQUIRED_READS = 2;
/** Reads further apart than this are not treated as "in a row". */
export const MAX_GAP_MS = 1000;

/**
 * The last digit of an EAN or UPC-A number is calculated from the others.
 * Counting from the right, the other digits are weighted 3, 1, 3, 1...
 */
function hasValidCheckDigit(digits: string): boolean {
  let sum = 0;
  for (let i = digits.length - 2, weight = 3; i >= 0; i--, weight = 4 - weight) {
    sum += Number(digits[i]) * weight;
  }
  return (10 - (sum % 10)) % 10 === Number(digits[digits.length - 1]);
}

/** UPC-E is a shortened UPC-A. Its check digit belongs to the long form. */
function expandUpcE(code: string): string {
  const system = code[0];
  const d = code.slice(1, 7);
  const check = code[7];
  const last = d[5];
  let body: string;
  if (last <= '2') body = d.slice(0, 2) + last + '0000' + d.slice(2, 5);
  else if (last === '3') body = d.slice(0, 3) + '00000' + d.slice(3, 5);
  else if (last === '4') body = d.slice(0, 4) + '00000' + d[4];
  else body = d.slice(0, 5) + '0000' + last;
  return system + body + check;
}

/** False only when the code can be proven wrong. */
export function looksValid(code: string, type: string): boolean {
  switch (type) {
    case 'ean13':
      return /^\d{13}$/.test(code) && hasValidCheckDigit(code);
    case 'ean8':
      return /^\d{8}$/.test(code) && hasValidCheckDigit(code);
    case 'upc_a':
      return /^\d{12}$/.test(code) && hasValidCheckDigit(code);
    case 'upc_e':
      // Without all 8 digits there is nothing to verify against.
      return !/^\d{8}$/.test(code) || hasValidCheckDigit(expandUpcE(code));
    default:
      return code.length > 0;
  }
}

/**
 * Decides which reads become items. Each barcode is added only once; the
 * quantity is then changed on screen. Call reset() when the list is cleared.
 */
export function createScanFilter() {
  const added = new Set<string>();
  let candidate = '';
  let reads = 0;
  let lastReadAt = 0;

  function addOnce(code: string): boolean {
    if (added.has(code)) return false;
    added.add(code);
    return true;
  }

  return {
    /** A read from the camera, which can be wrong in poor light. */
    fromCamera(code: string, type: string, now: number): boolean {
      if (!looksValid(code, type)) {
        reads = 0;
        return false;
      }
      const inARow = code === candidate && reads > 0 && now - lastReadAt <= MAX_GAP_MS;
      reads = inARow ? reads + 1 : 1;
      candidate = code;
      lastReadAt = now;
      return reads >= REQUIRED_READS && addOnce(code);
    },
    /** A code from an external scanner or typed by hand: taken as it is. */
    fromScanner(code: string): boolean {
      return addOnce(code);
    },
    reset(): void {
      added.clear();
      reads = 0;
    },
  };
}
