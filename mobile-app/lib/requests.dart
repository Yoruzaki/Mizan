part of 'app.dart';

Map<String, String> options(Iterable items) => {
  for (final x in items) x['id'] as String: name(x),
};
Widget dropdown(
  Map<String, String> values,
  String? value,
  String label,
  ValueChanged<String> change,
) => Padding(
  padding: const EdgeInsets.symmetric(vertical: 8),
  child: DropdownButtonFormField<String>(
    key: ValueKey('$label$value'),
    isExpanded: true,
    initialValue: values.containsKey(value) ? value : null,
    decoration: InputDecoration(labelText: label),
    items: [
      for (final x in values.entries)
        DropdownMenuItem(value: x.key, child: Text(x.value)),
    ],
    onChanged: (v) {
      if (v != null) change(v);
    },
    validator: (v) => v == null ? tr('حقل مطلوب', 'Champ obligatoire') : null,
  ),
);
Future<String?> pickDate(BuildContext context) async => (await showDatePicker(
  context: context,
  firstDate: DateTime(1900),
  lastDate: DateTime(2200),
))?.toIso8601String().substring(0, 10);
Map<String, String> get fields => {
  'province': tr('الولاية', 'Wilaya'),
  'court': tr('المحكمة', 'Tribunal'),
  'department': tr('القسم', 'Section'),
  'caseNumber': tr('رقم القضية', 'N° d’affaire'),
  'concernedPersonName': tr('الاسم الكامل للمعني', 'Personne concernée'),
  'hearingDate': tr('تاريخ الجلسة', 'Audience'),
  'reason': tr('سبب التأجيل', 'Motif du report'),
  'notes': tr('ملاحظات', 'Notes'),
  'changeReason': tr('سبب التعديل', 'Justification'),
};
Widget summary(Data x) => Column(
  crossAxisAlignment: CrossAxisAlignment.start,
  children: [
    heading(name(x['type'])),
    Text(x['lawyerNameSnapshot']),
    for (final k in fields.keys)
      if (x[k] != null && x[k] != '')
        ListTile(
          contentPadding: EdgeInsets.zero,
          title: Text(fields[k]!),
          subtitle: Text(
            x[k] is Map
                ? name(x[k])
                : k == 'hearingDate'
                ? x[k].substring(0, 10)
                : x[k],
          ),
        ),
  ],
);

class RequestForm extends ConsumerStatefulWidget {
  final Data data;
  final String type;
  final Data? original;
  const RequestForm(this.data, this.type, this.original, {super.key});
  @override
  ConsumerState<RequestForm> createState() => _RequestFormState();
}

class _RequestFormState extends ConsumerState<RequestForm> {
  final form = GlobalKey<FormState>();
  final values = <String, dynamic>{};
  late String? province, court, department;
  String key = const Uuid().v4();
  String error = '';
  bool busy = false, review = false;
  Data? receipt;
  @override
  void initState() {
    super.initState();
    final old = widget.original;
    for (final k in ['caseNumber', 'concernedPersonName', 'notes', 'reason']) {
      values[k] = old?[k];
    }
    values['hearingDate'] = old?['hearingDate']?.substring(0, 10);
    province =
        old?['department']['court']['provinceId'] ??
        ref.read(session)['user']['profile']['provinceId'] ??
        widget.data['settings']['defaultProvince'];
    court = old?['department']['courtId'];
    department = old?['departmentId'];
  }

  @override
  Widget build(BuildContext context) {
    final d = widget.data,
        u = ref.watch(session)['user'],
        old = widget.original;
    if (u == null) return const SizedBox();
    if (receipt != null) {
      final r = receipt!;
      return ListView(
        padding: const EdgeInsets.all(24),
        children: [
          const Icon(Icons.check_circle, size: 70, color: Color(0xff16835d)),
          heading(tr('تم الحفظ بنجاح', 'Enregistrement confirmé')),
          Text(r['referenceNumber']),
          Text(stamp(r[old == null ? 'createdAt' : 'updatedAt'])),
          Text(states[r['status']]!),
          FilledButton(
            onPressed: () => context.go("/request/${r['id']}"),
            child: Text(tr('التفاصيل', 'Détails')),
          ),
        ],
      );
    }
    final type = (d['types'] as List)
        .where((v) => v['id'] == widget.type)
        .firstOrNull;
    if (type == null) {
      return Center(child: Text(tr('نوع غير متاح', 'Type indisponible')));
    }
    final cfg = type['configuration'],
        departments = (d['departments'] as List).where(
          (v) =>
              v['courtId'] == court &&
              (v['departmentRequestTypedepartment'] as List).any(
                (t) => t['typeId'] == widget.type,
              ),
        ),
        dep = departments.where((v) => v['id'] == department).firstOrNull;
    final hearing =
        cfg['requireHearing'] == true || dep?['hearingRequired'] == true;
    final payload = {
      ...values,
      'departmentId': department,
      'typeId': widget.type,
      if (old != null) 'version': old['version'],
    };
    return Form(
      key: form,
      child: ListView(
        padding: const EdgeInsets.all(20),
        children: [
          if (review) ...[
            heading(tr('تأكيد الطلب', 'Confirmer la demande')),
            summary({
              ...payload,
              'type': type,
              'department': dep,
              'court': (d['courts'] as List).firstWhere(
                (v) => v['id'] == court,
              ),
              'province': (d['provinces'] as List).firstWhere(
                (v) => v['id'] == province,
              ),
              'lawyerNameSnapshot': name(u),
            }),
          ] else ...[
            heading(name(type)),
            Text("${name(u)} · ${u['profile']['registrationNumber']}"),
            dropdown(
              options(d['provinces']),
              province,
              fields['province']!,
              (v) => setState(() {
                province = v;
                court = department = null;
              }),
            ),
            dropdown(
              options(
                (d['courts'] as List).where((x) => x['provinceId'] == province),
              ),
              court,
              fields['court']!,
              (v) => setState(() {
                court = v;
                department = null;
              }),
            ),
            dropdown(
              options(departments),
              department,
              fields['department']!,
              (v) => setState(() => department = v),
            ),
            if (dep?['deadline'] != null)
              Text("${tr('آخر وقت', 'Heure limite')} ${dep['deadline']}"),
            field(values, 'caseNumber', fields['caseNumber']!),
            field(
              values,
              'concernedPersonName',
              fields['concernedPersonName']!,
            ),
            ListTile(
              title: Text(fields['hearingDate']! + (hearing ? ' *' : '')),
              subtitle: Text(values['hearingDate'] ?? '—'),
              leading: const Icon(Icons.event),
              onTap: () async {
                final v = await pickDate(context);
                if (mounted && v != null) {
                  setState(() => values['hearingDate'] = v);
                }
              },
              trailing: IconButton(
                icon: const Icon(Icons.close),
                onPressed: () => setState(() => values['hearingDate'] = null),
              ),
            ),
            if (cfg['reason'] == true || cfg['requireReason'] == true)
              field(
                values,
                'reason',
                fields['reason']!,
                required: cfg['requireReason'] == true,
              ),
            field(
              values,
              'notes',
              fields['notes']!,
              required: cfg['requireNotes'] == true,
              lines: 3,
            ),
            if (old != null)
              field(values, 'changeReason', fields['changeReason']!),
          ],
          if (error.isNotEmpty)
            Text(error, style: const TextStyle(color: Colors.red)),
          const SizedBox(height: 12),
          FilledButton(
            onPressed: busy
                ? null
                : () async {
                    if (!review) {
                      if (!form.currentState!.validate()) return;
                      if (hearing && values['hearingDate'] == null) {
                        setState(() => error = fields['hearingDate']!);
                        return;
                      }
                      setState(() {
                        review = true;
                        error = '';
                      });
                      return;
                    }
                    setState(() => busy = true);
                    try {
                      final result = await ref
                          .read(session.notifier)
                          .api(
                            old == null ? 'requests' : "requests/${old['id']}",
                            body: payload,
                            key: old == null ? key : null,
                            patch: old != null,
                          );
                      if (mounted) setState(() => receipt = result as Data);
                    } catch (e) {
                      if (mounted) setState(() => error = errorText(e));
                    } finally {
                      if (mounted) setState(() => busy = false);
                    }
                  },
            child: Text(
              busy
                  ? '…'
                  : review
                  ? tr('تأكيد وإرسال', 'Confirmer et envoyer')
                  : tr('مراجعة', 'Vérifier'),
            ),
          ),
          if (review)
            TextButton(
              onPressed: busy
                  ? null
                  : () => setState(() {
                      review = false;
                      key = const Uuid().v4();
                      error = '';
                    }),
              child: Text(tr('رجوع', 'Retour')),
            ),
        ],
      ),
    );
  }
}

class Details extends ConsumerWidget {
  final Data data;
  final Future<void> Function() refresh;
  const Details(this.data, this.refresh, {super.key});
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final x = data['item'], p = data['settings'];
    return ListView(
      padding: const EdgeInsets.all(20),
      children: [
        heading(x['referenceNumber']),
        Text("${stamp(x['createdAt'])} · ${states[x['status']]}"),
        summary({
          ...x,
          'court': x['department']['court'],
          'province': x['department']['court']['province'],
        }),
        heading(tr('مسار الطلب', 'Historique')),
        for (final h in x['requestHistoryrequest'])
          ListTile(
            leading: const Icon(Icons.timeline, color: gold),
            title: Text(states[h['newStatus']]!),
            subtitle: Text(
              "${stamp(h['createdAt'])} ${h['remark'] ?? ''} ${h['changeReason'] ?? ''}",
            ),
          ),
        for (final h in x['requestRevisionrequest'])
          ListTile(
            leading: const Icon(Icons.edit),
            title: Text(h['modificationReason']),
            subtitle: Text(stamp(h['createdAt'])),
          ),
        if (x['status'] == 'SUBMITTED') ...[
          if (p['allowEdit'])
            FilledButton(
              onPressed: () => context.push("/form/${x['typeId']}", extra: x),
              child: Text(tr('تعديل', 'Modifier')),
            ),
          if (p['allowCancel'])
            TextButton(
              onPressed: () async {
                String reason = '';
                final yes = await showDialog<bool>(
                  context: context,
                  builder: (ctx) => AlertDialog(
                    title: Text(tr('سبب الإلغاء', 'Motif d’annulation')),
                    content: TextField(onChanged: (v) => reason = v.trim()),
                    actions: [
                      TextButton(
                        onPressed: () => Navigator.pop(ctx, false),
                        child: Text(tr('رجوع', 'Retour')),
                      ),
                      TextButton(
                        onPressed: () {
                          if (reason.isNotEmpty) Navigator.pop(ctx, true);
                        },
                        child: Text(tr('تأكيد', 'Confirmer')),
                      ),
                    ],
                  ),
                );
                if (yes == true) {
                  try {
                    await ref
                        .read(session.notifier)
                        .api(
                          "requests/${x['id']}/cancel",
                          body: {
                            'version': x['version'],
                            'changeReason': reason,
                          },
                        );
                    await refresh();
                  } catch (e) {
                    if (context.mounted) {
                      ScaffoldMessenger.of(context)
                          .showSnackBar(SnackBar(content: Text(errorText(e))));
                    }
                  }
                }
              },
              child: Text(
                tr('إلغاء الطلب', 'Annuler la demande'),
                style: const TextStyle(color: Colors.red),
              ),
            ),
        ],
      ],
    );
  }
}
