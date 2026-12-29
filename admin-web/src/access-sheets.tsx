import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { QRCodeSVG } from "qrcode.react";
import { Printer } from "lucide-react";
import { Button } from "./components/ui/button";
import { api, name, notify, save, t, type Row } from "./api";

const sheetStyle = `
  *{box-sizing:border-box}body{margin:0;color:#14283f;font:11pt/1.65 Arial,sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}
  article{break-after:page;page-break-after:always}article:last-child{break-after:auto;page-break-after:auto}
  .sheet{height:100%;display:flex;flex-direction:column;border-top:3pt solid #c6a15b;padding-top:3mm}
  header{display:flex;justify-content:space-between;align-items:center;border-bottom:1pt solid #dce3ea;padding:4mm 0 6mm;gap:8mm}
  header strong{font-size:17pt;line-height:1.3;max-width:55%}header span{font-size:9pt;color:#526578;max-width:42%}
  h1{font-size:25pt;line-height:1.35;margin:12mm 0 3mm;font-weight:700}h2{font-size:16pt;margin:0 0 2mm}
  .intro{color:#526578;margin:0 0 6mm}.recipient{font-size:17pt;color:#203d59}
  section{margin:7mm 0;padding:6mm 7mm;background:#f5f7fa;border:1pt solid #dce3ea;border-inline-start:3pt solid #c6a15b;border-radius:2mm}
  small{display:block;color:#526578;font-size:9pt}code{display:block;direction:ltr;text-align:start;font:bold 17pt/1.6 monospace;letter-spacing:.5pt;overflow-wrap:anywhere;margin:1mm 0 3mm}
  aside{display:flex;align-items:center;gap:6mm;margin:1mm 0 8mm}aside img{width:37mm;height:37mm;flex-shrink:0}aside>div{min-width:0}aside h2{font-size:14pt}
  p{margin:2mm 0}h2,header span,p{overflow-wrap:anywhere}.url{direction:ltr;unicode-bidi:isolate;font-size:9pt;overflow-wrap:anywhere}
  footer{margin-top:auto;border-top:1pt solid #c6a15b;padding-top:5mm;font-size:9pt;color:#526578}
  .footer-grid{display:grid;grid-template-columns:1fr 1.65fr;gap:7mm;direction:ltr;align-items:start}
  .iphone{grid-column:2;grid-row:1;text-align:right;border-right:2pt solid #c6a15b;padding-right:4mm}
  .support{grid-column:1;grid-row:1;text-align:left}.iphone strong,.support strong{display:block;color:#14283f;font-size:10pt;margin-bottom:2mm}
  .privacy{font-size:8pt;border-top:1pt solid #e4e9ee;padding-top:3mm;margin-top:5mm}
`;


export function AccessSheets({ entries, clerk = false }: { entries: Row[]; clerk?: boolean }) {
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
  async function print(downloadFile = false) {
    setBusy(true);
    try {
      const settings = await api("settings");
      flushSync(() => setUrl(clerk ? window.location.origin : settings.appDownloadUrl));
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
      add(doc.head, "style", sheetStyle + `@page{size:${format} portrait;margin:${small ? 10 : 19}mm}body{width:${width}mm}article{height:${height}mm;overflow:hidden}` + (small ? "body{font-size:10pt;line-height:1.4}header{padding-block:3mm}header strong{font-size:14pt}h1{font-size:20pt;margin-top:7mm}h2{font-size:13pt}section{margin:5mm 0;padding:4mm 5mm}code{font-size:13pt}aside{gap:4mm}aside img{width:30mm;height:30mm}footer{font-size:8pt;padding-top:3mm}.footer-grid{gap:4mm}.iphone strong,.support strong{font-size:9pt}.privacy{font-size:7pt;margin-top:3mm}.intro{margin-bottom:3mm}.recipient{font-size:14pt}.url{font-size:8pt}" : ""));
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
          clerk ? t("بطاقة دخول أمين الضبط", "Accès à votre espace greffier") : t("بطاقة الدخول إلى تطبيق المحامي", "Accès à votre espace avocat"),
        );
        add(page, "p", clerk ? t("بيانات الدخول إلى فضاء أمانة الضبط", "Vos identifiants pour accéder au greffe") : t("بياناتك الشخصية للوصول إلى خدمات منصة المحامي", "Vos identifiants personnels pour accéder aux services de la plateforme")).className = "intro";
        add(page, "h2", name(e)).className = "recipient";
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
        if (clerk) {
          const web = add(page, "section");
          add(web, "strong", t("الدخول من الحاسوب", "Accès depuis votre ordinateur"));
          add(web, "p", window.location.origin).className = "url";
          add(web, "p", t("تظهر لك الطلبات التابعة للمحكمة المعيّنة لك فقط.", "Seules les demandes du tribunal qui vous est attribué sont visibles."));
        }
        if (!clerk) {
        const download = add(page, "aside"),
          img = doc.createElement("img");
        img.alt = t("رمز تنزيل التطبيق", "QR de téléchargement");
        img.src = image;
        download.append(img);
        images.push(img.decode());
        const instructions = add(download, "div");
        add(instructions, "h2", t("تطبيق أندرويد", "Application Android"));
        add(
          instructions,
          "p",
          t(
            "امسح الرمز بهاتف أندرويد أو افتح الرابط.",
            "Scannez le QR avec votre téléphone Android ou ouvrez le lien.",
          ),
        );
        add(instructions, "p", settings.appDownloadUrl).className = "url";
        }
        const footer = add(page, "footer"), grid = add(footer, "div");
        grid.className = "footer-grid";
        const iphone = add(grid, "div"); iphone.className = "iphone"; iphone.dir = doc.documentElement.dir;
        if (!clerk) {
        add(iphone, "strong", t("لمستخدمي iPhone", "Sur iPhone"));
        add(iphone, "p", t("افتح الموقع في Safari، ثم اختر مشاركة ← إضافة إلى الشاشة الرئيسية.", "Ouvrez le site dans Safari, puis Partager → Ajouter à l’écran d’accueil."));
        add(iphone, "p", window.location.origin + "/app/").className = "url";
        } else { add(iphone, "strong", t("دليل أمين الضبط", "Guide du greffier")); add(iphone, "p", t("حمّل الدليل المصور من لوحة التحكم.", "Téléchargez le guide illustré depuis votre tableau de bord.")); }
        const support = add(grid, "div"); support.className = "support"; support.dir = doc.documentElement.dir;
        add(support, "strong", t("للمساعدة", "Besoin d’aide ?"));
        add(support, "p", settings.support || "contact@mohami40.com").className = "url";
        const privacy = add(
          footer,
          "p",
          e.temporary ? t(
            "هذه الورقة شخصية. غيّر كلمة المرور عند أول دخول واحتفظ بها بسرية.",
            "Cette fiche est personnelle. Changez votre mot de passe à la première connexion et gardez-le confidentiel.",
          ) : t("هذه الورقة شخصية. احتفظ ببيانات دخولك بسرية.", "Cette fiche est personnelle. Gardez vos identifiants confidentiels."),
        );
        privacy.className = "privacy";
      }
      await Promise.all(images);
      await doc.fonts.ready;
      doc.querySelectorAll<HTMLElement>(".sheet").forEach(sheet => {
        const available = sheet.parentElement!.clientHeight;
        if (sheet.scrollHeight > available) sheet.style.zoom = String(available / sheet.scrollHeight);
      });
      if (downloadFile) {save(new Blob(["<!doctype html>" + doc.documentElement.outerHTML], {type:"text/html;charset=utf-8"}), "Mohami-invitations-"+format+".html");return;}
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
      <Button type="button" disabled={busy || !list.length} onClick={() => print()}>
        <Printer size={16} />
        {t("طباعة بطاقات الدخول", "Imprimer les fiches d’accès")} ({list.length})
      </Button>
      <Button type="button" variant="outline" disabled={busy || !list.length} onClick={() => print(true)}>{t("تنزيل البطاقات في ملف واحد", "Télécharger les fiches en un seul fichier")} ({list.length})</Button>
      <span ref={qr} hidden>
        {url && !clerk && <QRCodeSVG value={url} marginSize={4} size={240} />}
      </span>
    </div>
  );
}
