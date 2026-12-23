BEGIN;
INSERT INTO "Province" ("id","code","nameAr","nameFr","isActive","createdAt","updatedAt")
VALUES (gen_random_uuid(),'40','خنشلة','Khenchela',true,now(),now())
ON CONFLICT ("code") DO UPDATE SET "nameAr" = EXCLUDED."nameAr", "nameFr" = EXCLUDED."nameFr",
  "isActive" = true, "updatedAt" = now();
UPDATE "LawyerProfile" SET "provinceId" = (SELECT "id" FROM "Province" WHERE "code" = '40'),
  "updatedAt" = now() WHERE "provinceId" IS NULL;
COMMIT;
