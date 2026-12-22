/**
 * How an Apple Account of each region can pay, as Apple lists it
 * (config/payment-methods.json, copied by hand from Apple's page with the date
 * it was checked). It says what Apple accepts, not what a given reader can get:
 * whether a card issued elsewhere works is not stated by Apple, so neither here.
 * Pure functions shared by the Worker, the browser and tests.
 */
import config from "../../config/payment-methods.json";
import store from "../../config/app-store.json";
import type { PlanBoard } from "./app-prices";
import { approx } from "./app-store-meta";
import { listJoin, type Dict, type Lang } from "./i18n";

export type PaymentMethods = {
  /** The card Apple sells for this region's account balance; absent when none is listed. */
  gift_card?: string;
  /** Money can be added to the account balance with another listed method. */
  top_up?: boolean;
  cards?: "credit_debit" | "credit";
  methods?: string[];
  /** Usable only to add money to the balance. */
  top_up_methods?: string[];
  carriers?: string[];
};

const REGIONS = new Map(Object.entries(config.regions as Record<string, PaymentMethods>));
for (const { code } of store.regions)
  if (!REGIONS.has(code)) throw new Error(`No payment methods for region ${code} in config/payment-methods.json`);

export const PAYMENT_SOURCE: Dict<string> = config.source;
/** When Apple published the page, and when the list was last compared with it. */
export const PAYMENT_DATES = { published: config.published, checked: config.checked };

export const paymentMethods = (code: string): PaymentMethods | null => REGIONS.get(code) ?? null;
export const takesGiftCard = (code: string) => Boolean(REGIONS.get(code)?.gift_card);

const ZH_NAMES: Record<string, string> = { Alipay: "支付宝", "WeChat Pay": "微信支付", "Douyin Pay": "抖音支付" };

/** Everything listed for a region except the gift card, as short phrases. */
export function otherMethods(m: PaymentMethods, lang: Lang): string[] {
  const en = lang === "en";
  const name = (value: string) => (en ? value : (ZH_NAMES[value] ?? value));
  const join = (items: string[]) => listJoin(items.map(name), lang);
  return [
    ...(m.cards === "credit_debit" ? [en ? "most credit and debit cards" : "大多数信用卡和借记卡"] : []),
    ...(m.cards === "credit" ? [en ? "most credit cards" : "大多数信用卡"] : []),
    ...(m.methods ?? []).map(name),
    ...(m.top_up_methods ? [en ? `${join(m.top_up_methods)} (to add funds only)` : `${join(m.top_up_methods)}（仅用于充值余额）`] : []),
    ...(m.carriers ? [en ? `mobile billing (${join(m.carriers)})` : `手机账单（${join(m.carriers)}）`] : []),
  ];
}

/** One region's payment methods in a sentence or two. */
export function paymentText(code: string, name: string, lang: Lang) {
  const m = paymentMethods(code);
  if (!m) return "";
  const others = listJoin(otherMethods(m, lang), lang);
  if (lang === "en")
    return `${m.gift_card ? `Gift cards: yes (${m.gift_card}), but only cards bought for ${name}.` : `Gift cards: Apple lists none for ${name}.`} Also accepted: ${others}.`;
  return `${m.gift_card ? `可以用礼品卡（${m.gift_card}），但只能用${name}的卡。` : `Apple 没有列出${name}可用的礼品卡。`}其他付款方式：${others}。`;
}

/** The cheapest comparable region whose accounts take gift cards. */
export const lowestWithGiftCard = (board: Pick<PlanBoard, "prices">) =>
  board.prices.find((p) => takesGiftCard(p.code)) ?? null;

/** Whether the cheapest region takes gift cards, and the cheapest one that does when it does not. */
export function giftCardText(board: Pick<PlanBoard, "prices" | "lowest">, lang: Lang) {
  const { lowest } = board;
  if (!lowest) return "";
  const other = lowestWithGiftCard(board);
  if (lang === "en") {
    if (other?.code === lowest.code) return `Accounts in ${lowest.name} can pay with gift cards bought for that region.`;
    return `Apple lists no gift card for ${lowest.name}, so you need another payment method accepted there.${other ? ` Among regions with gift cards, ${other.name} is the cheapest: ${approx(other, lang)}${other.tax ? " before tax" : ""} (rank ${other.rank}).` : ""}`;
  }
  if (other?.code === lowest.code) return `${lowest.name}账户可以用当地的礼品卡付款。`;
  return `Apple 没有列出${lowest.name}可用的礼品卡，需要当地接受的其他付款方式。${other ? `支持礼品卡的地区里，${other.name}最便宜，约 ${approx(other, lang)}${other.tax ? "（不含税，" : "（"}第 ${other.rank} 名）。` : ""}`;
}
