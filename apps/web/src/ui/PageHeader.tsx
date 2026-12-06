import type { ReactNode } from "react";

export function PageHeader({ eyebrow, title, description, action }: { eyebrow?: string; title: ReactNode; description?: string; action?: ReactNode }) {
  return (
    <header className="spnc-page-header">
      <div className="spnc-page-heading">
        {eyebrow && <p className="spnc-page-eyebrow">{eyebrow}</p>}
        <h2 className="spnc-page-title">{title}</h2>
        {description && <p className="spnc-page-description">{description}</p>}
      </div>
      {action && <div className="spnc-page-action">{action}</div>}
    </header>
  );
}
