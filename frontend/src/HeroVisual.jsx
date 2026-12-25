import { CheckCircle2, ClipboardCheck, LockKeyhole, WalletCards } from "lucide-react";
import ProcessVideo from "./components/ProcessVideo.jsx";

const trustIcons = [ClipboardCheck, WalletCards, LockKeyhole];

export default function HeroVisual({ language, trust }) {
  return (
    <div className="contents lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:block">
      <ProcessVideo language={language} />
      <div className="order-last lg:mt-7">
        <div className="grid grid-cols-3 divide-x divide-[#E6EBEF]">
          {trustIcons.map((Icon, i) => (
            <div key={trust[i]} className="flex flex-col items-center gap-2 px-1 text-center">
              <Icon size={19} className="text-[#159B83]" aria-hidden="true" />
              <span className="text-[10px] font-semibold text-[#61758A] sm:text-xs">{trust[i]}</span>
            </div>
          ))}
        </div>
        <div className="mt-5 flex items-center justify-center gap-2 text-center text-[11px] font-medium text-slate-500">
          <CheckCircle2 size={14} className="shrink-0 text-[#159B83]" />
          {language === "hi" ? "स्वतंत्र निजी सेवा · सरकारी वेबसाइट नहीं" : "Independent private service · Not a government website"}
        </div>
      </div>
    </div>
  );
}
