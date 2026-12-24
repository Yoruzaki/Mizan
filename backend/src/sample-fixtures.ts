import { randomUUID } from "crypto";
import { Prisma } from "@prisma/client";
import { db } from "./core";

// Fictional people and requests; court labels are user-supplied pilot configuration.
export const sampleLawyers = [
  ["سليم", "بن عيسى", "Selim", "Ben Aïssa"],
  ["ليلى", "بوعلام", "Leïla", "Boualem"],
  ["ياسين", "بوقرة", "Yacine", "Bouguerra"],
  ["أمينة", "بن صالح", "Amina", "Ben Salah"],
  ["كمال", "زروقي", "Kamel", "Zerrouki"],
  ["نادية", "بلقاسم", "Nadia", "Belkacem"],
  ["مراد", "بن خليل", "Mourad", "Benkhelil"],
  ["سميرة", "مزيان", "Samira", "Meziane"],
  ["رشيد", "معمري", "Rachid", "Mammeri"],
  ["فاطمة", "بوزيد", "Fatma", "Bouzid"],
] as const;

export const sampleClerks = [
  ["كريم", "بن يوسف", "Karim", "Benyoucef"],
  ["هدى", "خالدي", "Houda", "Khaldi"],
] as const;

export const sampleAdmin = ["أمين", "بلحاج", "Amine", "Belhadj"] as const;

export const sampleCourts = [
  ["محكمة خنشلة", "Tribunal de Khenchela", true],
  ["محكمة ششار", "Tribunal de Chechar", true],
  ["محكمة قايس", "Tribunal de Kaïs", true],
  ["محكمة أولاد رشاش", "Tribunal d'Ouled Rechache", true],
  ["محكمة بوحمامة", "Tribunal de Bouhmama", true],
  ["فرع عين الطويلة", "Annexe judiciaire d'Aïn Touila", true],
  ["فرع بابار", "Annexe judiciaire de Babar", false],
] as const;

const concernedPeople = [
  "يوسف حمادي",
  "Nour Benali",
  "مريم قاسمي",
  "Karim Bensaïd",
  "أحمد بوشارب",
  "Sabrina Khelifi",
] as const;

export async function createSampleRequests(
  client: typeof db | Prisma.TransactionClient,
  adminId: string,
  lawyers: { id: string; firstName: string; lastName: string }[],
  departments: { id: string }[],
  types: { id: string }[],
) {
  const ids: string[] = [];
  for (let i = 0; i < 20; i++) {
    const lawyer = lawyers[i % lawyers.length];
    const createdAt = new Date(Date.now() - (i + 1) * 3600000);
    const status = (
      ["SUBMITTED", "RECEIVED", "FORWARDED", "PROCESSED", "CANCELLED"] as const
    )[i % 5];
    const request = await client.request.create({
      data: {
        createdAt,
        referenceNumber: "PILOT-REQ-" + String(i + 1).padStart(4, "0"),
        lawyerId: lawyer.id,
        submittedById: lawyer.id,
        lawyerNameSnapshot: lawyer.firstName + " " + lawyer.lastName,
        lawyerRegistrationSnapshot: "PILOT-KH-" + String(i % 10 + 1).padStart(3, "0"),
        caseNumber: String(i + 1).padStart(4, "0") + "/2026",
        concernedPersonName: concernedPeople[i % concernedPeople.length],
        typeId: types[Math.floor(i / 2) % types.length].id,
        departmentId: departments[i % departments.length].id,
        status,
        idempotencyKey: randomUUID(),
        payloadHash: "fictional-sample",
      },
    });
    ids.push(request.id);
    await client.requestHistory.create({
      data: {
        createdAt,
        requestId: request.id,
        actorId: lawyer.id,
        newStatus: "SUBMITTED",
      },
    });
    if (status === "FORWARDED" || status === "PROCESSED")
      await client.requestHistory.create({
        data: {
          requestId: request.id,
          actorId: adminId,
          previousStatus: "SUBMITTED",
          newStatus: "RECEIVED",
          changeReason: "بيانات عرض · Données de présentation",
        },
      });
    if (status !== "SUBMITTED")
      await client.requestHistory.create({
        data: {
          requestId: request.id,
          actorId: adminId,
          previousStatus:
            status === "FORWARDED" || status === "PROCESSED"
              ? "RECEIVED"
              : "SUBMITTED",
          newStatus: status,
          changeReason: "بيانات عرض · Données de présentation",
        },
      });
    await client.notification.create({
      data: {
        userId: lawyer.id,
        notificationType: status,
        relatedRequestId: request.id,
        title: "تحديث الطلب · Mise à jour",
        message: "تحديث حول طلبكم · Mise à jour de votre demande",
      },
    });
  }
  await client.reportBatch.create({
    data: {
      generatedById: adminId,
      reportReference: "PILOT-REPORT",
      filterParameters: { sample: true },
      reportBatchRequestreportBatch: {
        create: ids.slice(0, 4).map((requestId) => ({ requestId })),
      },
    },
  });
}
