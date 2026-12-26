import { useState } from "react";
import { Cookie } from "lucide-react";
import { read, save, useNeedsChoice } from "../cookies.js";
import { syncAnalytics } from "../analytics.js";

export default function CookiePreferences({ language, standalone = false }) {
  const [override, setOpen] = useState(null);
  const [rememberLanguage, setRememberLanguage] = useState(false);
  const [metrics, setMetrics] = useState(false);
  const needsChoice = useNeedsChoice();
  const open = override ?? needsChoice;
  const hindi = language === "hi";

  function choose(remember, allowAnalytics) {
    save("pk_choice", remember ? "language" : "essential");
    save("pk_analytics", allowAnalytics ? "yes" : "no");
    syncAnalytics();
    if (!remember) save("pk_lang", "", 0);
    else if (language) save("pk_lang", language);
    setOpen(false);
  }

  function openSettings() {
    setRememberLanguage(read("pk_choice") === "language");
    setMetrics(read("pk_analytics") === "yes");
    setOpen(true);
  }

  return <>
    <button data-cookie-settings type="button" className={standalone ? "mx-auto block py-4 text-xs text-slate-600 underline" : "w-fit text-left hover:text-white hover:underline"} onClick={openSettings} aria-expanded={open}>
      {hindi ? "कुकी सेटिंग्स" : "Cookie settings"}
    </button>
    {open && <aside data-cookie-settings aria-labelledby="cookie-title" className="fixed inset-x-3 bottom-3 z-50 mx-auto max-h-[85dvh] max-w-3xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 text-left text-sm leading-5 text-slate-700 shadow-[0_10px_50px_#10253e30] sm:bottom-5">
      <h2 id="cookie-title" className="flex items-center gap-2 text-base font-bold text-[#17365d]">
        <Cookie size={19} className="text-teal-700" aria-hidden="true" />
        {hindi ? "कुकी सेटिंग्स" : "Cookie preferences"}
      </h2>
      <p className="mt-2">{hindi
        ? "ज़रूरी कुकीज़ भुगतान की पुष्टि करती हैं और आपकी कुकी पसंद याद रखती हैं।"
        : "Essential cookies help confirm your payment and save your cookie choice."}{" "}
        <a className="font-semibold text-teal-800 underline" href="/privacy-policy">{hindi ? "गोपनीयता नीति" : "Privacy policy"}</a>
      </p>
      {language && <label className="mt-3 flex cursor-pointer items-start gap-3">
        <input type="checkbox" className="mt-1 size-4 shrink-0 accent-teal-700" checked={rememberLanguage} onChange={e => setRememberLanguage(e.target.checked)} />
        <span>{hindi ? "इस डिवाइस पर मेरी भाषा 180 दिनों तक याद रखें।" : "Remember my language on this device for 180 days."}</span>
      </label>}
      <label className="mt-3 flex cursor-pointer items-start gap-3">
        <input type="checkbox" className="mt-1 size-4 shrink-0 accent-teal-700" checked={metrics} onChange={e => setMetrics(e.target.checked)} />
        <span>{hindi ? "Google Analytics को पेज, क्लिक, वीडियो, फ़ॉर्म की प्रगति और खरीद की राशि मापने दें। फ़ॉर्म में भरी जानकारी साझा नहीं होती।" : "Allow Google Analytics to measure page views, clicks, video use, form progress and purchase amounts. Form entries stay private."}</span>
      </label>
      <div className="mt-4 flex flex-wrap gap-2 sm:justify-end">
        <button type="button" className="grow rounded-xl border border-slate-300 px-4 py-2.5 font-bold text-[#17365d] sm:grow-0" onClick={() => choose(false, false)}>{hindi ? "केवल ज़रूरी" : "Essential only"}</button>
        <button type="button" className="grow rounded-xl bg-[#17365d] px-4 py-2.5 font-bold text-white sm:grow-0" onClick={() => choose(language ? rememberLanguage : read("pk_choice") === "language", metrics)}>{hindi ? "पसंद सहेजें" : "Save preferences"}</button>
      </div>
    </aside>}
  </>;
}
