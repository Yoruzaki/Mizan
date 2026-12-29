import { useState } from "react";
import { AccessSheets } from "./access-sheets";
import { Link, useSearchParams } from "react-router-dom";
import { Plus, Pencil, KeyRound, Download, Trash2 } from "lucide-react";
import { Button as B } from "./components/ui/button";
import {
  useData,
  api,
  t,
  name,
  notify,
  cache,
  when,
  params,
  save,
  Pages,
  Empty,
  Modal,
  Options,
  useCatalog,
  type Row,
} from "./api";
const role: Record<string, string> = {
  lawyers: "LAWYER",
  admins: "ADMIN",
  clerks: "CLERK",
};
const labels: Record<string, string> = {
  firstName: "الاسم|Prénom",
  lastName: "اللقب|Nom",
  firstNameFr: "الاسم بالفرنسية|Prénom français",
  lastNameFr: "اللقب بالفرنسية|Nom français",
  username: "اسم المستخدم|Identifiant",
  registrationNumber: "المعرّف الداخلي|Référence interne",
  phone: "الهاتف|Téléphone",
  email: "البريد الإلكتروني|Courriel",
  code: "الرمز|Code",
  nameAr: "التسمية بالعربية|Nom arabe",
  nameFr: "التسمية بالفرنسية|Nom français",
  provinceId: "الولاية|Wilaya",
  courtId: "المحكمة|Tribunal",
  address: "العنوان|Adresse",
  deadline: "آخر وقت للإرسال|Heure limite",
  hearingRequired: "تاريخ الجلسة إلزامي|Audience obligatoire",
  requireHearing: "تاريخ الجلسة إلزامي|Audience obligatoire",
  reason: "إظهار السبب|Afficher le motif",
  requireReason: "السبب إلزامي|Motif obligatoire",
  requireNotes: "ملاحظات إلزامية|Notes obligatoires",
  isActive: "نشط|Actif",
  allowEdit: "السماح بالتعديل قبل الاستلام|Modification avant réception",
  allowCancel: "السماح بالإلغاء قبل الاستلام|Annulation avant réception",
  lawyerNextDayOnly: "طلبات المحامي للغد فقط|Demandes avocat pour demain uniquement",
  lawyerCutoff: "إغلاق استقبال طلبات الغد|Clôture des demandes pour demain",
  acknowledge: "استلام|Réception",
  clerkIntake: "تسجيل طلب نيابة عن محامٍ|Saisie pour un avocat",
  forward: "إحالة|Transmission",
  process: "معالجة|Traitement",
  remark: "تعليق|Observation",
  shareRemarks: "إظهار التعليقات للمحامي|Partager avec les avocats",
  maintenance: "وضع الصيانة|Maintenance",
  orgAr: "المؤسسة بالعربية|Organisme arabe",
  orgFr: "المؤسسة بالفرنسية|Organisme français",
  support: "الدعم|Assistance",
  appDownloadUrl: "رابط تنزيل تطبيق المحامي (HTTPS)|Lien de téléchargement de l’application avocat (HTTPS)",
  defaultProvince: "الولاية الافتراضية|Wilaya par défaut",
  retentionDays: "أيام الاحتفاظ للمراجعة|Durée de conservation (jours)",
  landscape: "عرض أفقي|Paysage",
  signature: "التوقيع|Signature",
  number: "الرقم|N°",
  reference: "المرجع|Référence",
  case: "القضية|Affaire",
  lawyer: "المحامي|Avocat",
  person: "الطرف|Personne",
  type: "النوع|Type",
  hearing: "الجلسة|Audience",
  court: "المحكمة|Tribunal",
  department: "القسم|Section",
  valid: "صالح|Valide",
  duplicate: "مكرر|Doublon",
  invalid: "غير صالح|Invalide",
  existing: "موجود|Existant",
};
export function label(k: string) {
  const [ar, fr] = (labels[k] || k).split("|");
  return t(ar, fr || ar);
}
function Fields({
  keys,
  x,
  set,
  c,
}: {
  keys: string;
  x: Row;
  set: (x: Row) => void;
  c: Record<string, Row[]>;
}) {
  return (
    <div className="fields">
      {keys.split(" ").map((k) => {
        const list = k === "courtId" ? c.courts : null;
        const change = (v: unknown) => set({ ...x, [k]: v });
        const required =
          "firstName lastName username registrationNumber code nameAr nameFr courtId orgAr orgFr"
            .split(" ")
            .includes(k);
        if (list)
          return (
            <label key={k}>
              {label(k)}
              <select
                required={required}
                value={x[k] || ""}
                onChange={(e) => change(e.target.value || null)}
              >
                <option value="">—</option>
                <Options rows={list} />
              </select>
            </label>
          );
        if (
          typeof x[k] === "boolean" ||
          [
            "hearingRequired",
            "requireHearing",
            "reason",
            "requireReason",
            "requireNotes",
          ].includes(k)
        )
          return (
            <label className="check" key={k}>
              <input
                type="checkbox"
                checked={!!x[k]}
                onChange={(e) => change(e.target.checked)}
              />
              {label(k)}
            </label>
          );
        return (
          <label key={k}>
            {label(k)}
            <input
              required={required}
              type={
                k === "appDownloadUrl" ? "url" : k === "email"
                  ? "email"
                  : k === "deadline" || k === "lawyerCutoff"
                    ? "time"
                    : k === "retentionDays"
                      ? "number"
                      : "text"
              }
              min={1}
              value={x[k] ?? ""}
              onChange={(e) =>
                change(
                  k === "retentionDays"
                    ? Number(e.target.value) || null
                    : e.target.value || null,
                )
              }
            />
          </label>
        );
      })}
    </div>
  );
}
function toggle(ids: string[], k: string) {
  return ids.includes(k) ? ids.filter((i) => i !== k) : [...ids, k];
}
const confirmAction = () =>
  confirm(t("هل تؤكد العملية؟", "Confirmer cette opération ?"));
const saved = () => {
  cache.invalidateQueries();
  notify(t("تم الحفظ", "Enregistré"));
};
export function Directory({ kind }: { kind: string }) {
  const c = useCatalog(),
    user = role[kind],
    law = kind === "lawyers",
    clerk = kind === "clerks",
    dept = kind === "departments",
    types = kind === "request-types",
    path = user ? "users" : kind;
  const [page, setPage] = useState(1),
    [q, search] = useState(""),
    [x, set] = useState<Row | null>(null),
    [ids, select] = useState<string[]>([]),
    [cred, show] = useState<Row>(),
    [deleting, setDeleting] = useState<Row>(),
    [invitations, setInvitations] = useState<Row[]>([]),
    [error, err] = useState(""),
    [busy, wait] = useState(false);
  const currentAccount = useData("auth/me", !!user);
  const query = useData(
    user ? "users?" + params({ page, q, role: user }) : path,
  );
  const rows: Row[] = user
    ? query.data?.items || []
    : (query.data || []).filter((v: Row) =>
        JSON.stringify(v).toLowerCase().includes(q.toLowerCase()),
      );
  const keys = user
    ? "username firstName lastName phone email " +
      (law ? "registrationNumber firstNameFr lastNameFr " : "") +
      "isActive"
    : "code nameAr nameFr isActive" +
      (dept
        ? " courtId deadline hearingRequired"
        : kind === "courts"
          ? " address"
          : types
            ? " reason requireReason requireNotes requireHearing"
            : "");
  async function deleteAccount() {
    if (!deleting || busy) return;
    wait(true);
    err("");
    try {
      await api("users/" + deleting.id, undefined, "DELETE");
      setDeleting(undefined);
      select([]);
      setPage(1);
      saved();
    } catch (error) {err(String(error));}
    finally {wait(false);}
  }
  function edit(r: Row = {}) {
    err("");
    set({
      isActive: true,
      ...r.profile,
      ...r.configuration,
      ...r,
      role: user,
      departmentIds:
        r.clerkAssignmentclerk?.map((v: Row) => v.departmentId) || [],
      typeIds:
        r.departmentRequestTypedepartment?.map((v: Row) => v.typeId) || [],
    });
  }
  async function commit(url: string, data: Row, method = "POST", identity = data) {
    if (!confirmAction()) return;
    wait(true);
    try {
      const response = await api(url, data, method);
      if (response.temporary) show({
        firstName: identity.firstName, lastName: identity.lastName, username: identity.username,
        registrationNumber: identity.registrationNumber ?? identity.profile?.registrationNumber,
        ...response,
      });
      set(null);
      select([]);
      saved();
    } catch (e) {
      if (x) err(String(e));
      else notify(String(e));
    } finally {
      wait(false);
    }
  }
  return (
    <section className="panel">
      <div className="bar">
        <input
          type="search"
          placeholder={t("بحث…", "Rechercher…")}
          value={q}
          onChange={(e) => {
            search(e.target.value);
            setPage(1);
            select([]);
          }}
        />
        {law && (
          <>
            <B
              variant="outline"
              onClick={() =>
                api("lawyers/excel?" + params({ q }))
                  .then((b) => save(b, "avocats.xlsx"))
                  .catch((e) => notify(e.message))
              }
            >
              <Download />
              Excel
            </B>
            <B variant="outline" disabled={busy} onClick={async () => {wait(true); try {setInvitations(await api("users/invitations",{all:true}));} catch(e){notify(String(e));} finally{wait(false);} }}>{t("دعوات جميع المحامين", "Invitations de tous les avocats")}</B><Link to="/admin/import">{t("إضافة محامين من Excel", "Ajouter des avocats depuis Excel")}</Link>
          </>
        )}
        {clerk && <B variant="outline" disabled={busy || !rows.length} onClick={async () => { if (!confirmAction()) return; wait(true); try { const all = await api("users?role=CLERK&limit=100"); if (all.total !== all.items.length) throw Error(t("عدد الحسابات يتجاوز الحد المتاح. تواصل مع الإدارة التقنية.", "Trop de comptes pour cette opération.")); const active = all.items.filter((u: Row) => u.isActive); if (!active.length) throw Error(t("لا توجد حسابات نشطة", "Aucun compte actif")); const result = await api("users/clerks/credentials", {ids: active.map((u: Row) => u.id)}); setInvitations(result); notify(t("تم إعداد رموز دخول جديدة؛ احفظ البطاقات الآن.", "Nouveaux codes préparés ; enregistrez les fiches maintenant.")); } catch(e) {notify(String(e));} finally {wait(false);} }}>{t("إعداد بطاقات دخول لكل الأمناء", "Préparer les accès de tous les greffiers")}</B>}
        {clerk && <a className="inline-flex items-center gap-2 rounded-lg border px-4 py-2" href="/guide-greffier.pdf" download><Download size={16}/>{t("تنزيل دليل أمناء الضبط PDF", "Télécharger le guide greffier PDF")}</a>}
        <B onClick={() => edit()}>
          <Plus />
          {t("إضافة", "Ajouter")}
        </B>
      </div>
      {ids.length > 0 && (
        <div className="bar mt-4">
          {ids.length}
          {law && <B variant="outline" disabled={busy} onClick={async () => {
            wait(true);
            try {setInvitations(await api("users/invitations",{ids}));}
            catch(error){notify(String(error));}
            finally {wait(false);}
          }}>{t("طباعة الدعوات", "Imprimer les invitations")}</B>}
          {[true, false].map((v) => (
            <B
              key={String(v)}
              disabled={busy}
              variant="outline"
              onClick={() => commit("users/bulk", { ids, isActive: v })}
            >
              {v ? t("تفعيل", "Activer") : t("تعطيل", "Désactiver")}
            </B>
          ))}
        </div>
      )}
      {!rows.length ? (
        <Empty query={query} />
      ) : (
        <div className="scroll">
          <table>
            <thead>
              <tr>
                {law && (
                  <th>
                    <input
                      type="checkbox"
                      aria-label="✓"
                      checked={rows.every((u) => ids.includes(u.id))}
                      onChange={() =>
                        select(
                          rows.every((u) => ids.includes(u.id))
                            ? []
                            : rows.map((x) => x.id),
                        )
                      }
                    />
                  </th>
                )}
                <th>{t("الاسم", "Nom")}</th>
                <th>{label(user ? "username" : "code")}</th>
                {law && <th>{label("registrationNumber")}</th>}
                {user && <th>{label("phone")}</th>}
                <th>{t("الحالة", "État")}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((u) => (
                <tr key={u.id}>
                  {law && (
                    <td>
                      <input
                        type="checkbox"
                        aria-label={name(u)}
                        checked={ids.includes(u.id)}
                        onChange={() => select(toggle(ids, u.id))}
                      />
                    </td>
                  )}
                  <td>
                    <b>{name(u)}</b>
                    {dept && (
                      <p>{name(c.courts.find((v) => v.id === u.courtId))}</p>
                    )}
                  </td>
                  <td>{u.username || u.code}</td>
                  {law && <td>{u.profile?.registrationNumber}</td>}
                  {user && <td>{u.phone || "—"}</td>}
                  <td>
                    <span
                      className={"pill " + (u.isActive ? "valid" : "invalid")}
                    >
                      {u.isActive ? label("isActive") : t("معطل", "Inactif")}
                    </span>
                  </td>
                  <td>
                    <div className="bar">
                      <button
                        aria-label={t("تعديل", "Modifier")}
                        onClick={() => edit(u)}
                      >
                        <Pencil />
                      </button>
                      {user && (
                        <>
                          <button
                            disabled={busy}
                            title={t(
                              "إعادة تعيين كلمة المرور",
                              "Réinitialiser",
                            )}
                            onClick={() =>
                              commit("users/" + u.id + "/reset", {}, "POST", u)
                            }
                          >
                            <KeyRound />
                          </button>
                          <button disabled={busy || currentAccount.data?.id === u.id} aria-label={t("حذف الحساب", "Supprimer le compte")} title={t("حذف الحساب", "Supprimer le compte")} className="text-red-700" onClick={() => {err(""); setDeleting(u);}}><Trash2 size={20}/></button>
                          <Link
                            to={
                              law
                                ? "/admin/requests?lawyerId=" + u.id
                                : "/admin/audit?actorId=" + u.id
                            }
                          >
                            {t("السجل", "Historique")}
                          </Link>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {user && (
        <Pages page={page} total={query.data?.total || 0} set={setPage} />
      )}
      {x && (
        <Modal
          title={x.id ? name(x) : t("إضافة", "Ajouter")}
          close={() => set(null)}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              commit(
                path + (x.id ? "/" + x.id : ""),
                {
                  ...x,
                  ...(clerk && {departmentIds: c.departments.filter(d => c.departments.some(v => v.courtId === d.courtId && x.departmentIds.includes(v.id))).map(d => d.id)}),
                  ...(types && {
                    configuration: {
                      reason: x.reason,
                      requireReason: x.requireReason,
                      requireNotes: x.requireNotes,
                      requireHearing: x.requireHearing,
                    },
                  }),
                },
                x.id ? "PATCH" : "POST",
              );
            }}
          >
            {user && x.id && (
              <p>
                {t("تاريخ الإنشاء", "Création")} {when(x.createdAt)} ·{" "}
                {t("آخر دخول", "Dernier accès")} {when(x.lastLoginAt)}
              </p>
            )}
            <Fields keys={keys} x={x} set={set} c={c} />
            {clerk && <section className="assign-courts">
              <h3>{t("المحاكم والفروع المسندة", "Tribunaux et annexes affectés")}</h3>
              {c.courts.map(court => {
                const sections = c.departments.filter(d => d.courtId === court.id);
                const assigned = sections.filter(d => x.departmentIds.includes(d.id)).length;
                return <fieldset key={court.id}>
                  <label className="check"><input type="checkbox" disabled={!sections.length}

                    checked={assigned > 0}
                    onChange={e => {
                      const ids = new Set<string>(x.departmentIds);
                      sections.forEach(d => e.target.checked ? ids.add(d.id) : ids.delete(d.id));
                      set({...x, departmentIds: Array.from(ids)});
                    }}/>
                    {name(court)}
                  </label>
                </fieldset>;
              })}
            </section>}
            {dept && (
              <>
                <h3>
                  {t("أنواع الطلبات", "Types")}
                </h3>
                <div className="fields">
                  {c.types.map((v) => (
                    <label className="check" key={v.id}>
                      <input
                        type="checkbox"
                        checked={x.typeIds.includes(v.id)}
                        onChange={() =>
                          set({ ...x, typeIds: toggle(x.typeIds, v.id) })
                        }
                      />
                      {name(v)}
                    </label>
                  ))}
                </div>
              </>
            )}
            <p className="error">{error}</p>
            <B disabled={busy}>{t("حفظ", "Enregistrer")}</B>
          </form>
        </Modal>
      )}
      {invitations.length > 0 && <Modal title={clerk ? t("بطاقات أمناء الضبط", "Fiches des greffiers") : t("دعوات المحامين", "Invitations des avocats")} close={()=>setInvitations([])}>
        <p className="mb-4">{t("تتضمن البطاقات رمز الدخول الأول عندما يكون متاحاً وصالحاً. من غيّر كلمة مروره يستخدم كلمته الحالية.", "Les fiches incluent le code initial lorsqu’il est disponible et valide. Les avocats ayant changé leur mot de passe utilisent leur mot de passe actuel.")}</p>
        <AccessSheets entries={invitations} clerk={clerk}/>
      </Modal>}
      {deleting && <Modal title={t("حذف الحساب", "Supprimer le compte")} close={() => {if (!busy) setDeleting(undefined);}}>
        <p className="mb-4"><strong>{name(deleting)}</strong> · {deleting.username}</p>
        <p>{t("سيُحذف الحساب من قوائم المستخدمين وينتهي الوصول من جميع الأجهزة. تُحتفظ بالطلبات والسجل لأغراض التتبع.", "Le compte sera retiré des listes et son accès sera révoqué sur tous les appareils. Les demandes et l’historique sont conservés pour la traçabilité.")}</p>
        <p className="mt-3">{t("يبقى اسم المستخدم والمعرّف الداخلي محجوزين لهذا الحساب.", "L’identifiant et la référence interne restent réservés à ce compte.")}</p>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="bar mt-6">
          <B type="button" variant="outline" disabled={busy} onClick={() => setDeleting(undefined)}>{t("رجوع", "Retour")}</B>
          <B type="button" className="bg-red-700 hover:bg-red-800" disabled={busy} onClick={deleteAccount}>{t("تأكيد الحذف", "Confirmer la suppression")}</B>
        </div>
      </Modal>}
      {cred && (
        <Modal
          title={t("تظهر مرة واحدة فقط", "Affichage unique")}
          close={() => show(undefined)}
        >
          <p>{t("كلمة مرور مؤقتة", "Mot de passe temporaire")}</p>
          <code dir="ltr">{cred.temporary}</code>
          {(law || clerk) && <AccessSheets entries={[cred]} clerk={clerk} />}
          {cred.otp && <p className="break-all">TOTP · {cred.otp}</p>}
        </Modal>
      )}
    </section>
  );
}
export function Audit() {
  const [q] = useSearchParams(),
    [page, set] = useState(1),
    a = useData("audit-logs?" + params({ page, actorId: q.get("actorId") }));
  return (
    <section className="panel">
      {a.data?.items.length ? (
        <div className="scroll">
          <table>
            <thead>
              <tr>
                {[
                  t("التاريخ", "Date"),
                  t("الحساب", "Compte"),
                  t("الإجراء", "Action"),
                  t("المعرف", "Identifiant"),
                ].map((s) => (
                  <th key={s}>{s}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {a.data.items.map((x: Row) => (
                <tr key={x.id}>
                  <td>{when(x.createdAt)}</td>
                  <td>{name(x.actor)}</td>
                  <td>
                    {x.action} · {x.entityType}
                  </td>
                  <td>{x.entityId || x.requestCorrelationId}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty query={a} />
      )}
      <Pages page={page} set={set} total={a.data?.total || 0} />
    </section>
  );
}
function AndroidRelease() {
  const q = useData("settings/android-release");
  const [draft, set] = useState<Row>(), [busy, wait] = useState(false);
  if (!q.data) return <Empty query={q}/>;
  const value = draft || {build: 3, version: "1.2.0", url: "https://mohami40.com/downloads/Mizan-Pilot.apk", notesAr: "", notesFr: "", ...q.data};
  return <form className="panel" onSubmit={async event => {
    event.preventDefault();
    if (!confirmAction()) return;
    wait(true);
    try {await api("settings/android-release",value,"PATCH"); set(undefined); await q.refetch(); notify(t("تم حفظ تحديث أندرويد", "Mise à jour Android enregistrée"));}
    catch(error) {notify(String(error));} finally {wait(false);}
  }}>
    <h3>{t("تحديث تطبيق أندرويد", "Mises à jour Android")}</h3>
    <p>{t("انشر ملف APK على الخادم أولاً، ثم أدخل الإصدار ورقم البناء المطابقين. يظهر التنبيه عند فتح التطبيق أو العودة إليه.", "Publiez le fichier APK sur le serveur, puis indiquez sa version et son numéro de build exacts. L’application vérifie les mises à jour à l’ouverture et au retour.")}</p>
    <div className="fields">
      <label>{t("الإصدار", "Version")}<input required pattern="[0-9]+[.][0-9]+[.][0-9]+" value={value.version} onChange={e=>set({...value,version:e.target.value})}/></label>
      <label>{t("رقم البناء", "Numéro de build")}<input type="number" min={1} max={2100000000} required value={value.build} onChange={e=>set({...value,build:Number(e.target.value)})}/></label>
      <label>{t("رابط تنزيل APK", "Lien de téléchargement APK")}<input type="url" required value={value.url} onChange={e=>set({...value,url:e.target.value})}/></label>
      <label>{t("الجديد بالعربية", "Nouveautés en arabe")}<textarea maxLength={1500} value={value.notesAr} onChange={e=>set({...value,notesAr:e.target.value})}/></label>
      <label>{t("الجديد بالفرنسية", "Nouveautés en français")}<textarea maxLength={1500} value={value.notesFr} onChange={e=>set({...value,notesFr:e.target.value})}/></label>
    </div>
    <label className="check mb-4"><input type="checkbox" checked={value.enabled} onChange={e=>set({...value,enabled:e.target.checked})}/>{t("إعلان هذا التحديث", "Annoncer cette mise à jour")}</label>
    <B disabled={busy}>{t("حفظ التحديث", "Enregistrer la mise à jour")}</B>
  </form>;
}
export function Configuration() {
  const c = useCatalog(),
    s = useData("settings"),
    [draft, set] = useState<Row>(),
    x = draft || s.data;
  if (!x) return <Empty query={s} />;
  return (
    <>
      <form
        className="panel"
        onSubmit={async (e) => {
          e.preventDefault();
          if (confirmAction())
            try {
              await api("settings", x, "PATCH");
              saved();
            } catch (e) {
              notify(String(e));
            }
        }}
      >
        <h3>{t("المؤسسة والسياسات", "Institution et règles")}</h3>
        <Fields
          keys="orgAr orgFr support appDownloadUrl retentionDays maintenance allowCancel allowEdit lawyerNextDayOnly lawyerCutoff"
          x={x}
          set={set}
          c={c}
        />
        <h3>{t("صلاحيات أمانة الضبط", "Droits du greffe")}</h3>
        <Fields
          keys="clerkIntake acknowledge forward process remark shareRemarks"
          x={x}
          set={set}
          c={c}
        />
        <h3>PDF</h3>
        <input
          type="file"
          accept="image/png,image/jpeg"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) {
              if (f.size > 70000) return notify("70 KB max");
              const reader = new FileReader();
              reader.onload = () => set({ ...x, logo: reader.result });
              reader.readAsDataURL(f);
            }
          }}
        />
        {x.logo && (
          <button type="button" onClick={() => set({ ...x, logo: null })}>
            <img width="56" src={x.logo} />×
          </button>
        )}
        <Fields keys="signature landscape" x={x} set={set} c={c} />
        <div className="fields">
          {"number reference case lawyer person type court hearing remark"
            .split(" ")
            .map((k) => (
              <label key={k} className="check">
                <input
                  type="checkbox"
                  checked={x.columns.includes(k)}
                  onChange={() => set({ ...x, columns: toggle(x.columns, k) })}
                />
                {label(k)}
              </label>
            ))}
        </div>
        <B>{t("حفظ", "Enregistrer")}</B>
      </form>
      <AndroidRelease />
      <form
        className="panel"
        onSubmit={async (e) => {
          e.preventDefault();
          if (confirmAction())
            try {
              await api(
                "settings/announcement",
                Object.fromEntries(new FormData(e.currentTarget)),
              );
              saved();
            } catch (e) {
              notify(String(e));
            }
        }}
      >
        <h3>{t("إعلان للجميع", "Annonce générale")}</h3>
        <div className="fields">
          <input required placeholder="العربية" name="ar" />
          <input required placeholder="Français" name="fr" />
        </div>
        <B>{t("إرسال", "Envoyer")}</B>
      </form>
    </>
  );
}
export function Imports() {
  const url = "lawyers/import",
    history = useData(url),
    [file, pick] = useState<File>(),
    [credentials, setCredentials] = useState<Row[]>([]),
    [preview, set] = useState<Row>(),
    [map, remap] = useState<Row>({}),
    [skip, policy] = useState(false),
    [busy, wait] = useState(false);
  async function send(commit = false) {
    if (!file || (commit && !confirmAction())) return;
    const data = new FormData();
    data.append("file", file);
    data.append("mapping", JSON.stringify(map));
    if (commit) {
      data.append("confirm", preview!.digest);
      data.append("policy", skip ? "skip" : "abort");
    }
    wait(true);
    try {
      const result = await api(url, data);
      if (commit) {
        setCredentials(result.credentials);
        pick(undefined);
        set(undefined);
        saved();
      } else set(result);
    } catch (e) {
      notify(String(e));
    } finally {
      wait(false);
    }
  }
  return (
    <>
      <div className="panel">
        <div className="bar mb-5">
          {t("تحميل نموذج", "Modèle")}
          {["xlsx", "csv"].map((f) => (
            <B
              key={f}
              variant="outline"
              onClick={() =>
                api(url + "/template?format=" + f).then((b) =>
                  save(b, "Mahami-avocats." + f),
                ).catch(e => notify(String(e)))
              }
            >
              {f === "xlsx" ? t("تحميل نموذج Excel","Télécharger le modèle Excel") : "CSV"}
            </B>
          ))}
        </div>
        <p>{t("أدخل بيانات محامٍ واحد في كل سطر، ثم ارفع الملف لمراجعته.","Remplissez une ligne par avocat, puis importez le fichier pour vérifier les données.")}</p>
        <input
          type="file"
          accept=".csv,.xlsx"
          onChange={(e) => {
            pick(e.target.files?.[0]);
            set(undefined);
            remap({});
          }}
        />
        <B className="mt-3" disabled={!file || busy} onClick={() => send()}>
          {t("تحقق ومعاينة", "Vérifier")}
        </B>
        {preview && (
          <>
            <div className="fields">
              {preview.fields.map((f: string) => (
                <label key={f}>
                  {f}
                  <select
                    value={map[f] || f}
                    onChange={(e) => {
                      remap({ ...map, [f]: e.target.value });
                      set({ ...preview, digest: null });
                    }}
                  >
                    <option value="">—</option>
                    {preview.columns.map((k: string) => (
                      <option key={k}>{k}</option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
            <div className="scroll">
              <table>
                <tbody>
                  {preview.preview.map((r: Row) => (
                    <tr key={r.row}>
                      <td>{r.row}</td>
                      <td>{r.username}</td>
                      <td>{r.registrationNumber}</td>
                      <td>{name(r)}</td>
                      <td>
                        <span className={"pill " + r.status}>
                          {label(r.status)}
                        </span>{" "}
                        {r.errors?.join(", ")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <label className="check">
              <input
                type="checkbox"
                checked={skip}
                onChange={() => policy(!skip)}
              />
              {t("تخطي المكرر وغير الصالح", "Ignorer les doublons et erreurs")}
            </label>
            <p>
              {t(
                "بعد التأكيد يمكنك طباعة بطاقة دخول لكل حساب جديد.",
                "Après confirmation, vous pourrez imprimer une fiche pour chaque nouveau compte.",
              )}
            </p>
            <B disabled={busy || !preview.digest} onClick={() => send(true)}>
              {busy ? "…" : t("تأكيد الاستيراد", "Confirmer")}
            </B>
          </>
        )}
      </div>
      {credentials.length > 0 && <Modal title={t("بطاقات دخول المحامين","Fiches d’accès des avocats")} close={() => setCredentials([])}>
        <p>{t("اطبع البطاقات قبل إغلاق هذه النافذة. تظهر كلمات المرور مرة واحدة.","Imprimez les fiches avant de fermer cette fenêtre. Les mots de passe ne sont affichés qu’une fois.")}</p>
        <AccessSheets entries={credentials}/>
        <B variant="outline" onClick={() => save(new Blob([JSON.stringify(credentials)], {type:"application/json"}),"credentials.json")}>
          {t("تنزيل بيانات الدخول","Télécharger les identifiants")}
        </B>
      </Modal>}
      <section className="panel">
        <h3>{t("سجل الاستيراد", "Historique")}</h3>
        {history.data?.map((r: Row) => (
          <details key={r.id}>
            <summary>
              {when(r.createdAt)} · {r.originalFilename} · {r.successfulRecords}
              /{r.totalRecords}
            </summary>
            {(Array.isArray(r.report?.rows) ? r.report.rows : []).map((x: Row) => (
              <p key={x.row}>
                {x.row} · {label(x.status)} {x.errors?.join(", ")}
              </p>
            ))}
          </details>
        ))}
      </section>
    </>
  );
}
