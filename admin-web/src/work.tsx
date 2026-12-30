import { useState, useRef, useEffect } from "react";
import { useSearchParams, Link } from "react-router-dom";
import {
  RefreshCw,
  Printer,
  Download,
  FileSpreadsheet,
  CalendarDays,
  Clock,
  CheckCheck,
  BriefcaseBusiness,
} from "lucide-react";
import { Button as B } from "./components/ui/button";
import {
  api,
  cache,
  Empty,
  Modal,
  name,
  notify,
  Options,
  Pages,
  params,
  save,
  t,
  useCatalog,
  useData,
  when,
  type Row,
} from "./api";
import { label } from "./admin";
import { ClerkHeading } from "./clerk";
import { ClerkIntake } from "./intake";
function states(): Record<string, string> {
  return {
    SUBMITTED: t("تم الإرسال", "Envoyée"),
    RECEIVED: t("تم الاستلام", "Reçue"),
    FORWARDED: t("تمت الإحالة", "Transmise"),
    PROCESSED: t("تمت المعالجة الإدارية", "Traitée"),
    CANCELLED: t("تم الإلغاء", "Annulée"),
  };
}
function Status({ v }: { v: string }) {
  return <span className={"pill " + v}>{states()[v]}</span>;
}
function today() {
  return new Date().toLocaleDateString("sv-SE", { timeZone: "Africa/Algiers" });
}
function Bars({ title, rows }: { title: string; rows: [string, number][] }) {
  const max = Math.max(1, ...rows.map((r) => r[1]));
  return (
    <section className="panel">
      <h3>{title}</h3>
      <div className="max-h-64 overflow-auto">
        {rows.map(([s, n], i) => (
          <div key={i} className="my-4">
            <div className="flex justify-between mb-2">
              <span>{s}</span>
              <b>{n}</b>
            </div>
            <div className="bg-slate-100 h-2 rounded-full">
              <div
                className={
                  "rounded-full h-2 " +
                  (i % 2 ? "bg-[#c6a15b]" : "bg-[#254565]")
                }
                style={{ width: (n / max) * 100 + "%" }}
              />
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
export function Overview() {
  const q = useData("statistics"),
    s = q.data,
    c = useCatalog(),
    recent = useData("requests?limit=6"),
    activity = useData("audit-logs?limit=5");
  if (!s) return <Empty query={q} />;
  const status = (k: string) =>
    s.status.find((x: Row) => x.status === k)?._count || 0;
  const sum = (k: string) =>
    s.departments.find((x: Row) => x.departmentId === k)?._count || 0;
  const metrics = [
    t("طلبات اليوم", "Aujourd’hui"),
    t("بانتظار الاستلام", "En attente"),
    t("تم الاستلام", "Reçues"),
    t("المحامون", "Avocats"),
  ];
  const values = [
    s.series[6].count,
    status("SUBMITTED"),
    status("RECEIVED"),
    s.admin?.[0],
  ];
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {metrics.map((k, i) => {
          const Icon = [CalendarDays, Clock, CheckCheck, BriefcaseBusiness][i];
          return (
            <div key={i} className="panel">
              <div className="flex justify-between items-center">
                <p>{k}</p>
                <Icon color={["#203d59", "#d97706", "#16835d", "#af8848"][i]} />
              </div>
              <h1 className="mt-2">{values[i]}</h1>
            </div>
          );
        })}
      </div>
      {s.admin && (
        <section className="panel flex flex-wrap justify-between gap-4">
          {[
            t("محامون نشطون", "Avocats actifs"),
            t("أمناء الضبط", "Greffiers"),
            t("محاكم وفروع نشطة", "Tribunaux et annexes actifs"),
            t("أقسام", "Sections"),
          ].map((l, i) => (
            <span key={l}>
              {l} <b className="mx-3">{s.admin[i + 1]}</b>
            </span>
          ))}
        </section>
      )}
      <div className="grid gap-5 lg:grid-cols-2">
        <section className="panel">
          <h3>{t("طلبات آخر سبعة أيام", "Sept derniers jours")}</h3>
          <div className="flex gap-2 items-end justify-around h-48" dir="ltr">
            {s.series.map((x: Row) => (
              <div key={x.date} className="text-center flex-1">
                <b>{x.count}</b>
                <div
                  className="rounded-t-md mx-auto w-2/3 my-1"
                  style={{
                    height:
                      2 +
                      (120 * x.count) /
                        Math.max(1, ...s.series.map((i: Row) => i.count)),
                    background: x.date === today() ? "#c6a15b" : "#203d59",
                  }}
                />
                <small>{x.date.slice(5)}</small>
              </div>
            ))}
          </div>
        </section>
        <Bars
          title={t("حسب النوع", "Par type")}
          rows={c.types.map((v) => [
            name(v),
            s.types.find((x: Row) => x.typeId === v.id)
              ?._count || 0,
          ])}
        />
        <Bars
          title={label("court")}
          rows={c.courts.map((v) => [
            name(v),
            c.departments
              .filter((d) => d.courtId === v.id)
              .reduce((s, d) => s + sum(d.id), 0),
          ])}
        />

        <Bars
          title={t("الحالة الإدارية", "État administratif")}
          rows={Object.entries(states()).map(([k, v]) => [v, status(k)])}
        />
        <section className="panel">
          <h3>
            {t("آخر الطلبات", "Demandes récentes")}
          </h3>
          {recent.data?.items.map((x: Row) => (
            <Link
              to={"../requests?id=" + x.id}
              relative="path"
              key={x.id}
              className="flex flex-wrap justify-between py-2"
            >
              <b>{x.referenceNumber}</b>
              <Status v={x.status} />
            </Link>
          ))}
        </section>
      </div>
      <section className="panel">
          <h3>{t("آخر النشاطات", "Activité récente")}</h3>
          {activity.data?.items.map((x: Row) => (
            <div className="bar my-3" key={x.id}>
              <b>{name(x.actor)}</b>
              {x.action}
              <small>{when(x.createdAt)}</small>
            </div>
          ))}
        </section>
    </>
  );
}
function Detail({
  id,
  close,
  admin,
}: {
  id: string;
  close: () => void;
  admin: boolean;
}) {
  const q = useData("requests/" + id),
    x = q.data,
    p = useData("settings").data || {},
    [error, set] = useState(""),
    [busy, wait] = useState(false),
    [edit, mode] = useState(false);
  if (!x || q.isError)
    return (
      <Modal title="" close={close}>
        <Empty query={q} />
      </Modal>
    );
  const actions: Record<string, string[]> = {
    SUBMITTED: ["acknowledge", "cancel", "remark"],
    RECEIVED: ["forward", "process", "remark"],
    FORWARDED: ["process", "remark"],
  };
  async function act(action: string, data: Row = {}) {
    if (
      !confirm(
        t("تأكيد الإجراء الإداري؟", "Confirmer cette action administrative ?"),
      )
    )
      return;
    wait(true);
    try {
      await api(
        "requests/" + id + (edit ? "" : "/" + action),
        { version: x.version, ...data },
        edit ? "PATCH" : "POST",
      );
      cache.invalidateQueries();
      close();
      notify(t("تم الحفظ", "Enregistré"));
    } catch (e) {
      set(String(e));
    } finally {
      wait(false);
    }
  }
  return (
    <Modal title={x.referenceNumber} close={close}>
      <Status v={x.status} />
      {x.submittedById !== x.lawyerId && (
        <p className="mt-3">
          {t("سجّله أمين الضبط", "Saisie par le greffe")} ·{" "}
          {name(x.requestHistoryrequest[0]?.actor)}
          {!x.lawyerId && " · " + t("محامٍ دون حساب", "Avocat sans compte")}
        </p>
      )}
      <div className="fields">
        {[
          x.lawyerNameSnapshot,
          x.lawyerRegistrationSnapshot,
          name(x.department.court),
          name(x.type),
          x.caseNumber,
          x.concernedPersonName,
          x.hearingDate?.slice(0, 10),
          when(x.createdAt),
          x.reason,
          x.notes,
          x.externalCountry,
          x.externalBar,
        ].map(
          (v, i) =>
            v && (
              <div key={i} className="break-words">
                <p>
                  {
                    [
                      label("lawyer"),
                      label("registrationNumber"),
                      label("court"),
                      label("type"),
                      label("case"),
                      label("person"),
                      label("hearing"),
                      t("الإرسال", "Envoi"),
                      t("السبب", "Motif"),
                      t("ملاحظات", "Notes"),
                      t("البلد", "Pays"),
                      t("منظمة المحامين", "Barreau"),
                    ][i]
                  }
                </p>
                {v}
              </div>
            ),
        )}
      </div>
      {x.requestHistoryrequest.map((h: Row) => (
        <p
          key={h.id}
          className="border-s-2 border-amber-500 ps-3 mb-3 break-words"
        >
          {when(h.createdAt)} · {name(h.actor)} · {states()[h.newStatus]}{" "}
          {h.remark} {h.changeReason}
        </p>
      ))}
      {x.requestRevisionrequest.map((v: Row) => (
        <details key={v.id}>
          <summary>
            {when(v.createdAt)} · {name(v.modifiedBy)} · {v.modificationReason}
          </summary>
          {[
            "caseNumber",
            "concernedPersonName",
            "notes",
            "reason",
            "hearingDate",
            "typeId",
            "departmentId",
          ].map(
            (k) =>
              v.previousValues[k] !== v.newValues[k] && (
                <p key={k}>
                  {k} · {v.previousValues[k]} → {v.newValues[k]}
                </p>
              ),
          )}
        </details>
      ))}
      <p className="my-4">
        {t(
          "الاستلام الإداري لا يعني القبول القضائي",
          "La réception administrative ne vaut pas acceptation judiciaire.",
        )}
      </p>
      {admin && x.status !== "CANCELLED" && (
        <B variant="outline" onClick={() => mode(!edit)}>
          {edit ? "×" : t("تصحيح", "Rectifier")}
        </B>
      )}
      {edit ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const f = Object.fromEntries(new FormData(e.currentTarget));
            act("", {
              ...f,
              departmentId: x.departmentId,
              typeId: x.typeId,
              hearingDate: f.hearingDate || null,
            });
          }}
        >
          <div className="fields">
            {[
              "caseNumber",
              "concernedPersonName",
              "hearingDate",
              "reason",
              "notes",
              "changeReason",
            ].map((k, i) => (
              <label key={k}>
                {
                  [
                    label("case"),
                    label("person"),
                    label("hearing"),
                    t("السبب", "Motif"),
                    t("ملاحظات", "Notes"),
                    t("سبب التصحيح", "Justification"),
                  ][i]
                }
                <input
                  type={i === 2 ? "date" : "text"}
                  required={i < 2 || i === 5}
                  name={k}
                  defaultValue={i === 2 ? x[k]?.slice(0, 10) : x[k]}
                />
              </label>
            ))}
          </div>
          <B disabled={busy}>{t("حفظ", "Enregistrer")}</B>
        </form>
      ) : (
        <div className="bar mt-3">
          {actions[x.status]
            ?.filter((a) => admin || p[a])
            .map((a) => (
              <B
                disabled={busy}
                key={a}
                onClick={() => {
                  if (a === "remark" || a === "cancel") {
                    const value = prompt(
                      a === "cancel"
                        ? t("سبب الإلغاء", "Motif d’annulation")
                        : label("remark"),
                    );
                    if (!value) return;
                    act(
                      a,
                      a === "cancel"
                        ? { changeReason: value }
                        : {
                            remark: value,
                            visible:
                              p.shareRemarks &&
                              confirm(
                                t(
                                  "مشاركة مع المحامي؟",
                                  "Partager avec l’avocat ?",
                                ),
                              ),
                          },
                    );
                  } else act(a);
                }}
              >
                {a === "cancel" ? t("إلغاء", "Annuler") : label(a)}
              </B>
            ))}
        </div>
      )}
      <p className="error">{error}</p>
    </Modal>
  );
}
export function Requests({
  daily = false,
  reports = false,
}: {
  daily?: boolean;
  reports?: boolean;
}) {
  const printFrame = useRef<HTMLIFrameElement>(null);
  const [search] = useSearchParams(),
    [id, open] = useState(search.get("id")),
    [page, set] = useState(1),
    [ids, select] = useState<string[]>([]),
    [all, every] = useState(false),
    [busy, wait] = useState(false),
    [pdf, preview] = useState("");
  const admin = location.pathname.startsWith("/admin"),
    c = useCatalog(),
    hearingDay = useData("requests/intake-status", daily),
    [filter, change] = useState<Row>({
      by: "submission",
      lawyerId: search.get("lawyerId"),
      courtId: search.get("courtId"),
      status: search.get("status"),
      ...(reports && { from: today(), to: today() }),
    });
  const tomorrow = hearingDay.data?.targetDate as string | undefined;
  const effectiveFilter = daily
    ? { ...filter, by: "hearing", from: tomorrow, to: tomorrow }
    : filter;
  const q = useData("requests?" + params({ ...effectiveFilter, page }), !daily || !!tomorrow),
    rows: Row[] = q.isError ? [] : q.data?.items || [],
    history = useData("reports", reports);
  useEffect(() => {
    if (!daily) return;
    const timer = window.setInterval(() => hearingDay.refetch(), 60000);
    return () => window.clearInterval(timer);
  }, [daily, hearingDay.refetch]);
  const clerkPolicy = useData("settings", !admin);
  const selectedCourt = filter.courtId || (c.courts.length === 1 ? c.courts[0].id : "");
  const intake = useData("requests/intake-status?courtId=" + selectedCourt, !admin && !!selectedCourt);
  function update(x: Row) {
    set(1);
    select([]);
    every(false);
    change({ ...filter, ...x });
  }
  async function generate(format: string) {
    wait(true);
    try {
      const result = await api("reports/" + format, {
        ...Object.fromEntries(new URLSearchParams(params(effectiveFilter))),
        lang: document.documentElement.lang,
        ids: all || !ids.length ? undefined : ids,
      });
      if (format === "preview") preview(URL.createObjectURL(result));
      else
        save(
          result,
          "Mahami-" + (daily ? tomorrow : today()) + (format === "excel" ? ".xlsx" : ".pdf"),
        );
      cache.invalidateQueries({ queryKey: ["reports"] });
    } catch (e) {
      notify(String(e));
    } finally {
      wait(false);
    }
  }
  async function receiveSelected() {
    if (!all && !ids.length) return;
    if (!confirm(t("استلام الطلبات المحددة؟", "Réceptionner les demandes sélectionnées ?"))) return;
    wait(true);
    try {
      const result = await api("requests/bulk-acknowledge", all ? Object.fromEntries(new URLSearchParams(params(effectiveFilter))) : { ids }, "POST");
      notify(t(`تم استلام ${result.received} طلب`, `${result.received} demande(s) réceptionnée(s)`));
      select([]);
      every(false);
      cache.invalidateQueries();
    } catch (e) { notify(String(e)); }
    finally { wait(false); }
  }
  async function closeTomorrow() {
    if (!selectedCourt || !confirm(t("إغلاق استقبال طلبات الغد لهذه المحكمة؟", "Clôturer les demandes pour demain dans ce tribunal ?"))) return;
    wait(true);
    try {
      await api("requests/intake-close", { courtId: selectedCourt }, "POST");
      notify(t("أُغلق استقبال طلبات الغد", "Les demandes pour demain sont clôturées"));
      cache.invalidateQueries({ queryKey: ["requests/intake-status?courtId=" + selectedCourt] });
    } catch (e) { notify(String(e)); }
    finally { wait(false); }
  }
  return (
    <>
      {!admin && <ClerkHeading title={reports ? t("إعداد تقرير", "Préparer un rapport") : daily ? t("سجل اليوم", "Registre du jour") : t("سجل الطلبات", "Registre des demandes")}/>}
      <section className={admin ? "panel" : "panel clerk-register"}>
        {!admin && !reports && (
          <ClerkIntake
            catalog={c}
            onSaved={(key) => {
              update({
                q: "",
                lawyerId: null,
                status: "",
                courtId: "",
                typeId: "",
                ...(!daily && { by: "submission", from: "", to: "" }),
              });
              open(key);
            }}
          />
        )}
        {!admin && <h2>{t("تصفية السجل", "Filtrer le registre")}</h2>}
        {daily && <p className="mb-4 text-sm" aria-live="polite">
          {t("طلبات جلسات الغد", "Demandes pour les audiences de demain")} · <strong dir="ltr">{tomorrow || "…"}</strong>
        </p>}
        <div className="fields mt-0!">
          <label>
            {t("بحث", "Recherche")}
            <input
              type="search"
              value={filter.q || ""}
              placeholder={t(
                "المرجع، القضية، المحامي",
                "Référence, affaire, avocat",
              )}
              onChange={(e) => update({ q: e.target.value })}
            />
          </label>
          {!daily && <>
            <label>
              {t("التاريخ", "Date")}
              <select
                value={filter.by}
                onChange={(e) => update({ by: e.target.value })}
              >
                <option value="submission">{t("الإرسال", "Envoi")}</option>
                <option value="hearing">{label("hearing")}</option>
              </select>
            </label>
            {["from", "to"].map((k, i) => (
              <label key={k}>
                {i ? t("إلى", "Au") : t("من", "Du")}
                <input
                  type="date"
                  value={filter[k] || ""}
                  onChange={(e) => update({ [k]: e.target.value })}
                />
              </label>
            ))}
          </>}
          {["courtId", "typeId", "status"].map(
            (k, i) => (
              <label key={k}>
                {
                  [
                    label("court"),
                    label("type"),
                    t("الحالة", "État"),
                  ][i]
                }
                <select
                  value={filter[k] || ""}
                  onChange={(e) =>
                    update({
                      [k]: e.target.value,
                    })
                  }
                >
                  <option value="">{t("الكل", "Tous")}</option>
                  {i === 2 ? (
                    Object.entries(states()).map(([k, v]) => (
                      <option value={k} key={k}>
                        {v}
                      </option>
                    ))
                  ) : (
                    <Options
                      rows={
                        [
                          c.courts,
                          c.types,
                        ][i]
                      }
                    />
                  )}
                </select>
              </label>
            ),
          )}
        </div>
        <div className="bar clerk-toolbar">
          {!admin && !reports && clerkPolicy.data?.acknowledge && <B disabled={busy || (!all && !ids.length)} onClick={receiveSelected}><CheckCheck size={18}/>{t("استلام المحدد", "Réceptionner la sélection")}</B>}
          {!admin && !reports && <B variant="outline" disabled={busy || !selectedCourt || intake.data?.closed} onClick={closeTomorrow}>{intake.data?.closed ? t("طلبات الغد مغلقة", "Demandes de demain closes") : t("إغلاق طلبات الغد", "Clôturer les demandes de demain")}</B>}
          <B variant="outline" onClick={() => q.refetch()}>
            <RefreshCw />
            {t("تحديث", "Actualiser")}
          </B>
          <button
            onClick={() => {
              change(daily ? {} : { by: "submission" });
              select([]);
              every(false);
              set(1);
            }}
          >
            {t("مسح الفلاتر", "Effacer")}
          </button>
          {["preview", "pdf", "excel"].map((k, i) => (
            <B
              key={k}
              disabled={busy || !rows.length}
              variant={i ? "outline" : "default"}
              onClick={() => generate(k)}
            >
              {[<Printer />, <Download />, <FileSpreadsheet />][i]}
              {[t("معاينة وطباعة", "Aperçu et impression"), "PDF", "Excel"][i]}
            </B>
          ))}
        </div>
        {!admin && <h2 className="greffe-results">{t("الطلبات المطابقة", "Demandes correspondantes")}</h2>}
        <label className="check mt-5">
          <input
            type="checkbox"
            checked={all}
            onChange={() => {
              every(!all);
              select([]);
            }}
          />
          {t("تحديد كل النتائج", "Toutes les lignes")} ({q.data?.total || 0}) ·{" "}
          {t(admin ? "للتصدير" : "للاستلام أو التصدير", admin ? "À exporter" : "À réceptionner ou exporter")} {ids.length || q.data?.total || 0}
        </label>
        {!rows.length ? (
          <Empty query={q} />
        ) : (
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  {[
                    "",
                    label("number"),
                    label("reference"),
                    label("case"),
                    label("lawyer"),
                    label("person"),
                    label("type"),
                    label("court"),
                    label("hearing"),
                    t("الإرسال", "Envoi"),
                    t("الحالة", "État"),
                  ].map((k) => (
                    <th key={k}>{k}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((x, i) => (
                  <tr key={x.id}>
                    <td>
                      <input
                        aria-label={x.referenceNumber}
                        type="checkbox"
                        disabled={all}
                        checked={all || ids.includes(x.id)}
                        onChange={() =>
                          select(
                            ids.includes(x.id)
                              ? ids.filter((v) => v !== x.id)
                              : [...ids, x.id],
                          )
                        }
                      />
                    </td>
                    <td>{25 * (page - 1) + i + 1}</td>
                    <td>
                      <button onClick={() => open(x.id)}>
                        {x.referenceNumber}
                      </button>
                    </td>
                    {[
                      x.caseNumber,
                      x.lawyerNameSnapshot,
                      x.concernedPersonName,
                      name(x.type),
                      name(x.department.court),
                      x.hearingDate?.slice(0, 10) || "—",
                      when(x.createdAt),
                    ].map((s, i) => (
                      <td key={i}>{s}</td>
                    ))}
                    <td>
                      <Status v={x.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pages page={page} total={q.data?.total || 0} set={set} />
        {id && <Detail id={id} admin={admin} close={() => open(null)} />}
        {pdf && (
          <Modal
            title={t("معاينة وطباعة", "Aperçu et impression")}
            close={() => {
              URL.revokeObjectURL(pdf);
              preview("");
            }}
          >
            <div className="bar mb-4">
              <B onClick={() => {printFrame.current?.contentWindow?.focus(); printFrame.current?.contentWindow?.print();}}><Printer size={18}/>{t("طباعة السجل", "Imprimer le registre")}</B>
              <a className="inline-flex items-center gap-2 rounded-lg border px-4 py-2" href={pdf} target="_blank" rel="noopener noreferrer"><Printer size={18}/>{t("فتح التقرير للطباعة", "Ouvrir pour imprimer")}</a>
              <a className="inline-flex items-center gap-2 rounded-lg border px-4 py-2" href={pdf} download={"Mohami-registre-" + (daily ? tomorrow : today()) + ".html"}><Download size={18}/>{t("تنزيل التقرير", "Télécharger le rapport")}</a>
            </div>
            <p className="mb-3 text-sm">{t("إذا لم تظهر المعاينة، افتح التقرير للطباعة أو نزّله. استخدم زر طباعة السجل.", "Si l’aperçu ne s’affiche pas, ouvrez ou téléchargez le rapport, puis utilisez la commande Imprimer de votre navigateur.")}</p>
            <iframe ref={printFrame} title={t("معاينة التقرير", "Aperçu du registre")} src={pdf} width="100%" className="h-[70vh]" />
          </Modal>
        )}
      </section>
      {reports && (
        <section className="panel">
          <h3>{t("التقارير السابقة", "Rapports générés")}</h3>
          {history.data?.map((x: Row) => (
            <p key={x.id}>
              {x.reportReference} · {when(x.createdAt)} ·{" "}
              {x._count.reportBatchRequestreportBatch}
            </p>
          ))}
        </section>
      )}
    </>
  );
}
