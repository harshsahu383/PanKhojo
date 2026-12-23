import { useCallback, useEffect, useState } from "react";
import { Download, FileSpreadsheet, Mail, MessageSquareText, ShieldCheck, Users, LockKeyhole } from "lucide-react";

const card = "rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6";
const button = "inline-flex items-center justify-center gap-2 rounded-xl bg-[#17365d] px-4 py-3 text-sm font-bold text-white transition hover:bg-[#204976] disabled:opacity-50";

export default function RecordsPanel({ call }) {
    const [data, setData] = useState(null);
    const [error, setError] = useState("");
    const [busy, setBusy] = useState("");
    const [excelPassword, setExcelPassword] = useState("");
    const refresh = useCallback(signal => call("/api/records/admin", { signal })
        .then(next => {
            if (signal?.aborted) return;
            setData(next);
            setError("");
        })
        .catch(err => { if (!signal?.aborted) setError(err.message); }), [call]);

    useEffect(() => {
        const controller = new AbortController();
        refresh(controller.signal);
        const timer = setInterval(() => { if (!document.hidden) refresh(controller.signal); }, 30000);
        return () => {
            controller.abort();
            clearInterval(timer);
        };
    }, [refresh]);

    async function action(key, task) {
        setBusy(key);
        setError("");
        try { await task(); await refresh(); }
        catch (err) { setError(err.message); }
        finally { setBusy(""); }
    }

    function download(type) {
        action(type, async () => {
            const body = JSON.stringify(data.passwordRequired ? { password: excelPassword } : {});
            const file = await call("/api/records/admin/download/" + type, { method: "POST", body });
            setExcelPassword("");
            const url = URL.createObjectURL(file);
            const link = document.createElement("a");
            link.href = url;
            link.download = "PANKhojo-" + type + ".xlsx";
            link.click();
            setTimeout(() => URL.revokeObjectURL(url), 30000);
        });
    }

    const toggle = item => action("review", () => call("/api/records/admin/feedback/" + item.id, {
        method: "PATCH", body: JSON.stringify({ publish: !item.published_at })
    }));
    const checkReminders = () => action("reminders", () => call("/api/records/admin/preview/reminders", { method: "POST", body: "{}" }));
    const stats = data?.counts;
    return <div className="space-y-5">
        {error && <p role="alert" className="rounded-xl bg-rose-50 p-4 text-sm text-rose-800">{error}</p>}
        {!data && !error && <p role="status">Loading records…</p>}
        {data && <>
            {data.passwordRequired && <label className={card + " block text-sm font-bold"}>
                Password for the next Excel download
                <input className="mt-2 block w-full max-w-sm rounded-xl border border-slate-300 px-4 py-3 font-normal" type="password" autoComplete="new-password" minLength={9} maxLength={128} value={excelPassword} onChange={e => setExcelPassword(e.target.value)} />
                <span className="mt-2 block font-normal text-slate-600">Use at least 9 characters. Keep a private copy. This password is cleared after each download.</span>
            </label>}
            <div className="grid gap-5 xl:grid-cols-2">
                {[
                    ["completed", FileSpreadsheet, "Completed applications", "Request reference, name, mobile, email, PAN and Aadhaar."],
                    ["leads", Users, "Customer leads", "Name, mobile and email. Repeat entries with the same mobile and email appear once."]
                ].map(([type, Icon, title, description]) => <section key={type} className={card + " flex flex-col"}>
                    <div className="flex items-center gap-4">
                        <span className="rounded-xl bg-teal-50 p-3 text-teal-700"><Icon size={23} /></span>
                        <h2 className="flex-1 text-lg font-bold">{title}</h2>
                        <strong className="text-3xl tabular-nums">{stats[type]}</strong>
                    </div>
                    <p className="mb-5 mt-4 flex-1 text-sm leading-6 text-slate-500">{description}</p>
                    {data.archiveEnabled && type === "completed" && stats.archived < stats.completed && <p role="alert" className="mb-3 text-sm font-semibold text-amber-800">{stats.completed - stats.archived} awaiting archive verification. Download to retry.</p>}
                    <button disabled={!!busy || (data.passwordRequired && excelPassword.trim().length < 9)} onClick={() => download(type)} className={button}>
                        <Download size={16} />{busy === type ? "Preparing Excel…" : "Download " + (type === "leads" ? "leads" : "completed") + " (.xlsx)"}
                    </button>
                </section>)}
            </div>
            <p className="flex items-start gap-2 rounded-xl bg-[#e5eff6] px-4 py-3 text-xs leading-5 text-[#234466]">
                <LockKeyhole size={16} className="mt-0.5 shrink-0" />{data.archiveEnabled ? "Both workbooks update automatically. Download a new copy for the latest entries." : "Downloads use the latest data. Automatic archiving is off. Aadhaar remains encrypted in the database."} Keep every copy private.
            </p>
            <section className={card}>
                <h2 className="flex flex-wrap items-center gap-2 text-lg font-bold"><MessageSquareText size={19} />Customer feedback
                    <span className="rounded-full bg-teal-50 px-3 py-1 text-xs text-teal-800">{data.feedback.filter(item => item.consent && !item.published_at).length} awaiting approval</span>
                </h2>
                <p className="mt-1 text-sm leading-6 text-slate-500">Check names and comments for personal information before publishing. Only customers who agree to share can appear on the homepage.</p>
                {!data.feedback.length && <p className="mt-5 text-sm text-slate-500">No feedback yet.</p>}
                {data.feedback.map(item => <div key={item.id} className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
                    <div className="min-w-0 flex-1 basis-64">
                        <p className="break-words font-semibold">{item.name}</p>
                        <p className="mt-1 text-xs font-semibold text-teal-700">{item.published_at ? "Published" : item.consent ? "Awaiting approval" : "Private"} · {new Date(item.submitted_at).toLocaleDateString("en-IN")}</p>
                        <p className="mt-1 break-words text-sm leading-6 text-slate-600">{item.message}</p>
                    </div>
                    {item.consent ? <button className={button} disabled={!!busy} onClick={() => toggle(item)}>{item.published_at ? "Unpublish" : "Publish on homepage"}</button>
                        : <span className="flex items-center gap-2 text-xs font-semibold text-slate-600"><ShieldCheck size={16} />Private feedback</span>}
                </div>)}
            </section>
            <section className={card}>
                <h2 className="flex items-center gap-2 text-lg font-bold"><Mail size={19} />Payment reminders</h2>
                <p className="my-3 text-sm text-slate-500">One reminder after 24 hours for customers who opt in and have no confirmed or pending payment.</p>
                <p className="text-sm font-bold">{stats.waiting} waiting · {stats.sent} {data.preview ? "simulated" : "sent"}</p>
                {data.preview && <div className="mt-5 rounded-xl bg-amber-50 p-4">
                    <h3 className="font-bold text-amber-950">Local test inbox</h3>
                    <p className="my-2 text-sm text-amber-900">No email leaves this computer. Test the 24-hour check now for all waiting demo contacts.</p>
                    <button className={button} disabled={!!busy || !stats.waiting} onClick={checkReminders}>Run reminder test</button>
                    {data.mail.map((mail, index) => <details key={mail.at + index} className="mt-3 rounded-xl bg-white p-3 text-sm">
                        <summary className="cursor-pointer break-words font-semibold">{mail.subject} · {mail.to}</summary>
                        <p className="my-3 whitespace-pre-line break-words text-slate-600">{mail.text}</p>
                        {mail.url && <a className="font-bold text-teal-800 underline" href={mail.url} target="_blank" rel="noreferrer">Open feedback form</a>}
                    </details>)}
                </div>}
            </section>
        </>}
    </div>;
}
