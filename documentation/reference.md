# Database and service reference
The schema and migration in backend/prisma are authoritative. Identifiers are UUIDs. The database stores instants as timestamptz, hearing dates as calendar dates and case numbers as text. A PostgreSQL sequence provides unique REQ-year-serial references. Gaps are possible. Historical entities are deactivated. The application exposes no organizational deletion or audit mutation endpoint.

```mermaid
erDiagram
 User ||--o| LawyerProfile : identifies
 Province ||--o{ LawyerProfile : defaults
 Province ||--o{ Court : contains
 Court ||--o{ Department : contains
 Department ||--o{ ClerkAssignment : authorizes
 User ||--o{ ClerkAssignment : serves
 Department ||--o{ DepartmentRequestType : offers
 RequestType ||--o{ DepartmentRequestType : defines
 User ||--o{ Request : submits
 User o|--o{ Request : represents
 Department ||--o{ Request : routes
 RequestType ||--o{ Request : classifies
 Request ||--|{ RequestHistory : transitions
 Request ||--o{ RequestRevision : revisions
 User ||--o{ RequestHistory : acts
 User ||--o{ RequestRevision : modifies
 User ||--o{ Notification : receives
 Request o|--o{ Notification : concerns
 User ||--o{ ReportBatch : generates
 ReportBatch ||--o{ ReportBatchRequest : contains
 Request ||--o{ ReportBatchRequest : included
 User ||--o{ RefreshSession : opens
 User ||--o{ ImportBatch : imports
 User o|--o{ AuditLog : acts
```

SystemSetting holds policy JSON. LoginAttempt tracks throttling windows using hashed identifiers. Audit records store a request correlation UUID, action and minimal metadata. Revisions contain sensitive field values, separate from audit rows.

## Access
| Action | ADMIN | CLERK | LAWYER |
| --- | --- | --- | --- |
| Manage users, routing, policies, imports, audit | Yes | No | No |
| Submit | No | Assigned departments with clerkIntake enabled | Own identity |
| List, read, history and counts | All | Current assignments | Own |
| Correct | Reason required | No | Before receipt when enabled, with reason |
| Cancel | Before receipt | No | Before receipt when enabled |
| Receive, forward, process, remark | Yes | Assigned and enabled | No |
| PDF, preview, Excel | All | Current assignments | No |
| Profile, sessions, notifications | Own | Own | Own |

## HTTP contract
Prefix every route with `/api/v1/`. Send JSON except multipart import. Send `X-Legal-Client: 1` for every mutation. The API does not allow cross-origin reads. Web uses same-origin HttpOnly SameSite Strict cookies with Secure in production. Mobile sends a Bearer access JWT and keeps its refresh secret in secure storage only when remembering the session. GET health returns ok, maintenance and the public support contact. Never put private details in the support setting.

POST auth/login accepts username (also accepts the professional registration number), password, optional remember, mobile and otp. Use mobile true only for lawyers. No registration endpoint. An administrator supplies the current TOTP. A temporary password restricts access to session and password actions. POST auth/change-password accepts current and next. GET auth/me returns a safe projection. PATCH users/me accepts phone, email and lang (ar or fr). POST auth/refresh takes the browser cookie or a mobile refresh field. Refresh replaces the stored hash atomically. Access lasts 10 minutes. Absolute session lifetime is 8 hours or 30 days with remember. POST auth/logout accepts all as a boolean. Deactivation and administrator password resets revoke all sessions. Failed responses include ar, fr and correlationId. Handle 401 by refreshing once, 403 as denied, 404 as unavailable, 409 by reloading, 429 by waiting and 503 as maintenance.

| Routes | Methods and data |
| --- | --- |
| users, lawyers, clerks | GET with q, role, active, page and limit. POST users with role, username, firstName, lastName, email, phone, isActive and role-specific registrationNumber, provinceId, firstNameFr, lastNameFr or departmentIds. PATCH users/{id} sends the full editable record. |
| users/{id}/reset, users/bulk | POST empty object for a one-time credential or ids and isActive for bulk lawyer changes. |
| clerks/{id}/assignments | POST departmentIds replaces all assignments. Empty list removes access. |
| provinces, courts, departments, request-types | GET catalogue, POST create, PATCH /{id} full update. Common fields code, nameAr, nameFr, isActive. Courts take provinceId and address. Departments take courtId, typeIds, hearingRequired and optional deadline HH:mm local. Type configuration accepts reason, requireReason, requireNotes and requireHearing. |
| requests, requests/me | GET paginated scoped items and total. Search with q. Filter using provinceId, courtId, departmentId, typeId, lawyerId, status, from, to, by=submission or hearing. Dates are inclusive YYYY-MM-DD in Africa/Algiers. Default page size 25, maximum 100. |
| requests/{id}, requests/{id}/history | GET authorized detail or timeline. |
| notifications, notifications/{id} | GET own inbox with unread count, PATCH a single item with an empty object to read it. |
| settings, settings/announcement | GET policy, PATCH complete policy as admin. POST announcement with ar and fr. |
| statistics, audit-logs, reports | GET live counts, admin audit page with optional actorId or authorized report history. |

### Clerk entry on behalf of a lawyer
Use the clerk's Daily or Requests screen. The administrator controls this action with clerkIntake in Settings. It starts enabled for local development and disabled by default in production. The new migration preserves the original lawyer as submittedById on earlier requests. The backend always gets the entering clerk from the active session and checks the assignment again during the transaction.

For an existing account, POST requests/intake/lookup with departmentId and the exact registrationNumber. Check the returned fullName. POST requests with the standard fields below and an additional lawyer object containing kind set to registered and registrationNumber. Only the linked lawyer can see this request on mobile. The clerk cannot list accounts or alter professional identities.

For a visiting lawyer, set lawyer.kind to external and provide lawyer.fullName. Optional fields are lawyer.country, lawyer.bar and lawyer.registrationNumber. No national registration number or account is required. The request carries the professional details without creating login credentials. No notifications go to unrelated accounts. History and audit identify the clerk. Status changes, reports, deadlines and required fields work as for other requests.

### Submitting
POST requests with a fresh UUID in Idempotency-Key. Retry an ambiguous network result with the same key and unchanged payload. The transaction checks ownership, active configuration, deadline, required fields and duplicate content. The authenticated lawyer supplies no identity fields. A repeated successful key returns the persisted record. A new key matching a non-cancelled request within 60 seconds yields a conflict.

```json
{
  "departmentId": "11111111-1111-4111-8111-111111111111",
  "typeId": "22222222-2222-4222-8222-222222222222",
  "caseNumber": "0001/26",
  "concernedPersonName": "اسم افتراضي",
  "hearingDate": "2026-12-24",
  "reason": "Exemple",
  "notes": null
}
```

Use real catalogue IDs. PATCH requests/{id} accepts the same fields plus version and changeReason. POST requests/{id}/{action} accepts version, with changeReason for cancel, or remark and optional visible for a remark. Server checks the current assignment and version on write. An intervening update requires a reload.

```mermaid
stateDiagram-v2
 [*] --> SUBMITTED
 SUBMITTED --> CANCELLED: cancel with reason
 SUBMITTED --> RECEIVED: acknowledge
 RECEIVED --> FORWARDED: forward
 RECEIVED --> PROCESSED: process
 FORWARDED --> PROCESSED: process
```

Remarks leave status unchanged. PDF and Excel generation never change status. Submission, edits and status changes create in-app notifications. No external push delivery.

### Imports
GET lawyers/import/template with format csv or xlsx. Use UTF-8, one worksheet, unique headers and text cells for identifiers and phone numbers. Required columns are username, registration_number, first_name_ar and last_name_ar. Optional first_name_fr, last_name_fr, phone and email. Maximum 2 MiB, 1000 rows, 40 columns and 12 MB expanded workbook. Avoid formulas, macros and links.

POST lawyers/import multipart file and optional mapping JSON from canonical fields to actual headers. Review preview classifications, fix mapping and validate again. Resend the identical file and mapping with confirm set to the digest and policy set to abort or skip. Abort requires a clean file. Skip retains existing accounts and imports only valid rows. Successful credentials are returned once. Distribute individually through verified private channels and destroy the local handoff. GET lawyers/import lists batch results without passwords. GET lawyers/excel exports authorized directory rows.

### Reports
Select the submission or hearing date range, scope, type and status in Requests or Reports. A single type produces a separate report. Leaving type empty combines types. Select rows for a subset. Empty selection exports the matching set. POST reports/pdf, reports/preview or reports/excel with the request filters, lang and optional ids. Limit 5000 rows per batch. Narrow larger ranges. A preview is a new generated batch. The browser PDF viewer handles printing. The audit trail documents generation only. No public report links are stored. Keep downloaded files and paper under organizational custody.
