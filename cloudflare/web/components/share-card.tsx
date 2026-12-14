import * as React from "react";
import { Check, Copy, Download, Image as ImageIcon, Share2 } from "lucide-react";
import type { PlanBoard, RankedPrice } from "../../shared/app-prices";
import type { FeedChange } from "../../shared/price-history";
import { SITE_LOGO, SITE_NAME, SITE_TAGLINE } from "../../shared/site";
import { shareCard, shareStyles, weeklyCard, type ShareStyle } from "../../shared/share-card";
import type { DrawableCard } from "../lib/share-canvas";
import type { Currency } from "../lib/app-store";
import { brandIconSrc } from "@/components/brand-icon";
import { trackEvent } from "@/components/umami";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

const STYLE_NAMES: Record<ShareStyle, string> = { lowest: "最低价海报", compare: "两地对比" };

/**
 * A button opening a dialog that draws one of `styles` as a PNG card, with
 * save, system share, copy image and copy link actions.
 */
function ShareImageDialog<S extends string>({
  label,
  description,
  styles,
  names,
  card,
  icon,
  path,
  file,
  subject,
}: {
  label: string;
  description: React.ReactNode;
  styles: S[];
  names: Record<S, string>;
  card: (style: S) => DrawableCard | null;
  icon: string | null;
  /** Page the card links to (text and QR code). */
  path: string;
  file: (style: S) => string;
  /** Analytics label of what is shared. */
  subject: string;
}) {
  const [open, setOpen] = React.useState(false);
  const [picked, setPicked] = React.useState<S>(styles[0]);
  const style = styles.includes(picked) ? picked : styles[0];
  const [image, setImage] = React.useState<{ blob: Blob; url: string } | null>(null);
  const [failed, setFailed] = React.useState(false);
  const [done, setDone] = React.useState<"" | "image" | "link">("");
  const current = open && style ? card(style) : null;
  // Redraw only when the card's content changes, not on every render.
  const key = current ? JSON.stringify(current) : "";

  React.useEffect(() => {
    if (!current) return;
    let live = true;
    setFailed(false);
    // The canvas renderer and QR encoder load on first use, not with the page.
    import("../lib/share-canvas")
      .then(({ drawShareCard }) =>
        drawShareCard(current, {
          name: SITE_NAME,
          tagline: SITE_TAGLINE,
          logo: SITE_LOGO,
          icon,
          url: `${location.host}${path}`,
          link: `${location.origin}${path}`,
        }),
      )
      .then(
        (blob) => live && setImage({ blob, url: URL.createObjectURL(blob) }),
        () => live && setFailed(true),
      );
    return () => {
      live = false;
    };
  }, [key, icon, path]);

  React.useEffect(
    () => () => {
      if (image) URL.revokeObjectURL(image.url);
    },
    [image],
  );

  if (!styles.length) return null;
  const name = file(style);
  const track = (action: string) => trackEvent("share_card", { action, style, subject });
  const flash = (what: "image" | "link") => {
    setDone(what);
    setTimeout(() => setDone(""), 1600);
  };
  const shareFile = image && new File([image.blob], name, { type: "image/png" });
  const canShare =
    !!shareFile && typeof navigator.canShare === "function" && navigator.canShare({ files: [shareFile] });
  const canCopy = typeof ClipboardItem !== "undefined" && !!navigator.clipboard?.write;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) track("open");
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline" className="share-card-trigger">
          <ImageIcon aria-hidden="true" />
          {label}
        </Button>
      </DialogTrigger>
      <DialogContent className="share-card-dialog" onOpenAutoFocus={(event) => event.preventDefault()}>
        <DialogHeader>
          <DialogTitle>{label}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {styles.length > 1 && (
          <ToggleGroup
            type="single"
            variant="outline"
            size="sm"
            spacing={0}
            value={style}
            onValueChange={(next) => next && setPicked(next as S)}
            aria-label="分享图样式"
          >
            {styles.map((s) => (
              <ToggleGroupItem key={s} value={s}>
                {names[s]}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        )}
        <div className="share-card-preview" aria-busy={!image && !failed}>
          {failed ? (
            <p role="alert">图片生成失败，请换个浏览器再试。</p>
          ) : image ? (
            <img src={image.url} alt={`${names[style]}分享图预览`} width={1080} height={1350} />
          ) : (
            <p role="status">正在生成…</p>
          )}
        </div>
        <div className="share-card-actions">
          <Button asChild disabled={!image}>
            <a href={image?.url} download={name} onClick={() => track("download")}>
              <Download aria-hidden="true" />
              保存图片
            </a>
          </Button>
          {canShare && (
            <Button
              variant="outline"
              onClick={() => {
                track("system_share");
                navigator.share({ files: [shareFile!] }).catch(() => undefined);
              }}
            >
              <Share2 aria-hidden="true" />
              分享
            </Button>
          )}
          {canCopy && !canShare && (
            <Button
              variant="outline"
              disabled={!image}
              onClick={() => {
                if (!image) return;
                track("copy_image");
                navigator.clipboard.write([new ClipboardItem({ "image/png": image.blob })]).then(
                  () => flash("image"),
                  () => undefined,
                );
              }}
            >
              {done === "image" ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
              {done === "image" ? "已复制" : "复制图片"}
            </Button>
          )}
          <Button
            variant="outline"
            onClick={() => {
              track("copy_link");
              navigator.clipboard?.writeText(`${location.origin}${path}`).then(
                () => flash("link"),
                () => undefined,
              );
            }}
          >
            {done === "link" ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
            {done === "link" ? "已复制" : "复制链接"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Plan page button that renders the current ranking as a downloadable image card. */
export function ShareCardButton({
  app,
  brand,
  board,
  base,
  currency,
  fxSource,
}: {
  app: string;
  brand: string;
  board: PlanBoard;
  base?: RankedPrice;
  currency: Currency;
  fxSource: string;
}) {
  const styles = shareStyles(board, base);
  return (
    <ShareImageDialog
      label="生成分享图"
      description={
        <>
          {styles.length > 1 ? "" : "选一个比最低价更贵的对比地区，可生成两地对比图。"}
          图片使用当前排行和折算币种，附带采集时间与来源。
        </>
      }
      styles={styles}
      names={STYLE_NAMES}
      card={(style) => shareCard(style, { board, base, currency, fxSource })}
      icon={brandIconSrc(brand)}
      path={`/apps/${app}/${board.plan.id}`}
      file={(style) => `${SITE_NAME}-${app}-${board.plan.id}-${style}.png`}
      subject={`${app}/${board.plan.id}`}
    />
  );
}

/** Changes page button: the last week's recorded price changes as an image card. */
export function WeeklyCardButton({ changes, now }: { changes: FeedChange[]; now: number }) {
  if (!weeklyCard(changes, now)) return null;
  return (
    <ShareImageDialog
      label="生成本周动态图"
      description="汇总近 7 天采集到的调价记录，按变化幅度排序，涨跌按本币标价计算。"
      styles={["weekly"]}
      names={{ weekly: "本周价格变动" }}
      card={() => weeklyCard(changes, now)}
      icon={null}
      path="/changes"
      file={() => `${SITE_NAME}-weekly-${new Date(now).toISOString().slice(0, 10)}.png`}
      subject="changes/weekly"
    />
  );
}
