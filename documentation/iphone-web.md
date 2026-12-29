# Lawyer browser application

The Flutter application is also available at https://mohami40.com/app/. On iPhone, open the address in Safari and choose Share → Add to Home Screen. The same lawyer account works on Android and the web. An internet connection is required to submit requests.

Build from mobile-app:

    flutter build web --release --base-href /app/ --no-web-resources-cdn --dart-define=API_URL=https://mohami40.com/api/v1/

The current pilot gateway serves mobile-app/build/web under /app/. Restart the backend after deploying gateway changes. A future Nginx deployment must serve this directory under the same path and allow local CanvasKit WebAssembly, with no external asset CDN.

In Administration → Lawyers, choose Invitations de tous les avocats to prepare all active, non-deleted lawyer accounts. In the invitation dialog choose A4 or A5, then download the single HTML file. Open that file in a browser and print it, or select Save as PDF. It contains one invitation per page, an Android download QR, and a separate iPhone website address. Existing passwords are not recovered or reset; newly created/imported accounts include their temporary passwords only in their initial handoff.

Support contact: contact@mohami40.com. Updating this application contact does not create a mail inbox.
