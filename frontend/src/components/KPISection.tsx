interface Props {
  total: number;
  active: number;
  avgUtil: number;
}

/* Definitions (iosense.md §5–6): Active = tied to at least one test overlapping the range; Total = Active plus idle
   members of the departments listed in people.inspectorDepartments; utilization = time with tests running. */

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
  <div className="bg-white rounded-xl shadow-sm border border-slate-100 p-5 flex items-center gap-4 flex-1">
    <div className={`w-12 h-12 rounded-lg flex items-center justify-center ${iconBg}`}>{icon}</div>
    <div>
      <p className="text-xs text-slate-500 font-medium">{label}</p>
      <p className="text-2xl font-bold text-slate-900 mt-0.5">{value}</p>
      <p className="text-[11px] text-slate-500 mt-0.5">{hint}</p>
    </div>
  </div>
);

export default function KPISection({ total, active, avgUtil }: Props) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
      <Card
        label="Total Inspectors"
        value={total}
        hint="Active, plus listed inspector departments"
        iconBg="bg-indigo-50"
        icon={
          <svg className="w-6 h-6 text-indigo-600" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" d="M17 20h5v-2a4 4 0 00-3-3.87M9 20H4v-2a4 4 0 013-3.87m6-5.13a4 4 0 11-8 0 4 4 0 018 0zm6 0a4 4 0 11-8 0 4 4 0 018 0z" />
          </svg>
        }
      />
      <Card
        label="Active Inspectors"
        value={active}
        hint="With tests in this date range"
        iconBg="bg-emerald-50"
        icon={
          <svg className="w-6 h-6 text-emerald-600" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
        }
      />
      <Card
        label="Average Utilization"
        value={`${avgUtil}%`}
        hint="Time with tests running, across active inspectors"
        iconBg="bg-violet-50"
        icon={
          <svg className="w-6 h-6 text-violet-600" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" d="M3 17l6-6 4 4 8-8" />
          </svg>
        }
      />
    </div>
  );
}
