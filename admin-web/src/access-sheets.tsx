import { useEffect, useRef, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { Printer } from "lucide-react";
import { Button } from "./components/ui/button";
import { api, name, notify, t, type Row } from "./api";

const sheetStyle = `

  *{box-sizing:border-box} body{margin:0;color:#14283f;font:12pt/1.6 Arial,sans-serif}
  article{break-after:page;page-break-after:always} article:last-child{break-after:auto;page-break-after:auto}
  header{border-block-end:2pt solid #bc9653;padding-block:5mm;display:flex;justify-content:space-between;align-items:center}
  header strong{font-size:15pt;line-height:1.2;max-width:55%} header span,small{color:#526578;font-size:10pt}
  h1{font-size:24pt;line-height:1.25;margin:14mm 0 3mm} h2{font-size:16pt;margin:2mm 0}
  section{margin:8mm 0;padding:6mm 8mm;border:1pt solid #b9c7d4;border-inline-start:4pt solid #b4914e;border-radius:3mm}
  code{display:block;direction:ltr;text-align:start;font: bold 16pt/1.6 monospace;overflow-wrap:anywhere}
  aside{display:flex;align-items:center;gap:6mm} aside img{width:43mm;height:43mm;flex-shrink:0} aside>div{min-width:0} header span{max-width:42%} h2,header span,p{overflow-wrap:anywhere} p{margin:2mm 0}
  .url{direction:ltr;unicode-bidi:isolate;font-size:9pt;overflow-wrap:anywhere}
  footer{border-block-start:1pt solid #cbd4db;margin-top:10mm;padding-top:4mm;color:#526578;font-size:10pt}
`;

export function AccessSheets({ entries }: { entries: Row[] }) {
  const [excluded, exclude] = useState<string[]>([]),
    [format, setFormat] = useState("A4"),
    [busy, setBusy] = useState(false);
  const [url, setUrl] = useState("");
  const qr = useRef<HTMLSpanElement>(null),
    frame = useRef<HTMLIFrameElement>(null);
  const list = entries.filter(e => !excluded.includes(e.username));
  useEffect(() => {
    return () => frame.current?.remove();
  }, []);
  async function print() {
    setBusy(true);
    try {
      const settings = await api("settings");
      const { flushSync } = await import("react-dom");
      flushSync(() => setUrl(settings.appDownloadUrl));
      const svg = qr.current?.querySelector("svg");
      if (!svg) throw Error(t("تعذر إنشاء الرمز", "Création du QR impossible"));
      const image =
        "data:image/svg+xml;charset=utf-8," +
        encodeURIComponent(new XMLSerializer().serializeToString(svg));
      frame.current?.remove();
      const iframe = document.createElement("iframe");
      iframe.style.cssText =
        "position:fixed;left:-9999px;width:800px;height:1100px;border:0";
      iframe.title = t("أوراق الدخول", "Fiches d’accès");
      document.body.append(iframe);
      frame.current = iframe;
      const doc = iframe.contentDocument!;
      doc.documentElement.lang = document.documentElement.lang;
      doc.documentElement.dir = document.documentElement.dir;
      doc.title = iframe.title;
      const add = (parent: HTMLElement, tag: string, value = "") => {
        const element = doc.createElement(tag);
        element.textContent = value;
        parent.append(element);
        return element;
      };
      const small = format === "A5";
      const width = small ? 128 : 172, height = small ? 190 : 259;
      add(doc.head, "style", sheetStyle + `@page{size:${format} portrait;margin:${small ? 10 : 19}mm}body{width:${width}mm}article{height:${height}mm;overflow:hidden}.sheet{display:flow-root}` + (small ? "body{font-size:10pt;line-height:1.4}header{padding-block:3mm}header strong{font-size:20pt}h1{font-size:20pt;margin-top:7mm}h2{font-size:13pt}section{margin:5mm 0;padding:4mm 5mm}code{font-size:13pt}aside{gap:4mm}aside img{width:30mm;height:30mm}footer{margin-top:6mm;font-size:9pt}.url{font-size:8pt}" : ""));
      const images: Promise<void>[] = [];
      for (const e of list) {
        const article = add(doc.body, "article"), page = add(article, "div");
        page.className = "sheet";
        const header = add(page, "header");
        add(header, "strong", t("منصة المحامي", "Plateforme de l’avocat"));
        add(header, "span", t(settings.orgAr, settings.orgFr));
        add(
          page,
          "h1",
          t("بطاقة الدخول إلى تطبيق المحامي", "Accès à votre espace avocat"),
        );
        add(page, "h2", name(e));
        add(
          page,
          "p",
          t("رقم التسجيل", "Matricule") + " · " + e.registrationNumber,
        );
        const credentials = add(page, "section");
        add(credentials, "small", t("اسم المستخدم", "Identifiant"));
        add(credentials, "code", e.username);
        add(
          credentials,
          "small",
          e.temporary ? t("رمز الدخول المؤقت · 8 أرقام", "Code d’accès temporaire · 8 chiffres") : t("كلمة المرور", "Mot de passe"),
        );
        if (e.temporary) add(credentials, "code", e.temporary);
        else add(credentials, "p", t("استخدم كلمة المرور الحالية. عند نسيانها تواصل مع الإدارة.", "Utilisez votre mot de passe actuel. En cas d’oubli, contactez l’administration."));
        const download = add(page, "aside"),
          img = doc.createElement("img");
        img.alt = t("رمز تنزيل التطبيق", "QR de téléchargement");
        img.src = image;
        download.append(img);
        images.push(img.decode());
        const instructions = add(download, "div");
        add(instructions, "h2", t("تنزيل التطبيق", "Installer l’application"));
        add(
          instructions,
          "p",
          t(
            "امسح الرمز بهاتف أندرويد أو افتح الرابط.",
            "Scannez le QR avec votre téléphone Android ou ouvrez le lien.",
          ),
        );
        add(instructions, "p", settings.appDownloadUrl).className = "url";
        add(
          page,
          "footer",
          e.temporary ? t(
            "هذه الورقة شخصية. غيّر كلمة المرور عند أول دخول واحتفظ بها بسرية.",
            "Cette fiche est personnelle. Changez votre mot de passe à la première connexion et gardez-le confidentiel.",
          ) : t("هذه الورقة شخصية. احتفظ ببيانات دخولك بسرية.", "Cette fiche est personnelle. Gardez vos identifiants confidentiels."),
        );
      }
      await Promise.all(images);
      await doc.fonts.ready;
      doc.querySelectorAll<HTMLElement>(".sheet").forEach(sheet => {
        const available = sheet.parentElement!.clientHeight;
        if (sheet.scrollHeight > available) sheet.style.zoom = String(available / sheet.scrollHeight);
      });
      iframe.contentWindow!.focus();
      iframe.contentWindow!.print();
    } catch (e) {
      notify(String(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="bar">
      <label>{t("مقاس الورق", "Format du papier")}
        <select value={format} onChange={e=>setFormat(e.target.value)}><option value="A4">A4</option><option value="A5">A5</option></select>
      </label>
      {entries.length > 1 && <details className="w-full">
        <summary>{t("اختيار الدعوات", "Choisir les invitations")} ({list.length}/{entries.length})</summary>
        <label className="check my-3"><input type="checkbox" checked={list.length === entries.length} onChange={e=>exclude(e.target.checked ? [] : entries.map(e=>e.username))}/>{t("اختيار الكل", "Tout sélectionner")}</label>
        <div className="max-h-48 overflow-auto">{entries.map(e=><label className="check my-2" key={e.username}><input type="checkbox" checked={!excluded.includes(e.username)} onChange={event=>exclude(event.target.checked ? excluded.filter(v=>v!==e.username) : [...excluded,e.username])}/>{name(e)} · {e.username}</label>)}</div>
      </details>}
      <Button type="button" disabled={busy || !list.length} onClick={print}>
        <Printer size={16} />
        {t("طباعة بطاقات الدخول", "Imprimer les fiches d’accès")} ({list.length})
      </Button>
      <span ref={qr} hidden>
        {url && <QRCodeSVG value={url} marginSize={4} size={240} />}
      </span>
    </div>
  );
}
