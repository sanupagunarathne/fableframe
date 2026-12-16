import { describe, expect, it } from 'vitest';
import {
  fixVisualOrder,
  stripTrailingZwnj,
  looksLikeLegacySinhalaFont,
  repairSinhala,
  visualOrderRatio,
} from './sinhala.ts';

describe('Sinhala visual-order repair', () => {
  it('moves kombuva after the consonant', () => {
    expect(fixVisualOrder('ෙක')).toBe('කෙ');
    // ෙ + ක + ා  -> කො (NFC composes ෙ+ා into ො)
    expect(fixVisualOrder('ෙකා')).toBe('කො');
    expect(fixVisualOrder('ෙපාත')).toBe('පොත');
  });

  it('keeps conjunct clusters together', () => {
    // visual: ෙ ප ් ‍ ර  -> logical: ප ් ‍ ර ෙ  (ප්‍රෙ)
    expect(fixVisualOrder('ෙප්‍ර')).toBe('ප්‍රෙ');
  });

  it('leaves correct logical text untouched', () => {
    const good = 'පොතක් කියවන්නේ කෙසේද? මෙය සිංහල ලේඛනයකි. ගෙදර යමු.';
    expect(visualOrderRatio(good)).toBe(0);
    expect(repairSinhala(good)).toEqual({ text: good.normalize('NFC'), repaired: false });
  });

  it('repairs text that is mostly visual order', () => {
    // Visual order of "පොතක් කියවන්නේ කෙසේද? මෙය ගෙදර"
    const bad = 'ෙපාතක් කියවන්ේන ෙකේසද? ෙමය ෙගදර';
    const r = repairSinhala(bad);
    expect(r.repaired).toBe(true);
    expect(r.text).toBe('පොතක් කියවන්නේ කෙසේද? මෙය ගෙදර'.normalize('NFC'));
  });
});

describe('stripTrailingZwnj', () => {
  it('removes OCR zero-width non-joiners after word-final al-lakuna only', () => {
    expect(stripTrailingZwnj('පොත්\u200C රාක්ක දැරියක්\u200C.')).toBe('පොත් රාක්ක දැරියක්.');
    expect(stripTrailingZwnj('ක්\u200Cෂ')).toBe('ක්\u200Cෂ');
  });
});

describe('legacy font detection', () => {
  it('flags FM-style Latin-encoded Sinhala', () => {
    const fm =
      'fldf;=jd w;s mqoa.,hd fofkla lshjk w;r fjk;a jpk fldf;=jd w;s mqoa.,hd fofkla lshjk w;r fjk;a jpk fldf;=jd';
    expect(looksLikeLegacySinhalaFont(fm)).toBe(true);
  });
  it('does not flag English prose', () => {
    expect(
      looksLikeLegacySinhalaFont(
        'It is a truth universally acknowledged, that a single man in possession of a good fortune, must be in want of a wife.',
      ),
    ).toBe(false);
  });
});
