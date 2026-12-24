import { db, createCourtIntake } from "./core";
import { sampleCourts } from "./sample-fixtures";

// One-time, local pilot synchronization with the court council's venue list.
async function run() {
  if (
    process.argv[2] !== "--apply" ||
    process.env.PILOT_DATA !== "fictional" ||
    process.env.NODE_ENV !== "development" ||
    !/^postgresql:\/\/mizan:[a-f0-9]{96}@127\.0\.0\.1:55439\/mizan_pilot\?connection_limit=8$/.test(
      process.env.DATABASE_URL || "",
    )
  ) throw Error("This operation is limited to the local fictional pilot");

  const courts = await db.court.findMany({ orderBy: { code: "asc" } });
  if (courts.map((c) => c.code).join() !== "C0,C1,C2,C3,C4,C5")
    throw Error("Pilot court catalog changed; no records were changed");
  const destination = [0, 4, 1, 3, 5, 2];
  const admin = await db.user.findUniqueOrThrow({ where: { username: "admin" } });
  await db.$transaction(async (tx) => {
    for (const court of courts)
      await tx.court.update({ where: { id: court.id }, data: { code: `SYNC-${court.code}` } });
    for (let i = 0; i < courts.length; i++) {
      const target = destination[i];
      await tx.court.update({
        where: { id: courts[i].id },
        data: {
          code: `C${target}`,
          nameAr: sampleCourts[target][0],
          nameFr: sampleCourts[target][1],
          isActive: true,
        },
      });
    }
    const babar = await tx.court.create({
      data: {
        code: "C6",
        nameAr: sampleCourts[6][0],
        nameFr: sampleCourts[6][1],
        isActive: false,
        provinceId: courts[0].provinceId,
      },
    });
    await createCourtIntake(tx, babar.id);
    await tx.auditLog.create({
      data: {
        actorId: admin.id,
        action: "COURT_CATALOG_SYNC",
        entityType: "Court",
        requestCorrelationId: "pilot-court-catalog-sync",
        metadata: { source: "cour-khenchela.mjustice.dz", venues: 7, active: 6 },
      },
    });
  });
  console.log("Pilot court catalog synchronized: five courts, one active branch, one inactive branch.");
}
run().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
}).finally(() => db.$disconnect());
