export const now = () => new Date().toISOString().replace(/\.\d{3}Z$/, "+00:00");

export async function hash(x: string) {
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(x)))]
    .map((v) => v.toString(16).padStart(2, "0"))
    .join("");
}
