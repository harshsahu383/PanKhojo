import { useState } from "react";
import { Cookie } from "lucide-react";
import { save, useNeedsChoice } from "../cookies.js";

export default function CookiePreferences({ language }) {
  const [override, setOpen] = useState(null);
  const needsChoice = useNeedsChoice();
  const open = override ?? needsChoice;
  const hindi = language === "hi";

  function choose(remember) {
    save("pk_choice", remember ? "language" : "essential");
    if (!remember) save("pk_lang", "", 0);
    else if (language) save("pk_lang", language);
    setOpen(false);
  }

  return <>
    <button type="button" className="w-fit text-left hover:text-white hover:underline" onClick={() => setOpen(true)} aria-expanded={open}>
      {hindi ? "कुकी सेटिंग्स" : "Cookie settings"}
    </button>
    {open && <aside aria-labelledby="cookie-title" className="fixed inset-x-3 bottom-3 z-50 mx-auto max-w-3xl rounded-2xl border border-slate-200 bg-white p-5 text-left text-sm leading-5 text-slate-700 shadow-[0_10px_50px_#10253e30] sm:bottom-5">
      <h2 id="cookie-title" className="flex items-center gap-2 text-base font-bold text-[#17365d]">
        <Cookie size={19} className="text-teal-700" aria-hidden="true" />
        {hindi ? "क्या हम आपकी भाषा याद रखें?" : "Remember your language?"}
      </h2>
      <p className="mt-2">{hindi
        ? "ज़रूरी कुकीज़ भुगतान की पुष्टि करती हैं और आपकी कुकी पसंद याद रखती हैं। आपकी अनुमति से हम आपकी भाषा भी 180 दिनों तक याद रखेंगे।"
        : "Essential cookies help confirm your payment and save your cookie choice. With your permission, we’ll also remember your language on this device for 180 days."}{" "}
        <a className="font-semibold text-teal-800 underline" href="/privacy-policy">{hindi ? "गोपनीयता नीति" : "Privacy policy"}</a>
      </p>
      <div className="mt-4 flex flex-wrap gap-2 sm:justify-end">
        <button type="button" className="grow rounded-xl border border-slate-300 px-4 py-2.5 font-bold text-[#17365d] sm:grow-0" onClick={() => choose(false)}>{hindi ? "केवल ज़रूरी" : "Essential only"}</button>
        <button type="button" className="grow rounded-xl bg-[#17365d] px-4 py-2.5 font-bold text-white sm:grow-0" onClick={() => choose(true)}>{hindi ? "कुकीज़ स्वीकार करें" : "Accept cookies"}</button>
      </div>
    </aside>}
  </>;
}
