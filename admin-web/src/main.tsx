import React, { useState, useEffect } from "react";
import { createRoot } from "react-dom/client";
import {
  BrowserRouter,
  Routes,
  Route,
  NavLink,
  Navigate,
  useLocation,
} from "react-router-dom";
import { QueryClientProvider } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  Scale,
  LayoutDashboard,
  BriefcaseBusiness,
  Users,
  ShieldCheck,
  Landmark,
  Files,
  Tags,
  FileUp,
  ChartColumn,
  History,
  Settings,
  LogOut,
  Languages,
  Eye,
  EyeOff,
  KeyRound,
  Menu,
  ArrowLeft,
  CalendarDays,
  UserRound,
  LockKeyhole,
} from "lucide-react";
import { cache, api, language, t, name, notify, type Row, Modal } from "./api";
import { Button } from "./components/ui/button";
import { Directory, Imports, Configuration, Audit } from "./admin";
import { ClerkOverview, ClerkHeading } from "./clerk";
import { Overview, Requests } from "./work";
import "@fontsource-variable/cairo";
import "@fontsource-variable/inter";
import "./style.css";
language(localStorage.lang || "ar");
function Brand() {
  return (
    <div className="brand">
      <Scale size={37} strokeWidth={1.6} />
      <strong>{t("منصة المحامي", "Plateforme de l’avocat")}</strong>
    </div>
  );
}
function Password({
  done,
  forced = false,
}: {
  done: (u: Row) => void;
  forced?: boolean;
}) {
  return (
    <form
      className="grid gap-4"
      onSubmit={async (e) => {
        e.preventDefault();
        try {
          const form = e.currentTarget;
          done(
            await api(
              "auth/change-password",
              Object.fromEntries(new FormData(e.currentTarget)),
            ),
          );
          form.reset();
        } catch (e) {
          alert(String(e));
        }
      }}
    >
      {forced && (
        <p>
          {t(
            "تم تسجيل الدخول. أدخل كلمة المرور المؤقتة نفسها في الحقل الأول، ثم اختر كلمة مرور جديدة من 8 أحرف على الأقل.",
            "Connexion réussie. Saisissez à nouveau le mot de passe temporaire dans le premier champ, puis choisissez un nouveau mot de passe d’au moins 8 caractères.",
          )}
        </p>
      )}
      <label>
        {t("كلمة المرور الحالية", "Mot de passe actuel")}
        <input required type="password" name="current" />
      </label>
      <label>
        {t(
          "كلمة المرور الجديدة (8 أحرف على الأقل)",
          "Nouveau mot de passe (8 caractères minimum)",
        )}
        <input required minLength={8} type="password" name="next" />
      </label>
      <Button>{t("حفظ", "Enregistrer")}</Button>
    </form>
  );
}
function ClerkSettings({user, done, logout}: {user: Row; done: (u: Row) => void; logout: () => void}) {
  const [busy, setBusy] = useState(false);
  return <>
    <ClerkHeading title={t("إعدادات الحساب", "Paramètres du compte")}/>
    <div className="greffe-columns clerk-settings">
      <section className="panel"><h2>{t("المعلومات الشخصية", "Informations personnelles")}</h2>
        <div className="clerk-profile"><UserRound size={28}/><div><strong>{name(user)}</strong><p>{user.username}</p></div></div>
        <form className="grid gap-4" onSubmit={async e => {
          e.preventDefault();
          const f = Object.fromEntries(new FormData(e.currentTarget));
          setBusy(true);
          try {done(await api("users/me", {phone: String(f.phone).trim() || null, email: String(f.email).trim() || null}, "PATCH")); notify(t("تم حفظ المعلومات", "Profil enregistré"));}
          catch(error) {notify(String(error));} finally {setBusy(false);}
        }}>
          <label>{t("الهاتف", "Téléphone")}<input name="phone" type="tel" maxLength={40} defaultValue={user.phone || ""}/></label>
          <label>{t("البريد الإلكتروني", "E-mail")}<input name="email" type="email" defaultValue={user.email || ""}/></label>
          <Button disabled={busy}>{t("حفظ المعلومات", "Enregistrer le profil")}</Button>
        </form>
      </section>
      <section className="panel"><h2>{t("الأمان", "Sécurité")}</h2>
        <Password done={u => {done(u); notify(t("تم تغيير كلمة المرور", "Mot de passe modifié"));}}/>
        <div className="greffe-results"><Button variant="outline" onClick={logout}>{t("خروج من جميع الأجهزة", "Déconnexion globale")}</Button></div>
      </section>
    </div>
  </>;
}
function Login({ done }: { done: (u: Row) => void }) {
  const [trial, setTrial] = useState(false);
  useEffect(() => {
    let timeout: number | undefined;
    let active = true;
    api("auth/login-options")
      .then(({ demoAdminUntil }) => {
        const remaining = demoAdminUntil - Date.now();
        if (active && remaining > 0) {
          setTrial(true);
          timeout = window.setTimeout(() => setTrial(false), remaining);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
      window.clearTimeout(timeout);
    };
  }, []);
  const [show, toggle] = useState(false),
    [error, set] = useState("");
  const {
    register,
    watch,
    handleSubmit,
    formState: { isSubmitting },
  } = useForm({
    resolver: zodResolver(
      z.object({
        username: z.string().min(1),
        password: z.string().min(1),
        otp: z.string().optional(),
        remember: z.boolean(),
      }),
    ),
  });
  return (
    <form
      className="loginform"
      onSubmit={handleSubmit(async (b) => {
        try {
          done((await api("auth/login", b)).user);
        } catch (e) {
          set((e as Error).message);
        }
      })}
    >
      <h1>{t("تسجيل الدخول", "Connexion")}</h1>
      <p>
        {t(
          "أدخل بيانات حسابك للوصول إلى لوحة التحكم.",
          "Accédez à votre espace de gestion.",
        )}
      </p>
      <label>
        {t("اسم المستخدم", "Nom d’utilisateur")}
        <div className="inputIcon">
          <UserRound />
          <input
            required
            autoComplete="username"
            placeholder={t("أدخل اسم المستخدم", "Votre identifiant")}
            {...register("username")}
          />
        </div>
      </label>
      <label>
        {t("كلمة المرور", "Mot de passe")}
        <div className="inputIcon">
          <LockKeyhole />
          <input
            required
            autoComplete="current-password"
            placeholder={t("أدخل كلمة المرور", "Votre mot de passe")}
            type={show ? "text" : "password"}
            {...register("password")}
          />
          <button
            type="button"
            aria-label={t("إظهار أو إخفاء", "Afficher ou masquer")}
            onClick={() => toggle(!show)}
          >
            {show ? <EyeOff /> : <Eye />}
          </button>
        </div>
      </label>
      {trial &&
      ["", "admin"].includes(watch("username")?.trim().toLowerCase() || "") ? (
        <p>
          {t(
            "تجربة محلية · يمكن الدخول إلى حساب admin بكلمة المرور فقط",
            "Essai local · Mot de passe seul pour admin",
          )}
        </p>
      ) : (
        <label>
          {t("رمز التحقق", "Code de vérification")}{" "}
          <small>{t("للمسؤولين فقط", "Administrateurs uniquement")}</small>
          <div className="inputIcon">
            <ShieldCheck />
            <input
              inputMode="numeric"
              pattern="[0-9]{6}"
              autoComplete="one-time-code"
              placeholder="000000"
              {...register("otp")}
            />
          </div>
        </label>
      )}
      <label className="check">
        <input type="checkbox" {...register("remember")} />
        {t("تذكرني على هذا الجهاز", "Rester connecté")}
      </label>
      {error && <p role="alert">{error}</p>}
      <Button className="w-full py-3.5 text-base" disabled={isSubmitting}>
        {isSubmitting ? "…" : t("دخول", "Se connecter")}
        <ArrowLeft className="ltr:rotate-180" size={18} />
      </Button>
      <a href="/privacy/" target="_blank" rel="noopener noreferrer" className="block text-center text-sm underline">
        {t("سياسة الخصوصية", "Politique de confidentialité")}
      </a>
    </form>
  );
}
function App() {
  const [user, set] = useState<Row | null | undefined>(),
    [lang, update] = useState(document.documentElement.lang),
    [open, menu] = useState(false),
    [modal, setModal] = useState(false),
    [toast, msg] = useState("");
  const location = useLocation();
  function accept(u: Row) {
    language(u.lang);
    update(u.lang);
    set(u);
    setModal(false);
  }
  function exit() {
    cache.clear();
    set(null);
    setModal(false);
  }
  useEffect(() => {
    api("auth/me").then(accept).catch(exit);
    const show = (e: Event) => msg((e as CustomEvent).detail);
    window.addEventListener("toast", show);
    window.addEventListener("expired", exit);
    return () => {
      window.removeEventListener("toast", show);
      window.removeEventListener("expired", exit);
    };
  }, []);
  useEffect(() => {
    const timer = setTimeout(() => msg(""), 4000);
    return () => clearTimeout(timer);
  }, [toast]);
  const assignmentKey = (user?.clerkAssignmentclerk ?? []).map((a: Row) => a.departmentId).sort().join(",");
  useEffect(() => {
    if (user?.role !== "CLERK" || user.mustChangePassword) return;
    let active = true, checking = false;
    async function check() {
      if (checking || document.hidden) return;
      checking = true;
      try {
        const current = await api("auth/me");
        const key = current.clerkAssignmentclerk.map((a: Row) => a.departmentId).sort().join(",");
        if (active && key !== assignmentKey) {
          cache.clear();
          set(current);
        }
      } catch { /* Session expiration is handled by the API client. */ }
      finally { checking = false; }
    }
    const timer = window.setInterval(check, 15000);
    window.addEventListener("focus", check);
    return () => { active = false; window.clearInterval(timer); window.removeEventListener("focus", check); };
  }, [user?.id, user?.role, user?.mustChangePassword, assignmentKey]);
  const switcher = (
    <button
      className="lang"
      onClick={async () => {
        const l = lang === "ar" ? "fr" : "ar";
        if (user && !user.mustChangePassword)
          await api("users/me", { lang: l }, "PATCH");
        language(l);
        update(l);
      }}
    >
      <Languages size={18} />
      {t("Français", "العربية")}
    </button>
  );
  async function logout(all = false) {
    await api("auth/logout", { all });
    exit();
  }
  if (user === undefined) return <div className="loading" />;
  if (!user || user.mustChangePassword)
    return (
      <main className="welcome">
        <section className="art">
          <Brand />
          <div>
            <span> {t("ولاية خنشلة", "Wilaya de Khenchela")} </span>
            <h1>{t("منصة إدارة الطلبات", "Gestion des demandes")}</h1>
            <p>
              {t(
                "فضاء الإدارة وأمانة الضبط",
                "Espace administration et greffe",
              )}
            </p>
          </div>
          <img src="/court.svg" alt="" />
        </section>
        <section className="entry">
          {switcher}
          <div>
            {user ? (
              <>
                <Password forced done={accept} />
                <button onClick={() => logout()}>{t("خروج", "Quitter")}</button>
              </>
            ) : (
              <Login done={accept} />
            )}
          </div>
        </section>
      </main>
    );
  const admin = user.role === "ADMIN",
    root = admin ? "/admin" : "/clerk";
  const entries: [string, string, typeof Scale, React.ReactNode][] = [
    [
      "overview",
      t("نظرة عامة", "Vue générale"),
      LayoutDashboard,
      admin ? <Overview /> : <ClerkOverview />,
    ],
    ...(admin
      ? [
          ["lawyers", t("المحامون", "Avocats"), BriefcaseBusiness],
          ["clerks", t("أمناء الضبط", "Greffiers"), Users],
          ["admins", t("المسؤولون", "Administrateurs"), ShieldCheck],
          ["courts", t("المحاكم", "Tribunaux"), Landmark],
        ].map(
          ([k, l, i]) =>
            [
              k,
              l,
              i,
              <Directory key={String(k)} kind={String(k)} />,
            ] as (typeof entries)[number],
        )
      : [
          [
            "daily",
            t("طلبات اليوم", "Demandes du jour"),
            CalendarDays,
            <Requests daily />,
          ] as (typeof entries)[number],
        ]),
    ["requests", t("الطلبات", "Demandes"), Files, <Requests />],
    ...(admin
      ? ([
          [
            "request-types",
            t("أنواع الطلبات", "Types de demande"),
            Tags,
            <Directory kind="request-types" />,
          ],
          ["import", t("استيراد البيانات", "Importation"), FileUp, <Imports />],
          ["reports", t("التقارير", "Rapports"), ChartColumn, <Requests reports />],
        ] as typeof entries)
      : []),
    ...(admin
      ? ([
          ["audit", t("سجل النشاط", "Journal"), History, <Audit />],
          [
            "settings",
            t("الإعدادات", "Paramètres"),
            Settings,
            <Configuration />,
          ],
        ] as typeof entries)
      : [["settings", t("الإعدادات", "Paramètres"), Settings, <ClerkSettings user={user} done={accept} logout={() => logout(true)} />]] as typeof entries),
  ];
  return (
    <div className={admin ? "shell" : "shell clerk"}>
      {open && (
        <button className="shade" aria-label="×" onClick={() => menu(false)} />
      )}
      <aside className={open ? "open" : ""}>
        <Brand />
        <small>
          {admin ? t("الإدارة", "Administration") : t("أمانة الضبط", "Greffe")}
        </small>
        <nav>
          {entries.map(([k, l, I]) => (
            <NavLink onClick={() => menu(false)} key={k} to={root + "/" + k}>
              <I />
              {l}
            </NavLink>
          ))}
        </nav>
        <button onClick={() => logout()}>
          <LogOut />
          {t("تسجيل الخروج", "Déconnexion")}
        </button>
      </aside>
      <main>
        <header>
          <button className="hamb" onClick={() => menu(true)}>
            <Menu />
          </button>
          <h2>
            {entries.find((x) => location.pathname.endsWith("/" + x[0]))?.[1]}
          </h2>
          {switcher}
          {admin ? <button className="account" onClick={() => setModal(true)}>
            <KeyRound size={18} />
            {name(user)}
          </button> : <span className="clerk-account"><UserRound size={18}/>{name(user)}</span>}
        </header>
        <section className="content">
          <Routes key={assignmentKey}>
            {entries.map(([k, , , el]) => (
              <Route
                key={k}
                path={root + "/" + k}
                element={<React.Fragment key={k}>{el}</React.Fragment>}
              />
            ))}
            <Route
              path="*"
              element={<Navigate replace to={root + "/overview"} />}
            />
          </Routes>
        </section>
      </main>
      {modal && (
        <Modal title={name(user)} close={() => setModal(false)}>
          <Password done={accept} />
          <Button
            variant="outline"
            className="mt-6"
            onClick={() => logout(true)}
          >
            {t("خروج من جميع الأجهزة", "Déconnexion globale")}
          </Button>
        </Modal>
      )}
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={cache}>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </QueryClientProvider>,
);
