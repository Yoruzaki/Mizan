// Render private invitation sheets from a one-time local credential handoff.
const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');
const webRequire = createRequire(path.join(__dirname, '../admin-web/package.json'));
const { createElement } = webRequire('react');
const { renderToStaticMarkup } = webRequire('react-dom/server');
const { QRCodeSVG } = webRequire('qrcode.react');
const puppeteer = require('../backend/node_modules/puppeteer');
const { settings, db } = require('../backend/dist/core');

const htmlEscape = value => String(value).replace(/[&<>"']/g, char =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);

async function main() {
  const format = process.argv[2];
  const dir = process.env.MIZAN_PRIVATE_DIR;
  const url = new URL(process.env.DATABASE_URL || 'postgresql://invalid/invalid');
  if (!['A4', 'A5'].includes(format) || !dir || process.env.NODE_ENV !== 'pilot' ||
      url.hostname !== '127.0.0.1' || url.pathname !== '/mizan_pilot') {
    throw Error('Private pilot environment and A4 or A5 required');
  }
  const credentials = JSON.parse(fs.readFileSync(path.join(dir, 'lawyer-credentials-353.json'), 'utf8'));
  if (credentials.length !== 353 || credentials.some(x => !/^\d{8}$/.test(x.temporary))) {
    throw Error('Invalid handoff');
  }
  const policy = await settings();
  const download = policy.appDownloadUrl;
  const qr = renderToStaticMarkup(createElement(QRCodeSVG, {
    value: download, size: 180, marginSize: 2, fgColor: '#14283F',
  }));
  const logo = fs.readFileSync(path.join(__dirname, '../mobile-app/assets/brand/mizan.png')).toString('base64');
  const font = fs.readFileSync(path.join(__dirname, '../mobile-app/assets/fonts/cairo.ttf')).toString('base64');
  const compact = format === 'A5';
  const style = '@font-face{font-family:Cairo;src:url(data:font/ttf;base64,' + font + ')}' +
    '@page{size:' + format + ' portrait;margin:' + (compact ? '10mm' : '16mm') + '}' +
    '*{box-sizing:border-box}body{margin:0;color:#14283f;font-family:Cairo,Arial,sans-serif}' +
    'article{position:relative;height:' + (compact ? '189mm' : '264mm') +
    ';page-break-after:always;break-after:page;overflow:hidden}' +
    'article:last-child{page-break-after:auto;break-after:auto}' +
    'header{display:flex;align-items:center;justify-content:space-between;border-bottom:2px solid #c6a15b;padding-bottom:5mm}' +
    'header img{width:' + (compact ? '17mm' : '22mm') + ';height:auto}' +
    'header strong{font-size:' + (compact ? '17pt' : '21pt') + '}' +
    'header span{font-size:9pt;color:#607184}main{text-align:center;padding-top:' + (compact ? '3mm' : '16mm') + '}' +
    'h1{font-size:' + (compact ? '19pt' : '25pt') + ';margin:0 0 2mm}' +
    '.french{direction:ltr;color:#617489;font:11pt Arial,sans-serif;margin:0 0 ' + (compact ? '4mm' : '12mm') + '}' +
    '.name{font-size:' + (compact ? '16pt' : '20pt') + ';font-weight:bold;margin:0}' +
    '.name-fr{font:12pt Arial,sans-serif;color:#526578;direction:ltr;margin:0 0 ' + (compact ? '4mm' : '12mm') + '}' +
    '.card{border:1px solid #c5d0da;border-right:4px solid #c6a15b;border-radius:4mm;text-align:right;padding:' +
    (compact ? '4mm' : '7mm') + ';margin:0 auto ' + (compact ? '4mm' : '12mm') + ';max-width:150mm}' +
    '.label{font-size:10pt;color:#607184}.value{direction:ltr;text-align:center;unicode-bidi:isolate;font:bold ' +
    (compact ? '16pt' : '20pt') + ' Arial,sans-serif;letter-spacing:1px;margin:2mm 0 5mm}' +
    '.value:last-child{margin-bottom:0}.qr svg{width:' + (compact ? '28mm' : '43mm') + ';height:' +
    (compact ? '28mm' : '43mm') + '}.link{direction:ltr;unicode-bidi:isolate;font:9pt Arial,sans-serif;overflow-wrap:anywhere}' +
    'footer{position:absolute;bottom:0;left:0;right:0;border-top:1px solid #d4dce4;padding-top:3mm;' +
    'font-size:' + (compact ? '9pt' : '10pt') + ';color:#526578;text-align:center}';
  const pages = credentials.map(x =>
    '<article><header><strong>منصة المحامي</strong><span>' + htmlEscape(policy.orgAr) +
    '</span><img src="data:image/png;base64,' + logo + '"></header><main>' +
    '<h1>بطاقة الدخول إلى تطبيق المحامي</h1><p class="french">Accès à votre espace avocat</p>' +
    '<p class="name">' + htmlEscape(x.nameAr) + '</p><p class="name-fr">' +
    htmlEscape(x.nameFr) + '</p><div class="card"><div class="label">اسم المستخدم · Identifiant</div>' +
    '<div class="value">' + htmlEscape(x.username) + '</div>' +
    '<div class="label">رمز الدخول المؤقت · Code temporaire (8 chiffres)</div>' +
    '<div class="value">' + htmlEscape(x.temporary) + '</div></div>' +
    '<div class="qr">' + qr + '</div><p>امسح الرمز لتنزيل التطبيق · Scannez pour installer</p>' +
    '<p class="link">' + htmlEscape(download) + '</p></main>' +
    '<footer>هذه الورقة شخصية. غيّر الرمز عند أول دخول واحتفظ به بسرية.<br>' +
    'Cette fiche est personnelle. Changez le code à la première connexion.</footer></article>'
  ).join('');
  const browser = await puppeteer.launch({
    executablePath: process.env.CHROME || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    headless: true, args: ['--no-sandbox'],
  });
  try {
    const page = await browser.newPage();
    await page.setContent('<!doctype html><html lang="ar" dir="rtl"><meta charset="UTF-8"><style>' +
      style + '</style><body>' + pages + '</body></html>', { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready);
    const overlaps = await page.evaluate(() => [...document.querySelectorAll('article')]
      .filter(article => article.querySelector('main').getBoundingClientRect().bottom >
        article.querySelector('footer').getBoundingClientRect().top - 4).length);
    if (overlaps) throw Error(overlaps + ' invitation sheets overlap their footer');
    const output = path.join(dir, 'lawyer-invitations-' + format + '-353.pdf');
    await page.pdf({ path: output, format, printBackground: true, preferCSSPageSize: true,
      timeout: 180000, margin: { top: '0', right: '0', bottom: '0', left: '0' } });
    console.log(JSON.stringify({ format, invitations: credentials.length, path: output,
      bytes: fs.statSync(output).size }));
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error.message); process.exitCode = 1; })
  .finally(() => db.$disconnect());
