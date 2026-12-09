export type View = "inbox" | "promotions" | "sent" | "trash";

export const VIEWS: { id: View; label: string }[] = [
  { id: "inbox", label: "Inbox" },
  { id: "promotions", label: "Promotions" },
  { id: "sent", label: "Sent" },
  { id: "trash", label: "Trash" },
];

// Whether a row belongs in a view (used to filter realtime inserts and after moves).
export function inView(
  row: { direction: "in" | "out"; category: string; trashed_at: string | null },
  view: View,
): boolean {
  const trashed = row.trashed_at !== null;
  if (view === "trash") return trashed;
  if (trashed) return false;
  if (view === "sent") return row.direction === "out";
  if (view === "promotions") return row.direction === "in" && row.category === "promotions";
  return row.direction === "in" && row.category === "primary";
}
