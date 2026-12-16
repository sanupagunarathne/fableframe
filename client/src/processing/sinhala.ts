/**
 * Sinhala text repair helpers.
 *
 * Many Sinhala PDFs store text in *visual* order: the kombuva (ෙ, ේ, ෛ) that
 * is drawn to the left of a consonant is stored before it, e.g. "ෙක" instead
 * of the correct logical "කෙ". Extracted text then renders wrongly. We detect
 * this and move such vowel signs after their consonant cluster. Nothing else
 * in the author's wording is changed.
 */

const CONSONANT = '[\\u0D9A-\\u0DC6]';
const PRE_SIGNS = '[\\u0DD9\\u0DDA\\u0DDB]'; // ෙ ේ ෛ
// consonant + optional (al-lakuna + ZWJ + consonant) conjuncts / rakaransaya / yansaya
const CLUSTER = `${CONSONANT}(?:\\u0DCA\\u200D?${CONSONANT}|\\u200D?\\u0DCA\\u200D?${CONSONANT})*`;

/** A kombuva NOT preceded by a consonant can only be visual order (unambiguous evidence). */
const unambiguousVisual = new RegExp(`(?<![\\u0D9A-\\u0DC6])${PRE_SIGNS}(?=${CONSONANT})`, 'gu');
const anyPreSign = new RegExp(PRE_SIGNS, 'gu');
const signThenCluster = new RegExp(`(${PRE_SIGNS})(${CLUSTER})`, 'gu');

/** Share of kombuva signs that are unambiguously in visual order. 0..1 */
export function visualOrderRatio(text: string): number {
  const total = text.match(anyPreSign)?.length ?? 0;
  if (total < 5) return 0;
  return (text.match(unambiguousVisual)?.length ?? 0) / total;
}

/**
 * Treats every kombuva as visual order: moves it after the following consonant
 * cluster, then NFC-normalizes (ෙ+ා becomes ො, etc.). Only call this for text
 * that `visualOrderRatio` identified as visual order.
 */
export function fixVisualOrder(text: string): string {
  return text
    .replace(signThenCluster, (_m, sign: string, cluster: string) => cluster + sign)
    .normalize('NFC');
}

/**
 * Tesseract's Sinhala model emits a zero-width non-joiner after a word-final
 * al-lakuna ("පොත්\u200C"). It is invisible but breaks search, so drop it there.
 */
export function stripTrailingZwnj(text: string): string {
  return text.replace(/\u0DCA\u200C(?=[\s.,!?;:)"'”’\]]|$)/g, '\u0DCA');
}

/** Applies the visual-order fix only when the text clearly uses visual order. */
export function repairSinhala(text: string): { text: string; repaired: boolean } {
  const cleaned = stripTrailingZwnj(text);
  if (visualOrderRatio(cleaned) < 0.4) return { text: cleaned.normalize('NFC'), repaired: false };
  return { text: fixVisualOrder(cleaned), repaired: true };
}

/**
 * Legacy (non-Unicode) Sinhala fonts such as FM-Abhaya map Sinhala glyphs to
 * Latin code points. A page we expect to be Sinhala that extracts as mostly
 * Latin letters with many odd symbols is probably such a font.
 */
export function looksLikeLegacySinhalaFont(text: string): boolean {
  const latin = text.match(/[A-Za-z]/g)?.length ?? 0;
  const sinhala = text.match(/[඀-෿]/g)?.length ?? 0;
  if (latin < 40 || sinhala > latin * 0.2) return false;
  // FM fonts use many symbols/odd capitals inside words: "fldf;=jd", "w;s".
  const oddInWord = text.match(/[a-z][;=\][|`~^{}][a-z]/gi)?.length ?? 0;
  const words = text.split(/\s+/).filter(Boolean).length || 1;
  return oddInWord / words > 0.08;
}
