/**
 * Other words readers use for the apps, currencies and regions on this site.
 * Only for finding things in the search boxes; pages keep the registered names.
 */
export const APP_ALIASES: Record<string, string[]> = {
  chatgpt: ["open ai", "codex"],
  claude: ["克劳德", "claude code"],
  gemini: ["谷歌", "google one", "bard", "双子座"],
  grok: ["马斯克", "x.ai", "twitter", "推特"],
  perplexity: ["pplx"],
  copilot: ["微软", "microsoft 365", "m365", "office", "word", "excel"],
  poe: ["quora"],
  mistral: ["le chat", "lechat"],
  characterai: ["c.ai", "cai", "character ai"],
};

const CURRENCY_ALIASES: Record<string, string[]> = {
  AED: ["迪拉姆"],
  AUD: ["澳元", "澳币"],
  BRL: ["雷亚尔"],
  CAD: ["加元", "加币"],
  CHF: ["法郎", "瑞郎"],
  CLP: ["比索"],
  CNY: ["人民币", "rmb"],
  COP: ["比索"],
  EGP: ["埃及镑", "埃镑"],
  EUR: ["欧元"],
  GBP: ["英镑"],
  HKD: ["港币", "港元"],
  IDR: ["印尼盾", "卢比"],
  ILS: ["谢克尔"],
  INR: ["卢比"],
  JPY: ["日元", "日币", "円"],
  KRW: ["韩元", "韩币"],
  KZT: ["坚戈"],
  MXN: ["比索"],
  MYR: ["林吉特", "马币"],
  NGN: ["奈拉"],
  NZD: ["纽元", "纽币"],
  PEN: ["索尔"],
  PHP: ["比索"],
  PKR: ["卢比"],
  PLN: ["兹罗提"],
  SAR: ["里亚尔"],
  SEK: ["克朗"],
  SGD: ["新币", "新加坡元"],
  THB: ["泰铢"],
  TRY: ["里拉"],
  TWD: ["台币"],
  USD: ["美元", "美金"],
  VND: ["越南盾"],
  ZAR: ["兰特"],
};

const REGION_ALIASES: Record<string, string[]> = {
  us: ["美区", "usa", "america"],
  jp: ["日区"],
  hk: ["港区"],
  tw: ["台区"],
  cn: ["国区", "中区", "大陆"],
  tr: ["土区", "türkiye", "turkiye"],
  ph: ["菲区"],
  ng: ["尼区"],
  in: ["印区"],
  id: ["印尼"],
  kr: ["韩区"],
  sg: ["新区", "狮城"],
  gb: ["英区", "uk", "britain", "england"],
  ca: ["加区"],
  au: ["澳区", "澳洲"],
  de: ["德区"],
  fr: ["法区"],
  eg: ["埃区"],
  ae: ["阿联酋", "迪拜", "uae", "dubai"],
  my: ["马来"],
};

/** Lower-case words for one region: nicknames and the names of its currency. */
export const regionAliases = (region: { code: string; currency: string }) => [
  ...(REGION_ALIASES[region.code] ?? []),
  ...(CURRENCY_ALIASES[region.currency] ?? []),
];

/** Edits (insert, delete, replace, swap neighbours) between two words, up to `limit` + 1. */
function edits(a: string, b: string, limit: number) {
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  const rows: number[][] = [Array.from({ length: b.length + 1 }, (_, j) => j)];
  for (let i = 1; i <= a.length; i++) {
    rows.push([i]);
    for (let j = 1; j <= b.length; j++) {
      let best = Math.min(rows[i - 1][j] + 1, rows[i][j - 1] + 1, rows[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) best = Math.min(best, rows[i - 2][j - 2] + 1);
      rows[i].push(best);
    }
  }
  return rows[a.length][b.length];
}

/** A likely misspelling: one slip in a word of four letters or more, two from eight. Latin words only. */
export function misspelt(word: string, name: string) {
  const [a, b] = [word.toLowerCase(), name.toLowerCase()];
  if (a === b || a.length < 4 || !/^[a-z0-9.]+$/.test(a)) return false;
  const limit = a.length >= 8 ? 2 : 1;
  return edits(a, b, limit) <= limit;
}
