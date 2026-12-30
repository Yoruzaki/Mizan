import { Link } from "react-router-dom";
import { CalendarDays, CheckCheck, ChevronRight, Clock3, FolderOpen, Landmark } from "lucide-react";
import { Empty, name, t, useCatalog, useData, when, type Row } from "./api";

export function ClerkHeading({ title, children }: { title: string; children?: React.ReactNode }) {
  const date = new Intl.DateTimeFormat(document.documentElement.lang === "ar" ? "ar-DZ" : "fr-DZ", {
    dateStyle: "full", timeZone: "Africa/Algiers",
  }).format(new Date());
  return <section className="greffe-heading">
    <div><p><CalendarDays size={16} />{date}</p><h1>{title}</h1></div>
    {children}
  </section>;
}

export function ClerkOverview() {
  const stats = useData("statistics"), courts = useData("courts"), catalog = useCatalog();
  const recent = useData("requests?limit=6&status=RECEIVED");
  if (!stats.data || stats.error) return <Empty query={stats} />;
  const s = stats.data;
  const count = (status: string) => s.status.find((r: Row) => r.status === status)?._count ?? 0;
  const cards = [
    {label: t("طلبات اليوم", "Demandes du jour"), value: s.tomorrow?.reduce((total: number, row: Row) => total + row._count, 0) ?? 0, path: "daily", icon: CalendarDays},
    {label: t("بانتظار الاستلام", "À réceptionner"), value: count("SUBMITTED"), path: "requests?status=SUBMITTED", icon: Clock3},
    {label: t("الطلبات المستلمة", "Demandes reçues"), value: count("RECEIVED"), path: "requests?status=RECEIVED", icon: CheckCheck},
  ];
  return <>
    <ClerkHeading title={t("مكتب أمانة الضبط", "Bureau du greffe")}>
      <a href="/guide-greffier.pdf" download className="inline-flex items-center gap-2 rounded-lg border px-4 py-2">{t("تنزيل دليل الاستخدام PDF", "Télécharger le guide PDF")}</a>
      <Link className="greffe-action" to="/clerk/daily"><FolderOpen size={18}/>{t("فتح سجل اليوم", "Ouvrir le registre du jour")}</Link>
    </ClerkHeading>
    <div className="greffe-metrics">{cards.map(({label,value,path,icon:Icon}) =>
      <Link key={path} to={"/clerk/"+path}><Icon size={21}/><span>{label}</span><strong>{value}</strong><ChevronRight className="greffe-arrow" size={17}/></Link>
    )}</div>
    <div className="greffe-columns">
      <section className="panel"><h2>{t("المحاكم والفروع المسندة إليّ", "Mes tribunaux et annexes")}</h2>
        {courts.data?.length ? courts.data.map((court: Row) =>
          <Link className="greffe-line" key={court.id} to={"/clerk/requests?courtId="+court.id}>
            <Landmark/><div><strong>{name(court)}</strong><p>{t("عرض الطلبات", "Consulter les demandes")}</p></div><ChevronRight className="greffe-arrow"/>
          </Link>) : courts.isSuccess ? <p>{t("لم تُسند إليك محاكم بعد. تواصل مع المسؤول.", "Aucun tribunal affecté. Contactez votre administrateur.")}</p> : <Empty query={courts}/>}
      </section>
      <section className="panel"><h2>{t("طلبات جلسات الغد حسب النوع", "Demandes pour les audiences de demain par type")}</h2>
        {catalog.types.map(type=><div className="greffe-line" key={type.id}><span>{name(type)}</span><b>{s.tomorrow?.find((r: Row)=>r.typeId===type.id)?._count ?? 0}</b></div>)}
      </section>
    </div>
    <section className="panel"><h2>{t("آخر الطلبات المستلمة", "Dernières demandes reçues")}</h2>
      {recent.data?.items.length ? recent.data.items.map((r: Row) =>
        <Link key={r.id} className="greffe-line" to={"/clerk/requests?id="+r.id}><div><strong dir="ltr">{r.referenceNumber}</strong><p>{name(r.department.court)}</p></div><time>{when(r.createdAt)}</time><ChevronRight className="greffe-arrow"/></Link>
      ) : <Empty query={recent}/>}
    </section>
  </>;
}
