export function EmptyState({ title, body, children }: { title: string; body?: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-[16px] bg-surface px-6 py-8 text-center">
      <p className="font-semibold">{title}</p>
      {body ? <p className="text-muted">{body}</p> : null}
      {children}
    </div>
  );
}
