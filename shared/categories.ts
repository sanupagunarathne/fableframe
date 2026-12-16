import type { SearchField } from './providers.ts';

/**
 * Library categories. A category is a set of real searches run against the
 * book providers (subject headings used by library catalogues plus Sinhala
 * keywords for Sinhala sources); there is no hand-made or sample book list.
 * Subject names follow Library of Congress headings, which Open Library and
 * many Internet Archive items use ("Sinhalese fiction", "Short stories, Sinhalese").
 */
export interface Category {
  id: string;
  si: string;
  en: string;
  lang: 'si' | 'en';
  queries: { q: string; by: SearchField }[];
}

export const CATEGORIES: Category[] = [
  // Sinhala first.
  {
    id: 'si-novels',
    si: 'සිංහල නවකතා',
    en: 'Sinhala novels',
    lang: 'si',
    queries: [
      { q: 'Sinhalese fiction', by: 'subject' },
      { q: 'නවකතා', by: 'any' },
    ],
  },
  {
    id: 'si-short-stories',
    si: 'කෙටිකතා',
    en: 'Short stories',
    lang: 'si',
    queries: [
      { q: 'Short stories, Sinhalese', by: 'subject' },
      { q: 'කෙටිකතා', by: 'any' },
    ],
  },
  {
    id: 'si-classical',
    si: 'සම්භාව්‍ය සාහිත්‍යය',
    en: 'Classical literature',
    lang: 'si',
    queries: [
      { q: 'Sinhalese literature', by: 'subject' },
      { q: 'සන්දේශ', by: 'any' },
    ],
  },
  {
    id: 'si-poetry',
    si: 'කාව්‍ය',
    en: 'Poetry',
    lang: 'si',
    queries: [
      { q: 'Sinhalese poetry', by: 'subject' },
      { q: 'කවි', by: 'any' },
    ],
  },
  {
    id: 'si-buddhist',
    si: 'බෞද්ධ සාහිත්‍යය',
    en: 'Buddhist literature',
    lang: 'si',
    queries: [
      { q: 'Buddhism', by: 'subject' },
      { q: 'ජාතක', by: 'any' },
    ],
  },
  {
    id: 'si-translated',
    si: 'පරිවර්තන',
    en: 'Translated literature',
    lang: 'si',
    queries: [
      { q: 'Translations into Sinhalese', by: 'subject' },
      { q: 'පරිවර්තන', by: 'any' },
    ],
  },
  {
    id: 'si-history',
    si: 'ඉතිහාසය',
    en: 'History',
    lang: 'si',
    queries: [
      { q: 'Sri Lanka History', by: 'subject' },
      { q: 'ඉතිහාසය', by: 'any' },
    ],
  },
  {
    id: 'si-children',
    si: 'ළමා කතා',
    en: "Children's stories",
    lang: 'si',
    queries: [
      { q: "Children's stories, Sinhalese", by: 'subject' },
      { q: 'ළමා කතා', by: 'any' },
    ],
  },
  // English.
  {
    id: 'en-romance',
    si: 'ප්‍රේම කතා',
    en: 'Romance',
    lang: 'en',
    queries: [{ q: 'love stories', by: 'subject' }],
  },
  {
    id: 'en-mystery',
    si: 'අභිරහස්',
    en: 'Mystery & crime',
    lang: 'en',
    queries: [{ q: 'detective and mystery stories', by: 'subject' }],
  },
  {
    id: 'en-adventure',
    si: 'වික්‍රම කතා',
    en: 'Adventure',
    lang: 'en',
    queries: [{ q: 'adventure stories', by: 'subject' }],
  },
  {
    id: 'en-scifi',
    si: 'විද්‍යා ප්‍රබන්ධ',
    en: 'Science fiction',
    lang: 'en',
    queries: [{ q: 'science fiction', by: 'subject' }],
  },
  {
    id: 'en-fantasy',
    si: 'මනඃකල්පිත',
    en: 'Fantasy',
    lang: 'en',
    queries: [{ q: 'fantasy fiction', by: 'subject' }],
  },
  { id: 'en-horror', si: 'භීෂණ', en: 'Horror', lang: 'en', queries: [{ q: 'horror tales', by: 'subject' }] },
  {
    id: 'en-historical',
    si: 'ඓතිහාසික නවකතා',
    en: 'Historical fiction',
    lang: 'en',
    queries: [{ q: 'historical fiction', by: 'subject' }],
  },
  {
    id: 'en-biography',
    si: 'චරිතාපදාන',
    en: 'Biography & autobiography',
    lang: 'en',
    queries: [
      { q: 'biography', by: 'subject' },
      { q: 'autobiography', by: 'subject' },
    ],
  },
  { id: 'en-poetry', si: 'කාව්‍ය', en: 'Poetry', lang: 'en', queries: [{ q: 'poetry', by: 'subject' }] },
  {
    id: 'en-sri-lanka',
    si: 'ශ්‍රී ලාංකේය',
    en: 'Sri Lankan writing in English',
    lang: 'en',
    queries: [{ q: 'Sri Lanka fiction', by: 'subject' }],
  },
  {
    id: 'en-self-help',
    si: 'පෞද්ගලික සංවර්ධනය',
    en: 'Personal development',
    lang: 'en',
    queries: [{ q: 'self-help', by: 'subject' }],
  },
  {
    id: 'en-business',
    si: 'ව්‍යාපාර හා ආයෝජන',
    en: 'Business & investing',
    lang: 'en',
    queries: [{ q: 'investments', by: 'subject' }],
  },
];

export const categoryById = (id: string) => CATEGORIES.find((c) => c.id === id);

/**
 * Well-known Sinhala authors, used only as author-search shortcuts (the
 * results come from the providers). Catalogues list them by romanized name.
 */
export const SINHALA_AUTHORS: { si: string; en: string }[] = [
  { si: 'මාර්ටින් වික්‍රමසිංහ', en: 'Martin Wickramasinghe' },
  { si: 'කුමාරතුංග මුනිදාස', en: 'Kumaratunga Munidasa' },
  { si: 'පියදාස සිරිසේන', en: 'Piyadasa Sirisena' },
  { si: 'ඩබ්ලිව්. ඒ. සිල්වා', en: 'W. A. Silva' },
  { si: 'එදිරිවීර සරච්චන්ද්‍ර', en: 'Ediriweera Sarachchandra' },
  { si: 'ගුණදාස අමරසේකර', en: 'Gunadasa Amarasekara' },
  { si: 'කේ. ජයතිලක', en: 'K. Jayatilaka' },
  { si: 'සයිමන් නවගත්තේගම', en: 'Simon Navagattegama' },
  { si: 'කරුණාසේන ජයලත්', en: 'Karunasena Jayalath' },
  { si: 'සිබිල් වෙත්තසිංහ', en: 'Sybil Wettasinghe' },
];
