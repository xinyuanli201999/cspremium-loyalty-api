export function paramStr(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? "";
  return value ?? "";
}

export function normalizePhone(phone: string): string {
  return phone.replace(/[^\d+]/g, "");
}

export function formatMemberId(seq: number): string {
  return `MEM${String(seq).padStart(6, "0")}`;
}

export function generateReference(prefix: "INV" | "RDM" | "ADJ"): string {
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `${prefix}-${Date.now().toString().slice(-6)}${rand}`;
}

export function tierForPoints(totalEarned: number): "Standard" | "Gold" | "VIP" {
  if (totalEarned >= 900) return "VIP";
  if (totalEarned >= 500) return "Gold";
  return "Standard";
}

export function toCsv(headers: string[], rows: string[][]): string {
  const escape = (v: string) => `"${v.replace(/"/g, '""')}"`;
  const lines = [headers, ...rows].map((row) => row.map(escape).join(","));
  return lines.join("\n");
}

export function asyncHandler<T extends (...args: any[]) => Promise<any>>(fn: T) {
  return (...args: Parameters<T>) => {
    const [, , next] = args as unknown as [unknown, unknown, (err?: unknown) => void];
    return Promise.resolve(fn(...args)).catch(next);
  };
}
