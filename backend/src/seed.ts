import { bootstrap } from "./bootstrap";
import { db, password, secret, settings, createCourtIntake } from "./core";
import { randomUUID } from "crypto";
import { writeFileSync } from "fs";
async function seed() {
  if (
    process.env.NODE_ENV !== "development" ||
    !process.env.DATABASE_URL?.match(/@(127\.0\.0\.1|localhost|db):/)
  )
    throw Error("Development only");
  const accounts = [await bootstrap()];
  const admin = await db.user.findFirstOrThrow();
  const province = await db.province.findUniqueOrThrow({where: {code: "40"}});
  const types = await db.requestType.createManyAndReturn({
    data: [
      {
        code: "REPORT",
        nameAr: "طلب تأجيل",
        nameFr: "Demande de report",
        configuration: { reason: true },
      },
      {
        code: "PLEADING",
        nameAr: "طلب مرافعة",
        nameFr: "Demande de plaidoirie",
      },
    ],
  });
  const deps = [];
  for (let i = 0; i < 3; i++) {
    const court = await db.court.create({
      data: {
        nameAr: "محكمة " + ["الندى", "النور", "الأفق"][i],
        nameFr: "Tribunal " + ["Rosée", "Lumière", "Horizon"][i],
        code: "C" + i,
        provinceId: province.id,
      },
    });
    await createCourtIntake(db, court.id);
    for (let j = 0; j < 2; j++)
      deps.push(
        await db.department.create({
          data: {
            courtId: court.id,
            code: "D" + i + j,
            nameAr: ["القسم المدني", "قسم الأسرة"][j],
            nameFr: ["Section civile", "Famille"][j],
            departmentRequestTypedepartment: {
              create: types.map((t) => ({ typeId: t.id })),
            },
          },
        }),
      );
  }
  const lawyers = [];
  for (let i = 0; i < 14; i++) {
    const clerk = i >= 10,
      username = clerk ? "clerk" + (i - 9) : "lawyer" + (i + 1),
      temporary = secret(),
      firstName = [
        "ليان",
        "سليم",
        "نور",
        "أنيس",
        "سارة",
        "أمين",
        "ريم",
        "مهدي",
        "هبة",
        "رامي",
      ][i % 10],
      lastName = "تجريبي " + (i + 1);
    const u = await db.user.create({
      data: {
        username,
        role: clerk ? "CLERK" : "LAWYER",
        firstName,
        lastName,
        passwordHash: await password(temporary),
        ...(!clerk && {
          profile: {
            create: {
              firstNameAr: firstName,
              lastNameAr: lastName,
              registrationNumber: "demo-" + i,
              provinceId: province.id,
            },
          },
        }),
      },
    });
    accounts.push({ username, temporary, otp: "" });
    if (!clerk) lawyers.push(u);
    else {
      const courtIds = deps.filter((_, j) => j % 4 === i - 10).map(d => d.courtId);
      const assignedDepartments = await db.department.findMany({where: {courtId: {in: courtIds}}});
      await db.clerkAssignment.createMany({
        data: assignedDepartments.map((d) => ({
            clerkId: u.id,
            departmentId: d.id,
            assignedById: admin.id,
          })),
      });
    }
  }
  await db.systemSetting.create({
    data: {
      key: "policy",
      value: {
        ...(await settings()),
        defaultProvince: province.id,
        allowEdit: true,
        allowCancel: true,
        clerkIntake: true,
        acknowledge: true,
        forward: true,
        process: true,
        remark: true,
      },
    },
  });
  const ids = [];
  for (let i = 0; i < 65; i++) {
    const lawyer = lawyers[i % 10],
      createdAt = new Date(Date.now() - Math.max(0, i - 12) * 21600000);
    const status = (
      ["SUBMITTED", "RECEIVED", "FORWARDED", "PROCESSED", "CANCELLED"] as const
    )[i % 5];
    const request = await db.request.create({
      data: {
        createdAt,
        referenceNumber: "DEMO-" + (1000 + i),
        lawyerId: lawyer.id,
        submittedById: lawyer.id,
        lawyerNameSnapshot: lawyer.firstName + " " + lawyer.lastName,
        lawyerRegistrationSnapshot: "demo-" + (i % 10),
        caseNumber: "00" + i + "/26",
        concernedPersonName: "اسم افتراضي " + i,
        typeId: types[Math.floor(i / 3) % 2].id,
        departmentId: deps[i % deps.length].id,
        status,
        idempotencyKey: randomUUID(),
        payloadHash: "demo",
      },
    });
    ids.push(request.id);
    await db.requestHistory.create({
      data: {
        createdAt,
        requestId: request.id,
        actorId: lawyer.id,
        newStatus: "SUBMITTED",
      },
    });
    if (status === "FORWARDED" || status === "PROCESSED")
      await db.requestHistory.create({
        data: {
          requestId: request.id,
          actorId: admin.id,
          previousStatus: "SUBMITTED",
          newStatus: "RECEIVED",
        },
      });
    if (status !== "SUBMITTED")
      await db.requestHistory.create({
        data: {
          requestId: request.id,
          actorId: admin.id,
          previousStatus:
            status === "FORWARDED" || status === "PROCESSED"
              ? "RECEIVED"
              : "SUBMITTED",
          newStatus: status,
          changeReason: "Demo",
        },
      });
    await db.notification.create({
      data: {
        userId: lawyer.id,
        notificationType: status,
        relatedRequestId: request.id,
        title: "تحديث الطلب",
        message: "Demande mise à jour",
      },
    });
  }
  await db.reportBatch.create({
    data: {
      generatedById: admin.id,
      reportReference: "DEMO",
      filterParameters: {},
      reportBatchRequestreportBatch: {
        create: ids.slice(0, 4).map((requestId) => ({ requestId })),
      },
    },
  });
  writeFileSync(
    process.env.ACCOUNTS || "accounts.local",
    JSON.stringify(accounts, null, 2),
    { mode: 0o600 },
  );
}
seed().finally(() => db.$disconnect());
