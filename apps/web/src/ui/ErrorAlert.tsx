import { Button } from "../components/ui/button";
import { useState } from "react";
import { toApiError } from "../api/errors";
import { errorText, t } from "../i18n/vi";

interface FieldError {
  loc?: unknown[];
  msg?: string;
}

/** Shows error_code, a readable text and a copyable request_id for any error (docs/46 §3.4). */
export function ErrorAlert({ error, title }: { error: unknown; title?: string }) {
  const [copied, setCopied] = useState(false);
  if (!error) return null;
  const e = toApiError(error);
  const fields = Array.isArray(e.details) ? (e.details as FieldError[]) : [];
  const copy = () => {
    void navigator.clipboard?.writeText(e.requestId).then(() => setCopied(true));
  };
  return (
    <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900" data-testid="error-alert" data-error-code={e.errorCode}>
      <p className="mb-1 font-semibold">{title ?? t.error.title}</p>
      <p>{errorText(e.errorCode, e.message)}</p>
      {fields.length > 0 && (
        <ul className="mt-2 list-disc pl-5">
          {fields.map((f, i) => (
            <li key={i}>
              {(f.loc ?? []).slice(1).join(".")}: {f.msg}
            </li>
          ))}
        </ul>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <code className="rounded bg-red-100 px-1.5 py-0.5">{e.errorCode}</code>
        {e.requestId && (
          <>
            <span className="text-xs text-red-700">
              {t.error.requestId}: <code data-testid="request-id">{e.requestId}</code>
            </span>
            <Button type="button" size="sm" variant="ghost" onClick={copy}>
              {copied ? t.error.copied : t.error.copy}
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
