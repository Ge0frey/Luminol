import type { Case } from "@/lib/types";
import home from "@/data/cases/home.json";
import backup from "@/data/cases/backup.json";

/** The home case and a backup ship inside the app, so they open with every data source off. */
const BUNDLED = [home, backup].filter((c) => (c as { id?: string }).id) as unknown as Case[];

export function bundledCase(id: string): Case | null {
  if (id === "home") return BUNDLED[0] ?? null;
  if (id === "backup") return BUNDLED[1] ?? null;
  return BUNDLED.find((c) => c.id === id) ?? null;
}

export function homeCase(): Case | null {
  return BUNDLED[0] ?? null;
}
