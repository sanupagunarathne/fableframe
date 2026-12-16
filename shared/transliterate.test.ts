import { describe, expect, it } from 'vitest';
import { looseKey, sinhalaToIso, sinhalaToPlain, sinhalaToPopular } from './transliterate.ts';

describe('Sinhala romanization', () => {
  it('follows ISO 15919', () => {
    expect(sinhalaToIso('මඩොල් දූව')).toBe('maḍol dūva');
    expect(sinhalaToIso('ගම්පෙරළිය')).toBe('gamperaḷiya');
    expect(sinhalaToIso('සංදේශය')).toBe('saṁdēśaya');
    expect(sinhalaToIso('ශ්‍රී ලංකා')).toBe('śrī laṁkā');
  });
  it('gives plain and popular spellings for searching', () => {
    expect(sinhalaToPlain('මඩොල් දූව')).toBe('madol duva');
    expect(sinhalaToPopular('මඩොල් දූව')).toBe('madol doova');
    expect(sinhalaToPlain('ගම්පෙරළිය')).toBe('gamperaliya');
  });
});

describe('looseKey', () => {
  it('matches a title across scripts and spellings', () => {
    const k = looseKey('මඩොල් දූව');
    expect(looseKey('Maḍol Dūva')).toBe(k);
    expect(looseKey('Madol Doova')).toBe(k);
    expect(looseKey('Madol Duwa')).toBe(k);
    expect(looseKey('Gamperaliya')).toBe(looseKey('ගම්පෙරළිය'));
  });
  it('matches author names across scripts', () => {
    expect(looseKey('වික්‍රමසිංහ')).toBe(looseKey('Wickramasinghe'));
    expect(looseKey('සිරිසේන')).toBe(looseKey('Sirisena'));
  });
  it('keeps different titles apart', () => {
    expect(looseKey('Viragaya')).not.toBe(looseKey('Gamperaliya'));
    expect(looseKey('Pride and Prejudice')).not.toBe(looseKey('Sense and Sensibility'));
  });
});
