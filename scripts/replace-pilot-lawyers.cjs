// One-time, operator-run replacement for the local pilot. Never include source data in Git.
const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');
const { randomUUID } = require('node:crypto');
const { parse } = createRequire(path.join(__dirname, '../backend/package.json'))('csv-parse/sync');
const { db, password, temporaryPassword } = require('../backend/dist/core');
const { person } = require('../backend/dist/modules/users/users');

async function main() {
  const source = process.env.MIZAN_STAGE;
  const privateDir = process.env.MIZAN_PRIVATE_DIR;
  const database = new URL(process.env.DATABASE_URL || 'postgresql://invalid/invalid');
  if (process.env.NODE_ENV !== 'pilot' || database.hostname !== '127.0.0.1' ||
      database.port !== '55439' || database.pathname !== '/mizan_pilot' ||
      !source || !privateDir || !['--check', '--apply'].includes(process.argv[2])) {
    throw Error('Local pilot, staged file and explicit mode required');
  }
  const [header, ...rows] = parse(fs.readFileSync(source, 'utf8').replace(/^\uFEFF/, ''), {
    skip_empty_lines: true, columns: false, relax_quotes: false,
  });
  const expected = ['registration_number', 'first_name_ar', 'last_name_ar',
    'first_name_fr', 'last_name_fr', 'phone', 'email', 'username'];
  if (JSON.stringify(header) !== JSON.stringify(expected) || rows.length !== 353) {
    throw Error('Unexpected source columns or row count');
  }
  const seen = new Set();
  const lawyers = rows.map((row, i) => {
    if (row.length !== expected.length) throw Error('Invalid source row ' + (i + 2));
    const values = Object.fromEntries(expected.map((key, index) => [key, row[index]]));
    const parsed = person.safeParse({
      username: values.username,
      registrationNumber: values.registration_number,
      firstName: values.first_name_ar,
      lastName: values.last_name_ar,
      firstNameFr: values.first_name_fr,
      lastNameFr: values.last_name_fr,
      phone: values.phone || null,
      email: values.email || null,
    });
    if (!parsed.success || !/^\d{9}$/.test(values.registration_number) ||
        !/^avocat-\d{4}$/.test(values.username)) throw Error('Invalid source row ' + (i + 2));
    for (const key of [values.username, values.registration_number]) {
      if (seen.has(key)) throw Error('Duplicate source key at row ' + (i + 2));
      seen.add(key);
    }
    return parsed.data;
  });
  const [existingLawyers, existingRequests, admin, province, collidingUsers, collidingProfiles] =
    await Promise.all([
      db.user.count({ where: { role: 'LAWYER', deletedAt: null } }),
      db.request.count(),
      db.user.findMany({ where: { role: 'ADMIN', deletedAt: null, isActive: true }, select: { id: true } }),
      db.province.findUnique({ where: { code: '40' }, select: { id: true } }),
      db.user.count({ where: { username: { in: lawyers.map(x => x.username) } } }),
      db.lawyerProfile.count({ where: { registrationNumber: { in: lawyers.map(x => x.registrationNumber) } } }),
    ]);
  if (existingLawyers !== 12 || existingRequests !== 21 || admin.length !== 1 ||
      !province || collidingUsers || collidingProfiles) {
    throw Error('Pilot contents changed; replacement stopped before editing');
  }
  if (process.argv[2] === '--check') {
    console.log(JSON.stringify({ sourceLawyers: lawyers.length, existingLawyers,
      existingRequests, collisions: collidingUsers + collidingProfiles }));
    return;
  }
  const credentials = [];
  const accounts = [];
  for (const lawyer of lawyers) {
    const temporary = temporaryPassword();
    credentials.push({ username: lawyer.username, temporary,
      nameAr: lawyer.firstName + ' ' + lawyer.lastName,
      nameFr: lawyer.firstNameFr + ' ' + lawyer.lastNameFr });
    accounts.push({ ...lawyer, passwordHash: await password(temporary) });
  }
  const pending = path.join(privateDir, 'lawyer-credentials-353.pending.json');
  const ready = path.join(privateDir, 'lawyer-credentials-353.json');
  if (fs.existsSync(pending) || fs.existsSync(ready)) throw Error('Credential handoff file already exists');
  fs.writeFileSync(pending, JSON.stringify(credentials), { mode: 0o600, flag: 'wx' });
  try {
    await db.$transaction(async tx => {
      if (await tx.user.count({ where: { role: 'LAWYER', deletedAt: null } }) !== 12 ||
          await tx.request.count() !== 21) throw Error('Pilot contents changed during preparation');
      await tx.reportBatchRequest.deleteMany();
      await tx.reportBatch.deleteMany();
      await tx.notification.deleteMany();
      await tx.requestRevision.deleteMany();
      await tx.requestHistory.deleteMany();
      await tx.request.deleteMany();
      await tx.importBatch.deleteMany();
      const now = new Date();
      const old = await tx.user.findMany({ where: { role: 'LAWYER', deletedAt: null }, select: { id: true } });
      await tx.refreshSession.updateMany({ where: { userId: { in: old.map(x => x.id) }, revokedAt: null }, data: { revokedAt: now } });
      await tx.user.updateMany({ where: { id: { in: old.map(x => x.id) } }, data: { deletedAt: now, isActive: false } });
      const created = await tx.user.createManyAndReturn({
        data: accounts.map(x => ({ username: x.username, firstName: x.firstName,
          lastName: x.lastName, phone: x.phone, email: x.email,
          passwordHash: x.passwordHash, role: 'LAWYER' })),
        select: { id: true, username: true },
      });
      const ids = new Map(created.map(x => [x.username, x.id]));
      await tx.lawyerProfile.createMany({ data: accounts.map(x => ({
        userId: ids.get(x.username), registrationNumber: x.registrationNumber,
        firstNameAr: x.firstName, lastNameAr: x.lastName,
        firstNameFr: x.firstNameFr, lastNameFr: x.lastNameFr,
        provinceId: province.id,
      })) });
      const batch = await tx.importBatch.create({ data: {
        importedById: admin[0].id,
        originalFilename: path.basename(source).slice(0, 200),
        totalRecords: accounts.length, successfulRecords: accounts.length,
        failedRecords: 0,
        report: { source: 'partial-recovery-approved', rows: accounts.length },
      } });
      await tx.$executeRawUnsafe('ALTER SEQUENCE request_reference RESTART WITH 1');
      await tx.auditLog.create({ data: {
        actorId: admin[0].id, action: 'PILOT_LAWYERS_REPLACED',
        entityType: 'ImportBatch', entityId: batch.id,
        requestCorrelationId: randomUUID(),
        metadata: { previousLawyers: old.length, removedRequests: existingRequests,
          importedLawyers: accounts.length },
      } });
    }, { isolationLevel: 'Serializable', timeout: 120000 });
    fs.renameSync(pending, ready);
    console.log(JSON.stringify({ imported: accounts.length, removedLawyers: existingLawyers,
      removedRequests: existingRequests, credentials: ready }));
  } catch (error) {
    console.error('Replacement failed; verify database counts before deleting the pending handoff.');
    throw error;
  }
}

main().catch(error => { console.error(error.message); process.exitCode = 1; })
  .finally(() => db.$disconnect());
