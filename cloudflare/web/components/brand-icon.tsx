import { Blocks } from "lucide-react";
import { cn } from "@/lib/utils";

const brands: Record<string, { file: string; label: string; mono?: boolean }> =
  {
    gpt: { file: "openai", label: "ChatGPT", mono: true },
    claude: { file: "claude-color", label: "Claude" },
    gemini: { file: "gemini-color", label: "Gemini" },
    grok: { file: "grok", label: "Grok", mono: true },
    perplexity: { file: "perplexity-color", label: "Perplexity" },
    copilot: { file: "copilot-color", label: "Copilot" },
    poe: { file: "poe-color", label: "Poe" },
    mistral: { file: "mistral-color", label: "Mistral Vibe" },
  };

export function BrandIcon({
  category,
  size = 24,
  className,
}: {
  category: string;
  size?: number;
  className?: string;
}) {
  const brand = brands[category];
  if (!brand)
    return <Blocks aria-hidden="true" size={size} className={className} />;
  return (
    <img
      src={`/brands/${brand.file}.svg`}
      width={size}
      height={size}
      className={cn("brand-icon", brand.mono && "brand-icon-mono", className)}
      alt=""
      aria-hidden="true"
      draggable={false}
    />
  );
}

/** Same-origin icon URL for drawing on a canvas; null for unknown apps. */
export const brandIconSrc = (category: string) => (brands[category] ? `/brands/${brands[category].file}.svg` : null);

export const brandLabel = (category: string) =>
  brands[category]?.label || (category === "other" ? "周边" : "AI");
