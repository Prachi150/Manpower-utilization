'use client';

interface Props {
  /** Why there is no session: none yet, it expired, the address's token was refused, or the user signed out. */
  reason: string | null;
  /** IOsense web app, where users generate the token. */
  portalUrl: string;
}

/**
 * Shown when there is no IOsense session. There is no sign-in form: the dashboard signs in from an
 * SSO token in its address (`?token=<token>`), as links from IOsense provide.
 */
export default function SignInNotice({ reason, portalUrl }: Props) {
  const here = typeof window === 'undefined' ? '' : `${window.location.origin}${window.location.pathname}`;
  return (
    <div role="status" aria-label="Not signed in" className="mx-auto mt-10 w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
      <h2 className="text-[15px] font-semibold text-slate-900">Open this dashboard with an IOsense SSO token</h2>
      {reason && <p className="mt-2 text-[13px] text-slate-700">{reason}</p>}
      <p className="mt-3 text-[13px] text-slate-600">Add the token to the end of the address:</p>
      <p className="mt-1.5 break-all rounded-md bg-slate-100 px-2.5 py-1.5 font-mono text-xs text-slate-800">{here}?token=&lt;SSO token&gt;</p>
      <p className="mt-3 text-[13px] text-slate-600">
        Get a token in IOsense under <b className="font-semibold">Profile → Generate Token</b>. Each token works once.
      </p>
      <a href={portalUrl} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex text-[13px] font-medium text-indigo-600 hover:underline">
        Open IOsense ↗
      </a>
    </div>
  );
}
