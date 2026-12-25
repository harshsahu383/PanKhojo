import { useRef, useState } from "react";
import { Play, Video } from "lucide-react";

export default function ProcessVideo({ language = "en" }) {
  const player = useRef(null);
  const [started, setStarted] = useState(false);
  const [failed, setFailed] = useState(false);
  const hindi = language === "hi";
  const title = hindi ? "PANKhojo कैसे काम करता है" : "How PANKhojo works";

  function play() {
    const video = player.current;
    setStarted(true);
    video.focus();
    video.play().catch(() => setStarted(false));
  }

  return (
    <figure className="mx-auto w-full max-w-2xl overflow-hidden rounded-2xl border border-[#DCE5EB] bg-white shadow-[0_18px_50px_rgba(23,54,93,.12)]">
      <div className="relative aspect-video bg-[#142E4A]">
        <video
          ref={player}
          className="h-full w-full"
          aria-label={title}
          controls={started}
          playsInline
          preload="none"
          poster="/pankhojo-demo.webp"
          src="/pankhojo-demo.mp4"
          onError={() => setFailed(true)}
          tabIndex={started ? 0 : -1}
        >
          <track kind="captions" src="/pankhojo-demo.en.vtt" srcLang="en" label="English" />
        </video>
        {failed ? (
          <p role="status" className="absolute inset-0 grid place-items-center bg-[#142E4A] p-6 text-center text-sm text-white">
            {hindi ? "वीडियो नहीं चल सका। नीचे दिए गए चरण पढ़ें।" : "The video couldn’t load. You can read the steps below."}
          </p>
        ) : !started && (
          <button
            type="button"
            onClick={play}
            aria-label={hindi ? "PANKhojo का वीडियो देखें" : "Play the PANKhojo walkthrough"}
            className="group absolute inset-0 grid place-items-center bg-[#0B2646]/20 transition hover:bg-[#0B2646]/10 focus-visible:outline-offset-[-4px]"
          >
            <span className="grid size-14 place-items-center rounded-full bg-[#087864] text-white shadow-xl ring-4 ring-white transition group-hover:scale-105 sm:size-17">
              <Play className="ml-1" size={26} fill="currentColor" aria-hidden="true" />
            </span>
          </button>
        )}
      </div>
      <figcaption className="flex items-center gap-2.5 px-4 py-4 text-sm font-bold text-[#17365D] sm:px-6 sm:text-base">
        <Video size={20} className="shrink-0 text-[#087864]" aria-hidden="true" />
        {title}
        <span className="ml-auto shrink-0 text-xs font-semibold text-slate-500">
          {hindi ? "अंग्रेज़ी" : "English"} · 1:26
        </span>
      </figcaption>
    </figure>
  );
}
