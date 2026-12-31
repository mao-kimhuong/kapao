/** A thin bar for budgets and goals. Colour follows the status, the label says it in words. */
export function Progress({ pct, status = "ok" }: { pct: number; status?: "ok" | "near" | "over" | "done" }) {
  const colour =
    status === "over" ? "bg-danger" : status === "near" ? "bg-warning" : status === "done" ? "bg-success" : "bg-primary";
  return (
    <div className="h-2 rounded-full bg-border" aria-hidden>
      <div className={`h-2 rounded-full ${colour}`} style={{ width: `${Math.min(100, Math.max(0, pct))}%` }} />
    </div>
  );
}
