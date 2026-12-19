/** Draws a share card (shared/share-card.ts) as a 1080×1350 PNG in the browser. */
import qrcode from "qrcode-generator";
import type { ShareCard, WeeklyCard } from "../../shared/share-card";
import { EN } from "./i18n";

export type DrawableCard = ShareCard | WeeklyCard;

export const CARD_WIDTH = 1080;
export const CARD_HEIGHT = 1350;
const PAD = 80;
const SANS = '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans SC", system-ui, sans-serif';

type Brand = {
  name: string;
  tagline: string;
  logo: string;
  icon: string | null;
  /** Shown as text under the notes. */
  url: string;
  /** Full page address encoded in the QR code. */
  link: string;
};

function loadImage(src: string) {
  return new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/** Sets the largest font from `size` down to `min` that fits `width`; returns the size used. */
function fit(ctx: CanvasRenderingContext2D, text: string, weight: number, size: number, width: number, min = 18) {
  let s = size;
  do ctx.font = `${weight} ${s}px ${SANS}`;
  while (ctx.measureText(text).width > width && --s >= min);
  return s;
}

function text(
  ctx: CanvasRenderingContext2D,
  value: string,
  x: number,
  y: number,
  {
    weight = 400,
    size,
    width = CARD_WIDTH - PAD * 2,
    color,
    align = "left",
  }: { weight?: number; size: number; width?: number; color: string; align?: CanvasTextAlign },
) {
  fit(ctx, value, weight, size, width);
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.fillText(value, x, y);
}

function round(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fill: string,
) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
}

export async function drawShareCard(card: DrawableCard, brand: Brand): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = CARD_WIDTH;
  canvas.height = CARD_HEIGHT;
  const ctx = canvas.getContext("2d")!;
  ctx.textBaseline = "alphabetic";
  // Light text on the blue poster and the night-toned weekly card; dark text on the white comparison card.
  const dark = card.style !== "compare";
  const ink = dark ? "#ffffff" : "#1b2430";
  const muted = dark ? "rgba(255,255,255,0.78)" : "#677281";

  await document.fonts?.load('700 44px "Bibi Wordmark"').catch(() => undefined);
  const [logo, icon] = await Promise.all([loadImage(brand.logo), brand.icon ? loadImage(brand.icon) : null]);

  if (card.style === "weekly") {
    ctx.fillStyle = "#11161d";
    ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);
    const glow = ctx.createRadialGradient(CARD_WIDTH, 0, 0, CARD_WIDTH, 0, 760);
    glow.addColorStop(0, "rgba(8,127,188,0.35)");
    glow.addColorStop(1, "rgba(8,127,188,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);
  } else if (dark) {
    const bg = ctx.createLinearGradient(0, 0, CARD_WIDTH, CARD_HEIGHT);
    bg.addColorStop(0, "#0a5d8c");
    bg.addColorStop(0.45, "#087fbc");
    bg.addColorStop(1, "#2763e7");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);
    ctx.fillStyle = "rgba(255,255,255,0.06)";
    ctx.beginPath();
    ctx.arc(CARD_WIDTH - 60, 220, 340, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);
    ctx.fillStyle = "#f7f8fa";
    ctx.fillRect(0, 0, CARD_WIDTH, 170);
  }

  // Brand row: site mark and name on the left, the app's icon on the right.
  let x = PAD;
  if (logo) {
    if (card.style === "lowest") round(ctx, PAD - 10, 58, 104, 80, 20, "#ffffff");
    ctx.drawImage(logo, PAD, 66, 84, 54);
    x += 112;
  }
  ctx.font = `700 46px "Bibi Wordmark", ${SANS}`;
  ctx.fillStyle = ink;
  ctx.textAlign = "left";
  ctx.fillText(brand.name, x, 114);
  if (icon) {
    round(ctx, CARD_WIDTH - PAD - 88, 54, 88, 88, 22, "#ffffff");
    if (!dark) {
      ctx.strokeStyle = "#e2e6eb";
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.drawImage(icon, CARD_WIDTH - PAD - 70, 72, 52, 52);
  } else if (brand.tagline) {
    text(ctx, brand.tagline, CARD_WIDTH - PAD, 112, { size: 30, color: muted, align: "right", width: 400 });
  }

  text(ctx, card.kicker, PAD, 258, { size: 38, color: muted });
  text(ctx, card.headline, PAD, 352, { weight: 800, size: 84, color: ink });

  if (card.style === "weekly") {
    text(ctx, card.summary, PAD, 420, { size: 36, color: muted });
    const rowH = 86;
    card.rows.forEach((row, i) => {
      const y = 470 + i * (rowH + 12);
      round(ctx, PAD, y, CARD_WIDTH - PAD * 2, rowH, 20, "#1c2430");
      text(ctx, String(i + 1).padStart(2, "0"), PAD + 30, y + 55, { size: 30, color: "#7b8696", width: 50 });
      text(ctx, `${row.plan} · ${row.region}`, PAD + 96, y + 55, { weight: 600, size: 34, color: ink, width: 600 });
      text(ctx, row.change, CARD_WIDTH - PAD - 30, y + 57, {
        weight: 800,
        size: 40,
        color: row.tone === "down" ? "#9fe3b8" : "#ff8a9a",
        align: "right",
        width: 190,
      });
    });
    if (card.more > 0)
      text(ctx, EN ? `${card.more} more ${card.more === 1 ? "change" : "changes"} on the website` : `另有 ${card.more} 次变动，完整记录见网站`, PAD, 470 + card.rows.length * (rowH + 12) + 44, {
        size: 30,
        color: muted,
      });
  } else if (card.style === "lowest") {
    text(ctx, card.figure, PAD - 6, 570, { weight: 900, size: 200, color: dark ? "#ffffff" : "#0b6e4f" });
    text(ctx, card.figureNote, PAD, 642, { size: 36, color: muted });
    const rowH = 64;
    const top = 1130 - card.bars.length * rowH;
    const barX = PAD + 230;
    const barW = CARD_WIDTH - barX - PAD - 190;
    card.bars.forEach((bar, i) => {
      const y = top + i * rowH;
      const color = bar.tone === "base" ? "#ffd166" : "#ffffff";
      text(ctx, bar.name, PAD, y + 12, { size: 32, color: bar.tone === "other" ? muted : color, width: 210 });
      round(ctx, barX, y - 12, barW, 22, 11, "rgba(255,255,255,0.16)");
      round(
        ctx,
        barX,
        y - 12,
        Math.max(22, barW * bar.ratio),
        22,
        11,
        bar.tone === "other" ? "rgba(255,255,255,0.7)" : color,
      );
      text(ctx, bar.amount, CARD_WIDTH - PAD, y + 12, {
        weight: bar.tone === "other" ? 400 : 700,
        size: 32,
        color: bar.tone === "other" ? muted : color,
        align: "right",
        width: 180,
      });
    });
  } else {
    const w = (CARD_WIDTH - PAD * 2 - 32) / 2;
    card.pair.forEach((side, i) => {
      const bx = PAD + i * (w + 32);
      round(ctx, bx, 440, w, 300, 28, side.cheaper ? "#e3f4ec" : "#f2f5f8");
      text(ctx, side.name, bx + 36, 510, { size: 36, color: "#677281", width: w - 72 });
      text(ctx, side.amount, bx + 36, 620, {
        weight: 800,
        size: 76,
        color: side.cheaper ? "#0b6e4f" : "#1b2430",
        width: w - 72,
      });
      text(ctx, side.local, bx + 36, 690, { size: 30, color: "#677281", width: w - 72 });
    });
    round(ctx, PAD, 790, CARD_WIDTH - PAD * 2, 280, 28, "#1b2430");
    text(ctx, card.figure, PAD + 44, 965, { weight: 900, size: 130, color: "#9fe3b8", width: 380 });
    text(ctx, card.figureNote, PAD + 440, 900, { size: 32, color: "rgba(255,255,255,0.7)", width: 476 });
    text(ctx, card.saving ?? "", PAD + 440, 970, { weight: 700, size: 40, color: "#ffffff", width: 476 });
  }

  // QR code of the page, bottom right; the notes and address keep to its left.
  const qr = qrcode(0, "M");
  qr.addData(brand.link);
  qr.make();
  const QR = 150;
  const qx = CARD_WIDTH - PAD - QR;
  const qy = 1160;
  round(ctx, qx - 12, qy - 12, QR + 24, QR + 24, 18, "#ffffff");
  if (!dark) {
    ctx.strokeStyle = "#e2e6eb";
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  const count = qr.getModuleCount();
  const cell = QR / count;
  ctx.fillStyle = "#1b2430";
  for (let r = 0; r < count; r++)
    for (let c = 0; c < count; c++)
      if (qr.isDark(r, c)) ctx.fillRect(qx + c * cell, qy + r * cell, cell + 0.5, cell + 0.5);
  const footW = qx - 12 - PAD - 28;
  card.notes.forEach((line, i) => text(ctx, line, PAD, 1204 + i * 40, { size: 26, color: muted, width: footW }));
  text(ctx, brand.url, PAD, 1296, { weight: 700, size: 30, color: ink, width: footW });

  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error(EN ? "Could not draw the image" : "无法生成图片"))), "image/png"),
  );
}
