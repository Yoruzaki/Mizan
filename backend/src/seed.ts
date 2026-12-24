import { bootstrap } from "./bootstrap";
import { db, password, temporaryPassword, settings, createCourtIntake } from "./core";
import { sampleLawyers, sampleClerks, sampleAdmin, sampleCourts, createSampleRequests } from "./sample-fixtures";
import { writeFileSync } from "fs";
async function seed() {
  if (
    process.env.NODE_ENV !== "development" ||
    !process.env.DATABASE_URL?.match(/@(127\.0\.0\.1|localhost|db):/)
  )
    throw Error("Development only");
  const accounts = [await bootstrap()];
  const admin = await db.user.findFirstOrThrow();
  await db.user.update({
    where: { id: admin.id },
    data: { firstName: sampleAdmin[0], lastName: sampleAdmin[1] },
  });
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
  for (let i = 0; i < sampleCourts.length; i++) {
    const court = await db.court.create({
      data: {
        nameAr: sampleCourts[i][0],
        nameFr: sampleCourts[i][1],
        isActive: sampleCourts[i][2],
        code: "C" + i,
        provinceId: province.id,
      },
    });
    const intake = await createCourtIntake(db, court.id);
    if (court.isActive) deps.push(intake);
  }
  const lawyers = [];
  for (let i = 0; i < sampleLawyers.length + sampleClerks.length; i++) {
    const clerk = i >= sampleLawyers.length,
      username = clerk ? "clerk" + (i - sampleLawyers.length + 1) : "lawyer" + (i + 1),
      temporary = temporaryPassword(),
      sample = clerk ? sampleClerks[i - sampleLawyers.length] : sampleLawyers[i],
      firstName = sample[0],
      lastName = sample[1];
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
              firstNameFr: sample[2],
              lastNameFr: sample[3],
              registrationNumber: "PILOT-KH-" + String(i + 1).padStart(3, "0"),
              provinceId: province.id,
            },
          },
        }),
      },
    });
    accounts.push({ username, temporary, otp: "" });
    if (!clerk) lawyers.push(u);
    else {
      const clerkIndex = i - sampleLawyers.length;
      const assignedDepartments = deps.filter((_, j) =>
        clerkIndex === 0 ? j < 3 : j >= 3,
      );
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
  await createSampleRequests(db, admin.id, lawyers, deps, types);
  writeFileSync(
    process.env.ACCOUNTS || "accounts.local",
    JSON.stringify(accounts, null, 2),
    { mode: 0o600 },
  );
}
seed().finally(() => db.$disconnect());
