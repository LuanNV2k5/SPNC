import { tt } from "../../i18n/vi";
import { useLive } from "./LiveProvider";

export function LiveBadge() {
  const { status } = useLive();
  const [color, text] =
    status === "live" ? ["bg-emerald-50 text-emerald-700", tt.session.live] : status === "connecting" || status === "reconnecting" ? ["bg-amber-50 text-amber-700", tt.session.reconnecting] : ["bg-slate-100 text-slate-600", tt.session.offline];
  return (
    <span className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold ${color}`} data-testid="live-status" data-status={status}>
      {text}
    </span>
  );
}
