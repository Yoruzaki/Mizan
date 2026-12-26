# Clerk daily register printing update

Deploy the backend and admin-web together. Preserve Ubuntu-specific Compose files, secrets, private invitation storage, database volumes, and /app/ hosting. No migration or seed is required.

The reports/preview endpoint now returns a printable HTML document, using the same request filters, court authorization and report audit record. It does not launch server-side Chromium. The PDF endpoint remains available and requires a working Chromium installation and sandbox on the server.

After rebuilding/restarting the API and web services with the server's existing Compose configuration, refresh the clerk website. Open Registre du jour, set the date/court filters, choose Aperçu et impression, then Imprimer le registre. The browser print dialog also supports Save as PDF. Open to print and download are available if embedded preview is unavailable.

Verify using an authorized clerk and fictional test request. Check that a clerk assigned elsewhere cannot report on that request. Keep production records intact. If the request still fails before preview, collect the HTTP status and corresponding API log error without credentials or case data.
