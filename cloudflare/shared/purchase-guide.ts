/**
 * "How to buy at another region's price": one text for the browser page and the
 * server-rendered one. Every step comes from the Apple page linked beside it.
 * It does not explain how to get around a region or payment check.
 */
import store from "../../config/app-store.json";
import { type Dict, type Lang } from "./i18n";
import { REGION_NAMES_EN } from "./names-en";
import { otherMethods, paymentMethods, PAYMENT_DATES, PAYMENT_SOURCE } from "./payment-methods";
import { SITE_NAME, SITE_NAME_EN } from "./site";
import type { PageMeta } from "./app-store-meta";

export const GUIDE_PATH = "/guide";
export type GuideSection = {
  title: string;
  text: string[];
  steps?: string[];
  sources: { label: string; url: string }[];
};

const apple = (lang: Lang, id: string) => `https://support.apple.com/${lang === "en" ? "en-us" : "zh-cn"}/${id}`;
const TERMS = "https://www.apple.com/legal/internet-services/itunes/us/terms.html";

const zh: { title: string; intro: string; sections: GuideSection[]; table: string; note: string; head: string[]; none: string; checked: string } = {
  title: "怎么按其他地区的价格订阅？",
  intro:
    "App Store 按 Apple 账户的地区显示价格和收款。想按某个地区的价格订阅，要有该地区的 Apple 账户，以及该地区接受的付款方式，缺一不可。",
  sections: [
    {
      title: "先看你能不能付款",
      text: [
        "价格最低的地区不一定付得了款。先在下面的表里查该地区接受哪些付款方式，再考虑账户。",
        "礼品卡只能在购买它的国家或地区兑换：美国的卡不能充进土耳其账户。Apple 没有说明外地发行的银行卡能不能用，付款前不要当成一定可行。",
      ],
      sources: [
        { label: "各地区可用的付款方式", url: apple("zh", "111741") },
        { label: "礼品卡兑换限制", url: apple("zh", "108285") },
      ],
    },
    {
      title: "再看 Apple 的规则",
      text: [
        "Apple 的条款写明，服务供你在居住的国家或地区使用；用某个地区创建账户，就是把它指定为你的居住地。你不住在那里却使用当地账户，可能不符合条款，应用方也可能有自己的地区限制。请自己判断能不能接受这个风险。",
      ],
      sources: [{ label: "Apple 媒体服务条款（英文）", url: TERMS }],
    },
    {
      title: "方式一：新建一个该地区的 Apple 账户",
      text: ["原来的账户、余额和订阅都不受影响。资料请如实填写。"],
      steps: [
        "准备一个没有注册过 Apple 账户的邮箱。",
        "在 App Store 点账户按钮，选「创建新 Apple 账户」。看不到这个选项时，要先退出 iCloud；退出前请确认数据已经备份。",
        "按提示填写资料，国家或地区选择要订阅的地区。",
        "填写付款方式和账单信息；如果有「无」的选项，可以先不填付款方式。",
        "验证手机号码和邮箱。",
      ],
      sources: [{ label: "创建 Apple 账户", url: apple("zh", "108647") }],
    },
    {
      title: "方式二：更改现有账户的地区",
      text: [
        "适合真的搬到了那个地区的人。改完后，部分 App 和内容可能在新地区用不了。",
        "改到中国大陆后，要等 90 天才能再次更改。从 2027 年 1 月 21 日起，从中国大陆改出后，也要等 90 天才能改回来。",
      ],
      steps: [
        "用完 Apple 账户余额。",
        "取消妨碍更改地区的订阅，并等到当期结束。",
        "等待预购、租借和退款等处理完成。",
        "如果加入了家人共享，可能要先退出。",
        "准备好新地区的有效付款方式和账单地址，再到「设置」> 你的姓名 >「媒体与购买项目」>「国家/地区」更改。",
      ],
      sources: [{ label: "更改 Apple 账户的国家或地区", url: apple("zh", "118283") }],
    },
    {
      title: "登录、付款和订阅",
      text: [],
      steps: [
        "用新账户时，在「设置」> 你的姓名 >「媒体与购买项目」退出登录，再登录新账户。这样只换购买用的账户，iCloud 不变。",
        "用礼品卡时，先兑换到账户余额。余额可以支付 App Store 里的 App 订阅，但 Apple 说明部分订阅不从余额扣款，部分购买仍要求绑定银行卡。先充一个月的金额试一次，不要一次充很多。",
        "打开 App 订阅，在付款确认页核对币种和金额。金额不对就取消。",
      ],
      sources: [
        { label: "使用不同的购买账户（英文）", url: apple("en", "117294") },
        { label: "余额可以买什么", url: apple("zh", "118245") },
      ],
    },
    {
      title: "续费和取消",
      text: [
        "订阅会自动续费，直到你取消。扣款最早在新一期开始前 24 小时，所以余额要提前充够；不想续就尽早取消。",
        "取消位置：「设置」> 你的姓名 >「订阅」。管理时要登录当初订阅用的那个账户。",
      ],
      sources: [{ label: "取消订阅", url: apple("zh", "118428") }],
    },
    {
      title: "不建议这样做",
      text: [
        "不要买别人的 Apple 账户：原主人可能找回账户，你的订阅和余额都会丢。不要把账户密码交给代充，也不要用来路不明的低价礼品卡或虚假资料。",
      ],
      sources: [],
    },
  ],
  table: "各地区可用的付款方式",
  note: "按 Apple 公布的列表整理，支持礼品卡的地区在前。列出不代表你一定办得到。",
  head: ["地区", "礼品卡", "其他付款方式"],
  none: "未列出",
  checked: `Apple 页面发布于 ${PAYMENT_DATES.published}，本站核对于 ${PAYMENT_DATES.checked}。`,
};

const en: typeof zh = {
  title: "How do you subscribe at another region's price?",
  intro:
    "The App Store shows prices and takes payment according to your Apple Account's region. To subscribe at a region's price you need both an Apple Account of that region and a payment method accepted there.",
  sections: [
    {
      title: "First check that you can pay",
      text: [
        "The cheapest region is not always one where you can pay. Look up the region's payment methods in the table below before thinking about the account.",
        "Gift cards can only be redeemed in the country or region where they were bought: a US card does not work on a Turkish account. Apple does not say whether bank cards issued elsewhere are accepted, so do not count on it.",
      ],
      sources: [
        { label: "Payment methods by region", url: apple("en", "111741") },
        { label: "Gift card limits", url: apple("en", "108285") },
      ],
    },
    {
      title: "Then check Apple's rules",
      text: [
        "Apple's terms say its services are for use in your country or territory of residence, and that creating an account for a country names it as your home country. Using an account of a region you do not live in may breach those terms, and app makers may have regional limits of their own. Decide for yourself whether that risk is acceptable.",
      ],
      sources: [{ label: "Apple Media Services Terms", url: TERMS }],
    },
    {
      title: "Option 1: create an Apple Account for that region",
      text: ["Your existing account, balance and subscriptions stay as they are. Enter truthful details."],
      steps: [
        "Have an email address that is not used by another Apple Account.",
        "In the App Store, tap the account button and choose Create New Apple Account. If it is missing, you have to sign out of iCloud first; make sure your data is backed up before you do.",
        "Follow the steps and choose the region you want to subscribe in.",
        "Enter a payment method and billing information, or choose None if it is offered.",
        "Verify your phone number and email address.",
      ],
      sources: [{ label: "Create an Apple Account", url: apple("en", "108647") }],
    },
    {
      title: "Option 2: change the region of your account",
      text: [
        "This suits people who have really moved. Some apps and content may not be available in the new region.",
        "After changing to China mainland you must wait 90 days before changing again. From January 21, 2027, after changing away from China mainland you must also wait 90 days before changing back.",
      ],
      steps: [
        "Spend your Apple Account balance.",
        "Cancel subscriptions that block the change and wait until their period ends.",
        "Wait for pre-orders, rentals and refunds to complete.",
        "If you are in a Family Sharing group, you might have to leave it.",
        "Have a valid payment method and billing address for the new region, then go to Settings > your name > Media & Purchases > Country/Region.",
      ],
      sources: [{ label: "Change your country or region", url: apple("en", "118283") }],
    },
    {
      title: "Sign in, pay and subscribe",
      text: [],
      steps: [
        "With a new account, go to Settings > your name > Media & Purchases, sign out, and sign in with the new account. Only purchases switch; iCloud stays the same.",
        "Redeem gift cards to the account balance first. The balance can pay for app subscriptions, but Apple says some subscriptions are not charged to it and some purchases still need a card on file. Try one month's amount before adding more.",
        "Subscribe in the app and check the currency and amount on the confirmation sheet. Cancel if they are not what you expect.",
      ],
      sources: [
        { label: "Use a different account for purchases", url: apple("en", "117294") },
        { label: "What the balance can buy", url: apple("en", "118245") },
      ],
    },
    {
      title: "Renewing and cancelling",
      text: [
        "Subscriptions renew until you cancel. You can be charged up to 24 hours before the next period starts, so top up the balance in time, or cancel early if you do not want to continue.",
        "To cancel, go to Settings > your name > Subscriptions, signed in with the account you subscribed with.",
      ],
      sources: [{ label: "Cancel a subscription", url: apple("en", "118428") }],
    },
    {
      title: "What to avoid",
      text: [
        "Do not buy someone else's Apple Account: the original owner may recover it, and your subscription and balance go with it. Do not give your password to a top-up service, and avoid suspiciously cheap gift cards and false details.",
      ],
      sources: [],
    },
  ],
  table: "Payment methods by region",
  note: "From Apple's published list, regions with gift cards first. Being listed does not mean you can get it.",
  head: ["Region", "Gift card", "Other methods"],
  none: "None listed",
  checked: `Apple's page was published on ${PAYMENT_DATES.published}; this site checked it on ${PAYMENT_DATES.checked}.`,
};
export const GUIDE: Dict<typeof zh> = { zh, en };

export const guideMeta = (lang: Lang = "zh"): PageMeta =>
  lang === "en"
    ? {
        title: `How to buy App Store subscriptions in another region · ${SITE_NAME_EN}`,
        description:
          "Which Apple Account and payment method you need to subscribe at another region's App Store price, which regions take gift cards, and how to cancel. Based on Apple's own pages.",
      }
    : {
        title: `App Store 跨区订阅教程：账户、付款方式与礼品卡 · ${SITE_NAME}`,
        description:
          "想按其他地区的 App Store 价格订阅 AI 应用，需要哪个地区的 Apple 账户、用什么付款、哪些地区支持礼品卡，以及怎么续费和取消。依据 Apple 官方说明整理。",
      };

/** Every region's methods in config order, regions with gift cards first. */
export function guideRows(lang: Lang) {
  const rows = store.regions.map(({ code, name }) => {
    const m = paymentMethods(code)!;
    return { code, name: lang === "en" ? REGION_NAMES_EN[code] : name, gift_card: m.gift_card ?? null, others: otherMethods(m, lang) };
  });
  return [...rows.filter((r) => r.gift_card), ...rows.filter((r) => !r.gift_card)];
}
export { PAYMENT_SOURCE };
