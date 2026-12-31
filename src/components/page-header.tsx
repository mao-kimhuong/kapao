import { X } from "lucide-react";
import { Link } from "@/i18n/navigation";

/** A page title, with an optional close link (Add, forms) and actions. */
export function PageHeader({
  title,
  closeHref,
  closeLabel,
  children,
}: {
  title: string;
  closeHref?: string;
  closeLabel?: string;
  children?: React.ReactNode;
}) {
  if (closeHref) {
    return (
      <div className="flex items-center justify-between">
        <Link href={closeHref} aria-label={closeLabel} className="-ml-3 flex h-12 w-12 items-center justify-center">
          <X size={24} aria-hidden />
        </Link>
        <h1 className="text-xl leading-8 font-semibold">{title}</h1>
        <div className="w-9">{children}</div>
      </div>
    );
  }
  return (
    <div className="flex min-h-12 items-center justify-between gap-3">
      <h1 className="text-2xl leading-9 font-bold">{title}</h1>
      {children}
    </div>
  );
}
