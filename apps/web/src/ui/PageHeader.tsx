import type { ReactNode } from "react";

export function PageHeader({ eyebrow, title, description, action }: { eyebrow?: string; title: ReactNode; description?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-5">
      <div>
        {eyebrow && <p className="mb-2 text-xs font-bold uppercase tracking-widest text-blue-600">{eyebrow}</p>}
        <h2 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">{title}</h2>
        {description && <p className="mt-2 text-base text-slate-500">{description}</p>}
      </div>
      {action}
    </div>
  );
}
