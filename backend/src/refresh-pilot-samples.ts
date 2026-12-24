import { db, createCourtIntake } from "./core";
import { createSampleRequests, sampleCourts, sampleLawyers } from "./sample-fixtures";

// One-time correction for the local, fictional-data pilot. Never run on a live installation.
async function run() {
  if (
    process.argv[2] !== "--apply" ||
    process.env.PILOT_DATA !== "fictional" ||
    process.env.NODE_ENV !== "development" ||
    !/^postgresql:\/\/mizan:[a-f0-9]{96}@127\.0\.0\.1:55439\/mizan_pilot\?connection_limit=8$/.test(
      process.env.DATABASE_URL || "",
    )
  ) throw Error("This operation is limited to the local fictional pilot");

  const expected = [
    "admin", "clerk1", "clerk2",
    ...sampleLawyers.map((_, i) => `lawyer${i + 1}`),
  ].sort();
  const users = await db.user.findMany({ select: { id: true, username: true } });
  if (users.map((u) => u.username).sort().join() !== expected.join())
    throw Error("Pilot accounts changed since inspection; no records were changed");
  const [requests, courts, departments, types, imports, reports] = await Promise.all([
    db.request.findMany({ select: { referenceNumber: true } }),
    db.court.findMany({ orderBy: { code: "asc" } }),
    db.department.count(),
    db.requestType.findMany({ orderBy: { code: "asc" } }),
    db.importBatch.count(),
    db.reportBatch.count(),
  ]);
  if (
    requests.length !== 20 ||
    requests.some((r) => !r.referenceNumber.startsWith("DEMO-FR-")) ||
    courts.map((c) => c.code).join() !== "C0,C1,C2" ||
    departments !== 9 || types.length !== 2 || imports !== 0 || reports !== 1
  ) throw Error("Pilot records changed since inspection; no records were changed");

  await db.$transaction(async (tx) => {
    await tx.reportBatchRequest.deleteMany();
    await tx.reportBatch.deleteMany();
    await tx.notification.deleteMany();
    await tx.requestRevision.deleteMany();
    await tx.requestHistory.deleteMany();
    await tx.request.deleteMany();
    await tx.clerkAssignment.deleteMany();

    const sections = await tx.department.findMany({
      where: { code: { in: ["D00", "D01", "D10", "D11", "D20", "D21"] } },
      select: { id: true },
    });
    if (sections.length !== 6) throw Error("Unexpected pilot departments");
    const sectionIds = sections.map((s) => s.id);
    await tx.departmentRequestType.deleteMany({ where: { departmentId: { in: sectionIds } } });
    await tx.department.deleteMany({ where: { id: { in: sectionIds } } });

    const admin = users.find((u) => u.username === "admin")!;
    const allCourts = [];
    for (let i = 0; i < sampleCourts.length; i++) {
      const [nameAr, nameFr] = sampleCourts[i];
      const court = i < courts.length
        ? await tx.court.update({ where: { id: courts[i].id }, data: { nameAr, nameFr } })
        : await tx.court.create({
            data: { code: "C" + i, nameAr, nameFr, provinceId: courts[0].provinceId },
          });
      if (i >= courts.length) await createCourtIntake(tx, court.id);
      allCourts.push(court);
    }
    const allDepartments = await tx.department.findMany({ orderBy: { code: "asc" } });
    if (allDepartments.length !== 6) throw Error("Unexpected court intake count");
    const lawyerUsers = [];
    for (let i = 0; i < sampleLawyers.length; i++) {
      const lawyer = await tx.user.findUniqueOrThrow({ where: { username: `lawyer${i + 1}` } });
      await tx.lawyerProfile.update({
        where: { userId: lawyer.id },
        data: { registrationNumber: "PILOT-KH-" + String(i + 1).padStart(3, "0") },
      });
      lawyerUsers.push(lawyer);
    }
    for (let i = 0; i < 2; i++) {
      const clerk = users.find((u) => u.username === `clerk${i + 1}`)!;
      const assignedCourtIds = allCourts.slice(i * 3, i * 3 + 3).map((c) => c.id);
      await tx.clerkAssignment.createMany({
        data: allDepartments
          .filter((d) => assignedCourtIds.includes(d.courtId))
          .map((d) => ({ clerkId: clerk.id, departmentId: d.id, assignedById: admin.id })),
      });
    }
    await createSampleRequests(tx, admin.id, lawyerUsers, allDepartments, types);
    await tx.auditLog.create({
      data: {
        actorId: admin.id,
        action: "PILOT_COURTS_UPDATE",
        entityType: "System",
        requestCorrelationId: "pilot-court-correction",
        metadata: { courts: 6, lawyers: 10, clerks: 2 },
      },
    });
  }, { timeout: 120000 });
  console.log("Pilot updated: six courts, 10 lawyers, two clerks, and 20 new requests.");
}
run().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
}).finally(() => db.$disconnect());
