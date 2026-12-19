import { Send } from "lucide-react";
import { TELEGRAM_GROUP, TELEGRAM_QR } from "../../shared/site";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { trackEvent } from "@/components/umami";
import type { Dict } from "../../shared/i18n";
import { useText } from "../lib/i18n";

const TEXT: Dict<Record<"title" | "full" | "short" | "qr" | "scan" | "open", string>> = {
  zh: {
    title: "Telegram 交流群",
    full: "TG 交流群",
    short: "TG群",
    qr: "Telegram 交流群二维码",
    scan: "用手机扫码进群，一起聊聊 AI 订阅和使用心得。",
    open: "在 Telegram 里打开",
  },
  en: {
    title: "Telegram group (Chinese)",
    full: "TG group",
    short: "TG",
    qr: "QR code of the Telegram group",
    scan: "Scan with your phone to join the (Chinese-language) group about AI subscriptions.",
    open: "Open in Telegram",
  },
};

/** Header entry for the operator's Telegram group; hidden unless the instance configures one. */
export function TelegramGroup() {
  const t = useText(TEXT);
  if (!TELEGRAM_GROUP) return null;
  const displayLink = TELEGRAM_GROUP.replace(/^https:\/\//, "");
  return (
    <Dialog onOpenChange={(open) => open && trackEvent("telegram_group_open", { placement: "header" })}>
      <DialogTrigger asChild>
        <Button variant="outline" className="header-telegram" title={t.title}>
          <Send aria-hidden="true" />
          <span className="telegram-label-full">{t.full}</span>
          <span className="telegram-label-short" aria-hidden="true">
            {t.short}
          </span>
        </Button>
      </DialogTrigger>
      <DialogContent className="telegram-dialog" onOpenAutoFocus={(event) => event.preventDefault()}>
        <DialogHeader>
          <DialogTitle>{t.title}</DialogTitle>
        </DialogHeader>
        <div className="telegram-dialog-body">
          {TELEGRAM_QR && (
            <img className="telegram-qr" src={TELEGRAM_QR} alt={t.qr} width={240} height={240} loading="lazy" />
          )}
          <DialogDescription className="text-center">{t.scan}</DialogDescription>
          <Button asChild className="w-full">
            <a
              href={TELEGRAM_GROUP}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => trackEvent("telegram_group_click", { placement: "header" })}
            >
              {t.open}
            </a>
          </Button>
          <a className="telegram-link" href={TELEGRAM_GROUP} target="_blank" rel="noopener noreferrer">
            {displayLink}
          </a>
        </div>
      </DialogContent>
    </Dialog>
  );
}
