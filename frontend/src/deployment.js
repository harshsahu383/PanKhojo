// Keep the Vite client and Netlify rewrite in sync. A manual admin build uses
// the existing Render service even when no Netlify build variables are present.
export function deployment(env, mode) {
  const admin = mode === "admin" || env.VITE_APP_MODE === "admin";
  const configured = env.VITE_API_BASE_URL?.replace(/\/+$/, "") || "";
  const proxy = admin ? (configured || "https://pankhojo.onrender.com") : "";
  return { admin, proxy, api: proxy ? "" : configured };
}
