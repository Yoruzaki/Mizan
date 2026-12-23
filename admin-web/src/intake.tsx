import { useState } from "react";
import { UserPlus } from "lucide-react";
import {
  api,
  cache,
  Modal,
  name,
  notify,
  Options,
  t,
  useData,
  type Row,
} from "./api";
import { Button } from "./components/ui/button";
import { label } from "./admin";

type Props = { catalog: Record<string, Row[]>; onSaved: (id: string) => void };
export function ClerkIntake(props: Props) {
  const policy = useData("settings");
  const [open, setOpen] = useState(false);
  if (!policy.data?.clerkIntake || !props.catalog.departments.length) return null;
  return (
    <div className="bar mb-5">
      <Button onClick={() => setOpen(true)}>
        <UserPlus />
        {t("تسجيل طلب لمحامٍ", "Saisir pour un avocat")}
      </Button>
      {open && <IntakeForm {...props} close={() => setOpen(false)} />}
    </div>
  );
}
function IntakeForm({
  catalog: c,
  close,
  onSaved,
}: Props & { close: () => void }) {
  const [external, mode] = useState(true);
  const [values, set] = useState<Record<string, string>>({});
  const [review, show] = useState<{ fullName: string; key: string }>();
  const [busy, wait] = useState(false);
  const [error, report] = useState("");
  const courts = c.courts.filter(
    (v) =>
      v.isActive &&
      c.provinces.some((p) => p.isActive && p.id === v.provinceId),
  );
  const departments = c.departments.filter(
    (v) => v.isActive && v.courtId === values.courtId,
  );
  const department = departments.find(v => v.code === "GENERAL-" + values.courtId) ?? (departments.length === 1 ? departments[0] : undefined);
  const types = c.types.filter(
    (v) =>
      v.isActive &&
      department?.departmentRequestTypedepartment.some(
        (a: Row) => a.typeId === v.id,
      ),
  );
  const type = types.find((v) => v.id === values.typeId);
  const cfg = type?.configuration ?? {};
  const fieldNames: Record<string, string> = {
    fullName: t("اسم المحامي الكامل", "Nom complet de l’avocat"),
    country: t("البلد", "Pays"),
    bar: t("منظمة المحامين", "Barreau"),
    registrationNumber: label("registrationNumber"),
    caseNumber: label("case"),
    concernedPersonName: label("person"),
    hearingDate: label("hearing"),
    reason: t("سبب التأجيل", "Motif du report"),
    notes: t("ملاحظات", "Notes"),
  };
  function field(k: string, required = false) {
    const long = k === "notes" || k === "reason";
    const props = {
      name: k,
      required,
      value: values[k] || "",
      maxLength: long ? 1500 : 160,
      onChange: (
        e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
      ) => set({ ...values, [k]: e.target.value }),
    };
    return (
      <label key={k}>
        {fieldNames[k]}
        {required ? " *" : ""}
        {long ? (
          <textarea {...props} />
        ) : (
          <input
            {...props}
            type={k === "hearingDate" ? "date" : "text"}
            pattern={k === "hearingDate" ? undefined : ".*\\S.*"}
          />
        )}
      </label>
    );
  }
  function select(k: string, rows: Row[], reset: Record<string, string> = {}) {
    return (
      <label>
        {label(k)} *
        <select
          required
          name={k + "Id"}
          value={values[k + "Id"] || ""}
          onChange={(e) =>
            set({ ...values, ...reset, [k + "Id"]: e.target.value })
          }
        >
          <option value="">—</option>
          <Options rows={rows} />
        </select>
      </label>
    );
  }
  const optional = (k: string) => values[k]?.trim() || undefined;
  async function submit() {
    wait(true);
    report("");
    const { typeId, caseNumber, concernedPersonName } = values;
    const departmentId = department?.id;
    if (!departmentId) { report(t("المحكمة غير متاحة", "Tribunal indisponible")); wait(false); return; }
    const registrationNumber = optional("registrationNumber");
    try {
      if (!review) {
        const fullName = external
          ? values.fullName.trim()
          : (
              await api("requests/intake/lookup", {
                departmentId,
                registrationNumber,
              })
            ).fullName;
        show({ fullName, key: crypto.randomUUID() });
        return;
      }
      const lawyer = external
        ? {
            kind: "external",
            fullName: review.fullName,
            country: optional("country"),
            bar: optional("bar"),
            registrationNumber,
          }
        : { kind: "registered", registrationNumber };
      const result = await api(
        "requests",
        {
          lawyer,
          departmentId,
          typeId,
          caseNumber,
          concernedPersonName,
          hearingDate: optional("hearingDate"),
          reason: optional("reason"),
          notes: optional("notes"),
        },
        "POST",
        true,
        review.key,
      );
      cache.invalidateQueries();
      close();
      onSaved(result.id);
      notify(
        t("تم تسجيل الطلب", "Demande enregistrée") +
          " · " +
          result.referenceNumber,
      );
    } catch (e) {
      report(e instanceof Error ? e.message : String(e));
    } finally {
      wait(false);
    }
  }
  return (
    <Modal
      close={() => {
        if (!busy) close();
      }}
      title={
        review
          ? t("مراجعة الطلب", "Vérifier la demande")
          : t("تسجيل طلب لمحامٍ", "Saisir pour un avocat")
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy) submit();
        }}
      >
        <fieldset disabled={busy}>
          {review ? (
            <div className="mb-4">
              <h3>{review.fullName}</h3>
              <p>
                {external
                  ? t("محامٍ دون حساب", "Avocat sans compte")
                  : t("حساب مسجل", "Compte enregistré")}
              </p>
              <p>
                {name(courts.find((v) => v.id === values.courtId))} ·{" "}
                {name(type)}
              </p>
              <dl className="fields">
                {Object.keys(fieldNames)
                  .filter((k) => k !== "fullName" && optional(k))
                  .map((k) => (
                    <div className="break-words" key={k}>
                      <dt className="text-slate-500">{fieldNames[k]}</dt>
                      <dd>{values[k]}</dd>
                    </div>
                  ))}
              </dl>
              <p>
                {t(
                  "سيُسجّل اسمك بصفتك أمين الضبط الذي أدخل الطلب.",
                  "Votre identité sera enregistrée en tant que greffier ayant saisi la demande.",
                )}
              </p>
            </div>
          ) : (
            <>
              <label>
                {label("lawyer")}
                <select
                  name="identity"
                  value={external ? "external" : "registered"}
                  onChange={(e) => {
                    mode(e.target.value === "external");
                    set({
                      ...values,
                      fullName: "",
                      registrationNumber: "",
                      country: "",
                      bar: "",
                    });
                    report("");
                  }}
                >
                  <option value="external">
                    {t("محامٍ دون حساب", "Avocat sans compte")}
                  </option>
                  <option value="registered">
                    {t("محامٍ مسجل", "Avocat enregistré")}
                  </option>
                </select>
              </label>
              <p className="mt-2">
                {external
                  ? t(
                      "تُحفظ البيانات مع الطلب فقط، دون إنشاء حساب.",
                      "Ces informations restent sur la demande. Aucun compte ne sera créé.",
                    )
                  : t(
                      "تحقق من اسم المحامي قبل تأكيد الطلب.",
                      "Vérifiez le nom de l’avocat avant de confirmer.",
                    )}
              </p>
              <div className="fields">
                {external && field("fullName", true)}
                {field("registrationNumber", !external)}
                {external && field("country")}
                {external && field("bar")}
              </div>
              <h3>{t("بيانات الطلب", "Détails de la demande")}</h3>
              <div className="fields">
                {select("court", courts, {
                  typeId: "",
                  reason: "",
                })}
                {select("type", types, { reason: "" })}
                {field("caseNumber", true)}
                {field("concernedPersonName", true)}
                {field(
                  "hearingDate",
                  department?.hearingRequired || cfg.requireHearing,
                )}
                {(cfg.reason || cfg.requireReason) &&
                  field("reason", cfg.requireReason)}
                {field("notes", cfg.requireNotes)}
              </div>
              {department?.deadline && (
                <p>
                  {label("deadline")} · {department.deadline}
                </p>
              )}
            </>
          )}
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          <div className="bar">
            <Button type="submit">
              {busy
                ? "…"
                : review
                  ? t("تأكيد التسجيل", "Confirmer la saisie")
                  : t("مراجعة الطلب", "Vérifier la demande")}
            </Button>
            {review && (
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  show(undefined);
                  report("");
                }}
              >
                {t("تعديل", "Modifier")}
              </Button>
            )}
          </div>
        </fieldset>
      </form>
    </Modal>
  );
}
