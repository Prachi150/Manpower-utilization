interface Props {
  total: number;
  /** How the contact list became the people shown, e.g. "of 128 contacts · −10 Faclon/IOsense · −2 duplicates". */
  totalHint?: string;
  active: number;
  waiting: number;
  avgUtil: number;
}

/* Definitions (iosense.md §5–7): Total = everyone shown (the lab's contact list, after filters); Active = with a test or
   RTMS work (approval, result upload, plan) in the range; Waiting = approvals sitting at their stage now;
   utilization = time with tests running, averaged over people with tests. */

const Card = ({
  label,
  value,
  icon,
  iconBg,
  hint,
}: {
  label: string;
  value: string | number;
  icon: React.ReactNode;
  iconBg: string;
  hint: string;
}) => (
  <div className="bg-white rounded-lg shadow-sm border border-slate-100 px-3 py-2.5 flex items-center gap-3 min-w-0" title={hint}>
    <div className={`w-8 h-8 shrink-0 rounded-md flex items-center justify-center ${iconBg}`}>{icon}</div>
    <div className="min-w-0 flex-1">
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-xs text-slate-500 font-medium truncate">{label}</p>
        <p className="text-lg font-bold text-slate-900 leading-tight tabular-nums">{value}</p>
      </div>
      <p className="text-[11px] text-slate-400 truncate">{hint}</p>
    </div>
  </div>
);

export default function KPISection({ total, totalHint, active, waiting, avgUtil }: Props) {
  return (
    <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
      <Card
        label="Total People"
        value={total}
        hint={totalHint ?? 'Everyone in the lab list, after filters'}
        iconBg="bg-indigo-50"
        icon={
          <svg className="w-5 h-5 text-indigo-600" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" d="M17 20h5v-2a4 4 0 00-3-3.87M9 20H4v-2a4 4 0 013-3.87m6-5.13a4 4 0 11-8 0 4 4 0 018 0zm6 0a4 4 0 11-8 0 4 4 0 018 0z" />
          </svg>
        }
      />
      <Card
        label="Active People"
        value={active}
        hint="With tests, approvals or uploads in this range"
        iconBg="bg-emerald-50"
        icon={
          <svg className="w-5 h-5 text-emerald-600" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
        }
      />
      <Card
        label="Waiting Approvals"
        value={waiting}
        hint="Plans and reports at someone's stage now"
        iconBg="bg-amber-50"
        icon={
          <svg className="w-5 h-5 text-amber-600" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
        }
      />
      <Card
        label="Average Utilization"
        value={`${avgUtil}%`}
        hint="Time with tests running, across people with tests"
        iconBg="bg-violet-50"
        icon={
          <svg className="w-5 h-5 text-violet-600" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" d="M3 17l6-6 4 4 8-8" />
          </svg>
        }
      />
    </div>
  );
}
