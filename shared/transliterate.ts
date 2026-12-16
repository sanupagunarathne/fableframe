/**
 * Sinhala ⇄ Latin helpers for search.
 *
 * Library catalogues (Open Library, Google Books, many Internet Archive items)
 * usually list Sinhala books under romanized titles ("Madol Doova",
 * "Gamperaliya"), while Sinhala sources use Sinhala script. These helpers let a
 * search in one script find the other, and let duplicate detection treat
 * "මඩොල් දූව", "Maḍol Dūva" and "Madol Doova" as the same title.
 *
 * Romanization follows ISO 15919 (as used by libraries), with a simpler
 * "popular" spelling (oo/ee, sh, ch) that matches how many books are listed.
 */

const CONSONANTS: Record<string, string> = {
  ක: 'k',
  ඛ: 'kh',
  ග: 'g',
  ඝ: 'gh',
  ඞ: 'ṅ',
  ඟ: 'ṅg',
  ච: 'c',
  ඡ: 'ch',
  ජ: 'j',
  ඣ: 'jh',
  ඤ: 'ñ',
  ඥ: 'gn',
  ඦ: 'ñj',
  ට: 'ṭ',
  ඨ: 'ṭh',
  ඩ: 'ḍ',
  ඪ: 'ḍh',
  ණ: 'ṇ',
  ඬ: 'ṇḍ',
  ත: 't',
  ථ: 'th',
  ද: 'd',
  ධ: 'dh',
  න: 'n',
  ඳ: 'nd',
  ප: 'p',
  ඵ: 'ph',
  බ: 'b',
  භ: 'bh',
  ම: 'm',
  ඹ: 'mb',
  ය: 'y',
  ර: 'r',
  ල: 'l',
  ව: 'v',
  ශ: 'ś',
  ෂ: 'ṣ',
  ස: 's',
  හ: 'h',
  ළ: 'ḷ',
  ෆ: 'f',
};

const VOWELS: Record<string, string> = {
  අ: 'a',
  ආ: 'ā',
  ඇ: 'æ',
  ඈ: 'ǣ',
  ඉ: 'i',
  ඊ: 'ī',
  උ: 'u',
  ඌ: 'ū',
  ඍ: 'ṛ',
  ඎ: 'ṝ',
  ඏ: 'ḷ',
  ඐ: 'ḹ',
  එ: 'e',
  ඒ: 'ē',
  ඓ: 'ai',
  ඔ: 'o',
  ඕ: 'ō',
  ඖ: 'au',
};

const VOWEL_SIGNS: Record<string, string> = {
  'ා': 'ā',
  'ැ': 'æ',
  'ෑ': 'ǣ',
  'ි': 'i',
  'ී': 'ī',
  'ු': 'u',
  'ූ': 'ū',
  'ෘ': 'ṛ',
  'ෲ': 'ṝ',
  'ෟ': 'ḷ',
  'ෳ': 'ḹ',
  'ෙ': 'e',
  'ේ': 'ē',
  'ෛ': 'ai',
  'ො': 'o',
  'ෝ': 'ō',
  'ෞ': 'au',
};

const AL_LAKUNA = '්';
const ANUSVARA = 'ං';
const VISARGA = 'ඃ';

export const hasSinhala = (s: string) => /[඀-෿]/.test(s);

/** Sinhala script → ISO 15919 romanization (with diacritics). Other text is kept. */
export function sinhalaToIso(input: string): string {
  const s = input.normalize('NFC').replace(/[‌‍]/g, '');
  let out = '';
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]!;
    const cons = CONSONANTS[ch];
    if (cons) {
      out += cons;
      const next = s[i + 1];
      if (next === AL_LAKUNA) i++;
      else if (next && VOWEL_SIGNS[next]) {
        out += VOWEL_SIGNS[next];
        i++;
      } else out += 'a'; // inherent vowel
      continue;
    }
    if (VOWELS[ch]) out += VOWELS[ch];
    else if (ch === ANUSVARA) out += 'ṁ';
    else if (ch === VISARGA) out += 'ḥ';
    else if (VOWEL_SIGNS[ch] || ch === AL_LAKUNA)
      continue; // stray sign
    else out += ch;
  }
  return out;
}

/** Plain ASCII romanization: ISO 15919 without diacritics ("maḍol dūva" → "madol duva"). */
export function sinhalaToPlain(input: string): string {
  return stripDiacritics(sinhalaToIso(input));
}

/** Popular spelling used by many catalogues ("මඩොල් දූව" → "madol doova"). */
export function sinhalaToPopular(input: string): string {
  return stripDiacritics(
    sinhalaToIso(input)
      .replace(/ū/g, 'oo')
      .replace(/ī/g, 'ee')
      .replace(/[śṣ]/g, 'sh')
      .replace(/c(?!h)/g, 'ch')
      .replace(/ṁ/g, 'n'),
  );
}

function stripDiacritics(s: string): string {
  return s.replace(/[æǣ]/g, 'ae').replace(/ṁ/g, 'm').normalize('NFD').replace(/\p{M}/gu, '').normalize('NFC');
}

/**
 * A loose "sounds alike" key for comparing titles and names across scripts and
 * spelling variants. Only used for matching, never shown to the user.
 *   "මඩොල් දූව", "Maḍol Dūva", "Madol Doova", "Madol Duwa" → "mdldv"
 */
export function looseKey(input: string): string {
  let s = stripDiacritics(hasSinhala(input) ? sinhalaToIso(input).replace(/ṁ/g, 'n') : input);
  s = s
    .toLowerCase()
    .replace(/[^a-z\s]/g, ' ')
    .replace(/\b(the|a|an)\b/g, ' ');
  return s
    .split(/\s+/)
    .filter(Boolean)
    .map((w) =>
      w
        .replace(/ck/g, 'k')
        .replace(/w/g, 'v')
        .replace(/([kgcjtdpb])h/g, '$1')
        .replace(/sh/g, 's')
        .replace(/ng/g, 'n')
        .replace(/q/g, 'k')
        .replace(/(?!^)h/g, '')
        .replace(/z/g, 's')
        // Vowels vary the most between romanizations (ū/oo/u, ē/e, æ/ae):
        // keep a word's first letter, drop the other vowels.
        .replace(/(?!^)[aeiouy]/g, '')
        .replace(/(.)\1+/g, '$1'),
    )
    .join('');
}
