BEGIN;
INSERT INTO "Department" ("id","createdAt","updatedAt","courtId","code","nameAr","nameFr","isActive","hearingRequired")
SELECT gen_random_uuid(),now(),now(),c.id,'GENERAL-' || c.id::text,'الطلبات العامة','Demandes générales',true,false
FROM "Court" c
ON CONFLICT ("code") DO NOTHING;
INSERT INTO "DepartmentRequestType" ("id","createdAt","updatedAt","departmentId","typeId","isActive")
SELECT gen_random_uuid(),now(),now(),d.id,t.id,true
FROM "Department" d CROSS JOIN "RequestType" t WHERE d.code = 'GENERAL-' || d."courtId"::text
ON CONFLICT ("departmentId","typeId") DO NOTHING;
-- Existing clerks retain their assigned courts, with all sections in each court now accessible.
WITH court_access AS (
 SELECT DISTINCT ON (a."clerkId",d."courtId") a."clerkId",d."courtId",a."assignedById"
 FROM "ClerkAssignment" a JOIN "Department" d ON d.id=a."departmentId"
 ORDER BY a."clerkId",d."courtId",a."createdAt",a.id
)
INSERT INTO "ClerkAssignment" ("id","createdAt","updatedAt","clerkId","departmentId","assignedById")
SELECT gen_random_uuid(),now(),now(),a."clerkId",d.id,a."assignedById"
FROM court_access a JOIN "Department" d ON d."courtId"=a."courtId"
ON CONFLICT ("clerkId","departmentId") DO NOTHING;
COMMIT;
