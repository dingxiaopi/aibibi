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

/** Header entry for the operator's Telegram group; hidden unless the instance configures one. */
export function TelegramGroup() {
  if (!TELEGRAM_GROUP) return null;
  const displayLink = TELEGRAM_GROUP.replace(/^https:\/\//, "");
  return (
    <Dialog onOpenChange={(open) => open && trackEvent("telegram_group_open", { placement: "header" })}>
      <DialogTrigger asChild>
        <Button variant="outline" className="header-telegram" title="Telegram 交流群">
          <Send aria-hidden="true" />
          <span className="telegram-label-full">TG 交流群</span>
          <span className="telegram-label-short" aria-hidden="true">
            TG群
          </span>
        </Button>
      </DialogTrigger>
      <DialogContent className="telegram-dialog" onOpenAutoFocus={(event) => event.preventDefault()}>
        <DialogHeader>
          <DialogTitle>Telegram 交流群</DialogTitle>
        </DialogHeader>
        <div className="telegram-dialog-body">
          {TELEGRAM_QR && (
            <img className="telegram-qr" src={TELEGRAM_QR} alt="Telegram 交流群二维码" width={240} height={240} loading="lazy" />
          )}
          <DialogDescription className="text-center">用手机扫码进群，一起聊聊 AI 订阅和使用心得。</DialogDescription>
          <Button asChild className="w-full">
            <a
              href={TELEGRAM_GROUP}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => trackEvent("telegram_group_click", { placement: "header" })}
            >
              在 Telegram 里打开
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
