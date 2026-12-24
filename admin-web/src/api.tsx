import { QueryClient, useQuery } from "@tanstack/react-query";
import { useEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
export type Row = Record<string, any>;
export const cache = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, staleTime: 12000, refetchOnWindowFocus: true },
  },
});
export const t = (ar: string, fr: string) =>
  document.documentElement.lang === "ar" ? ar : fr;
export const name = (r?: Row) =>
  r?.[t("nameAr", "nameFr")] ||
  (r?.profile &&
    [r.profile[t("firstNameAr", "firstNameFr")], r.profile[t("lastNameAr", "lastNameFr")]]
      .filter(Boolean).join(" ")) ||
  [r?.firstName, r?.lastName].join(" ").trim() ||
  "—";
export const when = (s?: string) =>
  s
    ? new Date(s).toLocaleString(t("ar-DZ", "fr-FR"), {
        timeZone: "Africa/Algiers",
        dateStyle: "short",
        timeStyle: "short",
      })
    : "—";
export function language(l: string) {
  document.documentElement.lang = l;
  document.documentElement.dir = l === "ar" ? "rtl" : "ltr";
  localStorage.lang = l;
}
export function notify(message: string) {
  window.dispatchEvent(new CustomEvent("toast", { detail: message }));
}
let refreshing: Promise<Response> | undefined;
const headers = { "x-legal-client": "1" };
export async function api(
  path: string,
  body?: unknown,
  method = body ? "POST" : "GET",
  retry = true,
  idempotencyKey?: string,
): Promise<any> {
  const form = body instanceof FormData;
  const res = await fetch("/api/v1/" + path, {
    method,
    headers: form
      ? headers
      : {
          ...headers,
          "Content-Type": "application/json",
          ...(idempotencyKey && { "Idempotency-Key": idempotencyKey }),
        },
    body: form ? body : JSON.stringify(body),
    signal: AbortSignal.timeout(180000),
  });
  if (res.status === 401 && path !== "auth/login") {
    if (retry) {
      refreshing ??= fetch("/api/v1/auth/refresh", {
        method: "POST",
        headers,
      }).finally(() => (refreshing = undefined));
      if ((await refreshing).ok)
        return api(path, body, method, false, idempotencyKey);
    }
    window.dispatchEvent(new Event("expired"));
  }
  if (!res.ok) {
    const e = await res.json().catch(() => ({}));
    throw Error(
      (e[t("ar", "fr")] || t("فشل الاتصال", "Erreur de connexion")) +
        (e.fields?.length ? " · " + e.fields.join(", ") : ""),
    );
  }
  return res.headers.get("content-type")?.includes("json")
    ? res.json()
    : res.blob();
}
export function useData(path: string, enabled = true) {
  return useQuery({ queryKey: [path], queryFn: () => api(path), enabled });
}
export function save(blob: Blob, file: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = file;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
export function Modal({
  children,
  title,
  close,
}: {
  children: ReactNode;
  title: string;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog ref={ref} onCancel={close}>
      <div className="flex justify-between items-center mb-5">
        <h2>{title}</h2>
        <button aria-label={t("إغلاق", "Fermer")} onClick={close}>
          <X />
        </button>
      </div>
      {children}
    </dialog>
  );
}
export function Pages({
  page,
  total,
  set,
}: {
  page: number;
  total: number;
  set: (n: number) => void;
}) {
  return (
    <footer>
      <button disabled={page <= 1} onClick={() => set(page - 1)}>
        {t("السابق", "Précédent")}
      </button>
      <span>
        {page} / {Math.ceil(total / 25) || 1} · {total}
      </span>
      <button disabled={page * 25 >= total} onClick={() => set(page + 1)}>
        {t("التالي", "Suivant")}
      </button>
    </footer>
  );
}
export function Empty({ query }: { query: Row }) {
  return query.isPending ? (
    <div className="h-32 animate-pulse bg-slate-100 rounded-xl" />
  ) : (
    <p className="p-8 text-center">
      {query.error?.message || t("لا توجد نتائج", "Aucun résultat")}
    </p>
  );
}
export const params = (data: Row) =>
  new URLSearchParams(Object.entries(data).filter(([, v]) => !!v)).toString();
export function useCatalog() {
  const p = useData("provinces"),
    c = useData("courts"),
    d = useData("departments"),
    types = useData("request-types");
  return {
    provinces: p.data || [],
    courts: c.data || [],
    departments: d.data || [],
    types: types.data || [],
  } as Record<string, Row[]>;
}
export function Options({ rows }: { rows: Row[] }) {
  return rows.map((x) => (
    <option key={x.id} value={x.id}>
      {name(x)}
    </option>
  ));
}
