import { track } from "../analytics.js";
import { useEffect, useState } from "react";
import { CheckCircle2, MessageCircleHeart } from "lucide-react";
import { API } from "../api.js";

const approvedStories = [
  {"name":"Neelam Tiwari","message":"I found the site reliable. I received my PAN within an hour of submitting my request."},
  {"name":"Rita Sabbar","message":"The website helped me get my PAN back. After I submitted my request, a team member called and reassured me that they would help."},
  {"name":"Khushi Yadav","message":"I got my PAN back too. If you’re in a hurry to find your PAN, I’d recommend this site."}
];

export function HappyCustomers({ language }) {
    const [reviews, setReviews] = useState([]);
    const [expanded, setExpanded] = useState(false);
    useEffect(() => {
        let controller;
        function refresh() {
            if (document.hidden) return;
            controller?.abort();
            controller = new AbortController();
            fetch(API + "/api/records/reviews", { signal: controller.signal, credentials: "omit", cache: "no-store" })
                .then(response => response.ok ? response.json() : null)
                .then(data => { if (Array.isArray(data?.reviews)) setReviews(data.reviews); })
                .catch(() => {});
        }
        refresh();
        document.addEventListener("visibilitychange", refresh);
        const timer = setInterval(refresh, 60000);
        return () => {
            clearInterval(timer);
            controller?.abort();
            document.removeEventListener("visibilitychange", refresh);
        };
    }, []);
    const hi = language === "hi";
    const stories = [...reviews, ...approvedStories];
    return <section id="happy-customers" aria-labelledby="reviews-title" className="customer-stories px-5 py-20 sm:px-8 sm:py-24 lg:px-10 lg:py-28">
        <div className="mx-auto max-w-6xl">
            <div className="text-center">
                <p className="inline-flex items-center gap-2 rounded-full border border-[#bce6dc] bg-white/80 px-4 py-2 text-[11px] font-bold uppercase tracking-[.17em] text-[#087967]">
                    <MessageCircleHeart size={17} aria-hidden="true" />{hi ? "ग्राहकों के अनुभव" : "Customer stories"}
                </p>
                <h2 id="reviews-title" className="mt-5 text-[clamp(2rem,5vw,3.4rem)] font-extrabold leading-tight text-[#152d4b]">
                    {hi ? "हमारे खुश " : "Happy "}<span className="relative inline-block text-[#087b6a]">{hi ? "ग्राहक" : "customers"}
                        <svg aria-hidden="true" className="absolute -bottom-2 left-0 w-full text-[#54d4b5]" viewBox="0 0 230 12" fill="none"><path d="M4 9Q98 -3 226 7" stroke="currentColor" strokeWidth="4" strokeLinecap="round"/></svg>
                    </span>
                </h2>
            </div>
            <div className="mt-14 grid gap-6 lg:mt-[4.5rem] lg:grid-cols-3 lg:gap-7">
                {stories.slice(0, expanded ? stories.length : 3).map(({name, message}, index) => <figure key={index} className="customer-story">
                    <span aria-hidden="true" className="story-quote">“</span>
                    <blockquote className="relative flex-1 break-words text-[1.125rem] font-medium leading-[1.72] tracking-[-.012em] sm:text-xl">{message}</blockquote>
                    <figcaption className="relative mt-8 flex items-center gap-3.5 border-t border-current/15 pt-6 font-display text-[1.05rem] font-extrabold">
                        <span className="story-initials" aria-hidden="true">{name.split(/\s+/).slice(0,2).map(part => part[0]).join("").toUpperCase()}</span>
                        <span className="min-w-0 break-words">{name}</span>
                    </figcaption>
                </figure>)}
            </div>
            {stories.length > 3 && <div className="mt-10 text-center">
                <button data-action={expanded ? "reviews_less" : "reviews_more"} onClick={() => setExpanded(!expanded)} aria-expanded={expanded} className="rounded-full border border-teal-700 px-6 py-3 text-sm font-bold text-teal-800 hover:bg-white">
                    {expanded ? (hi ? "कम दिखाएँ" : "Show fewer stories") : (hi ? "और पढ़ें" : "Read more stories")}
                </button>
            </div>}
        </div>
    </section>;
}

export function FeedbackForm() {
    const [token] = useState(() => window.location.hash.slice(1));
    const [error, setError] = useState("");
    const [sent, setSent] = useState(false);
    const [busy, setBusy] = useState(false);
    async function send(event) {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        setBusy(true);
        setError("");
        try {
            const response = await fetch(API + "/api/records/feedback", {
                method: "POST", headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ token, name: form.get("name"), message: form.get("message"), consent: form.has("consent") })
            });
            const result = await response.json();
            if (!response.ok) throw new Error(result.message);
            window.history.replaceState({}, "", "/feedback");
            track("form_submit", { form_name: "feedback" });
            setSent(true);
        } catch (err) { track("form_error", { form_name: "feedback" }); setError(err.message || "Please try again."); }
        finally { setBusy(false); }
    }
    const field = "mt-2 w-full rounded-xl border border-slate-300 px-4 py-3 text-base font-normal";
    return <main className="min-h-screen bg-[#eff6f6] px-4 py-12 text-[#17365d]">
        <div className="mx-auto max-w-lg rounded-3xl border border-teal-100 bg-white p-7 shadow-sm sm:p-10">
            <a href="/" className="text-xl font-extrabold">PAN<span className="text-teal-700">Khojo</span></a>
            {sent ? <div role="status" className="mt-9"><CheckCircle2 className="text-teal-700" size={40} /><h1 className="my-5 text-3xl font-bold">Thank you for your feedback.</h1><a href="/" className="underline">Back to PANKhojo</a></div>
            : !/^[A-Za-z0-9_-]{43}$/.test(token) ? <p className="mt-6">Open the private feedback link from your completion email.</p>
            : <form data-form="feedback" onSubmit={send} className="mt-8 space-y-5">
                <h1 className="text-3xl font-extrabold">How was your experience?</h1>
                <p className="text-sm leading-6 text-slate-600">Please leave out PAN, Aadhaar, payment references and contact details.</p>
                <label className="block text-sm font-bold">Display name<input name="name" required maxLength={60} placeholder="First name or initials" className={field} /></label>
                <label className="block text-sm font-bold">Your feedback<textarea name="message" required rows={5} minLength={5} maxLength={500} className={field} /></label>
                <label className="flex items-start gap-3 text-sm leading-6"><input type="checkbox" name="consent" className="mt-1 h-4 w-4 shrink-0 accent-teal-700" />PANKhojo may publish this display name and feedback on its homepage. Leave unchecked to keep my feedback private.</label>
                {error && <p role="alert" className="text-sm text-rose-800">{error}</p>}
                <button className="w-full rounded-xl bg-[#17365d] py-3 font-bold text-white" disabled={busy}>{busy ? "Sending…" : "Send feedback"}</button>
            </form>}
        </div>
    </main>;
}
