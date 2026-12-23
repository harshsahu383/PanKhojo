import { useEffect, useState, useSyncExternalStore } from "react";

export function read(name) {
  try {
    return document.cookie.split("; ").find(item => item.startsWith(name + "="))?.split("=")[1];
  } catch { return undefined; }
}

export function save(name, value, days = 180) {
  try {
    const secure = location.protocol === "https:" ? "; Secure" : "";
    document.cookie = `${name}=${value}; Max-Age=${days * 86400}; Path=/; SameSite=Lax${secure}`;
  } catch { /* The current page remains usable without cookies. */ }
}

export function useLanguage() {
  const [selection, setLanguage] = useState(null);
  const saved = useSyncExternalStore(subscribe, savedLanguage, () => "en");
  const language = selection || saved;
  useEffect(() => { document.documentElement.lang = language === "hi" ? "hi" : "en-IN"; }, [language]);
  function changeLanguage(next) {
    setLanguage(next);
    if (read("pk_choice") === "language") save("pk_lang", next);
  }
  return [language, changeLanguage];
}

const subscribe = () => () => {};
const savedLanguage = () => read("pk_choice") === "language" && read("pk_lang") === "hi" ? "hi" : "en";
export const useNeedsChoice = () => useSyncExternalStore(subscribe,
  () => !["essential", "language"].includes(read("pk_choice")), () => false);
