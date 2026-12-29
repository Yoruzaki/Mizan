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
        DropdownMenuItem(
          value: x.key,
          child: Text(x.value, maxLines: 1, overflow: TextOverflow.ellipsis),
        ),
    ],
    onChanged: values.isEmpty
        ? null
        : (v) {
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
  'caseNumber': tr('رقم القضية', 'N° d’affaire'),
  'concernedPersonName': tr('الاسم الكامل للطرف', 'Personne concernée'),
  'hearingDate': tr('تاريخ الجلسة', 'Audience'),
  'reason': tr('سبب التأجيل', 'Motif du report'),
  'notes': tr('ملاحظات', 'Notes'),
  'changeReason': tr('سبب التعديل', 'Justification'),
};
Widget requestHeading(Data type, String identity) {
  final code = type['code'];
  return Row(
    children: [
      Container(
        width: 54,
        height: 54,
        padding: const EdgeInsets.all(9),
        decoration: BoxDecoration(
          color: code == 'REPORT' ? cream : blue,
          borderRadius: BorderRadius.circular(16),
        ),
        child: code == 'REPORT' || code == 'PLEADING'
            ? Image.asset(
                "assets/brand/${code == 'REPORT' ? 'report' : 'pleading'}.png",
                excludeFromSemantics: true,
              )
            : const Icon(Icons.description_outlined, color: gold),
      ),
      const SizedBox(width: 12),
      Expanded(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [heading(name(type)), caption(identity)],
        ),
      ),
    ],
  );
}

Widget summary(Data x) => paper(
  Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      requestHeading(x['type'], x['lawyerNameSnapshot']),
      for (final k in fields.keys)
        if (x[k] != null && x[k] != '') ...[
          const Divider(height: 24, color: line),
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(flex: 4, child: caption(fields[k]!)),
              const SizedBox(width: 12),
              Expanded(
                flex: 6,
                child: Text(
                  x[k] is Map
                      ? name(x[k])
                      : k == 'hearingDate'
                      ? shortDate(x[k])
                      : x[k],
                  textAlign: TextAlign.end,
                  style: const TextStyle(fontWeight: FontWeight.w700),
                ),
              ),
            ],
          ),
        ],
    ],
  ),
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
  late String? court, department;
  String key = const Uuid().v4();
  String error = '';
  bool busy = false, review = false, checkingIntake = false;
  Data? intake;
  Timer? intakeRefresh;
  Data? receipt, submitted;
  @override
  void initState() {
    super.initState();
    final old = widget.original;
    for (final k in ['caseNumber', 'concernedPersonName', 'notes', 'reason']) {
      values[k] = old?[k];
    }
    intake = widget.data['intake'];
    values['hearingDate'] =
        old?['hearingDate']?.substring(0, 10) ??
        (widget.data['settings']?['lawyerNextDayOnly'] == false
            ? null
            : intake?['targetDate']);
    court = old?['department']['courtId'];
    department = old?['departmentId'];
    if (old == null) {
      intakeRefresh = Timer.periodic(
        const Duration(seconds: 30),
        (_) => refreshIntake(),
      );
    }
  }

  Future<void> refreshIntake() async {
    if (busy || receipt != null) return;
    final selectedCourt = court;
    try {
      final result = await ref
          .read(session.notifier)
          .api(
            'requests/intake-status${selectedCourt == null ? '' : '?courtId=$selectedCourt'}',
          );
      if (mounted && court == selectedCourt) {
        setState(() {
          intake = result as Data;
          if (widget.data['settings']?['lawyerNextDayOnly'] != false) {
            values['hearingDate'] = result['targetDate'];
          }
        });
      }
    } catch (_) {
      // The submission endpoint still validates the deadline and closure.
    }
  }

  @override
  void dispose() {
    intakeRefresh?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final d = widget.data,
        u = ref.watch(session)['user'],
        old = widget.original;
    if (u == null) return const SizedBox();
    if (receipt != null) {
      final r = receipt!;
      return SingleChildScrollView(
        padding: const EdgeInsets.all(20),
        child: Reveal(
          scale: .96,
          child: paper(
            Column(
              children: [
                gap,
                const Reveal(
                  scale: .6,
                  child: Icon(
                    Icons.check_circle_rounded,
                    size: 74,
                    color: success,
                  ),
                ),
                gap,
                heading(tr('تم الحفظ بنجاح', 'Enregistrement confirmé')),
                gap,
                SelectableText(
                  r['referenceNumber'],
                  textDirection: TextDirection.ltr,
                  style: const TextStyle(
                    fontWeight: FontWeight.w800,
                    fontSize: 18,
                    color: blue,
                  ),
                ),
                caption(stamp(r[old == null ? 'createdAt' : 'updatedAt'])),
                gap,
                statusChip(r['status']),
                const SizedBox(height: 28),
                actionButton(
                  tr('التفاصيل', 'Détails'),
                  () => context.go("/request/${r['id']}"),
                ),
              ],
            ),
          ),
        ),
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
        dep =
            departments.where((v) => v['id'] == department).firstOrNull ??
            departments
                .where((v) => v['code'] == 'GENERAL-$court')
                .firstOrNull ??
            (departments.length == 1 ? departments.first : null);
    final hearing =
        cfg['requireHearing'] == true || dep?['hearingRequired'] == true;
    final nextDayOnly =
        old == null && d['settings']?['lawyerNextDayOnly'] != false;
    final intakeClosed = old == null && intake?['closed'] == true;
    final payload = {
      ...values,
      'departmentId': dep?['id'],
      'typeId': widget.type,
      if (old != null) 'version': old['version'],
    };
    return Form(
      key: form,
      child: SingleChildScrollView(
        key: ValueKey(review),
        keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
        padding: const EdgeInsets.fromLTRB(18, 18, 18, 36),
        child: Reveal(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                children: [
                  Expanded(
                    child: heading(
                      review
                          ? tr('تأكيد الطلب', 'Confirmer la demande')
                          : tr('بيانات الطلب', 'Informations'),
                    ),
                  ),
                  caption(
                    review
                        ? tr('الخطوة 2 من 2', 'Étape 2 sur 2')
                        : tr('الخطوة 1 من 2', 'Étape 1 sur 2'),
                  ),
                ],
              ),
              const SizedBox(height: 10),
              TweenAnimationBuilder<double>(
                tween: Tween(begin: review ? 0.5 : 0, end: review ? 1 : .5),
                duration: Duration(milliseconds: motion(context) ? 420 : 0),
                curve: Curves.easeOutCubic,
                builder: (_, v, child) => LinearProgressIndicator(
                  value: v,
                  color: gold,
                  backgroundColor: line,
                  borderRadius: BorderRadius.circular(6),
                ),
              ),
              gap,
              if (review) ...[
                summary({
                  ...payload,
                  'type': type,
                  'court': (d['courts'] as List).firstWhere(
                    (v) => v['id'] == court,
                  ),
                  'province': const {'nameAr': 'خنشلة', 'nameFr': 'Khenchela'},
                  'lawyerNameSnapshot': name(u),
                }),
              ] else ...[
                paper(
                  Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      requestHeading(type, "name(u)"),
                      gap,
                      caption(tr('ولاية خنشلة', 'Wilaya de Khenchela')),
                      dropdown(
                        options(
                          (d['courts'] as List).where(
                            (v) => (d['departments'] as List).any(
                              (dep) =>
                                  dep['courtId'] == v['id'] &&
                                  (dep['departmentRequestTypedepartment']
                                          as List)
                                      .any((t) => t['typeId'] == widget.type),
                            ),
                          ),
                        ),
                        court,
                        fields['court']!,
                        (v) async {
                          setState(() {
                            court = v;
                            department = null;
                            intake = null;
                            checkingIntake = true;
                          });
                          try {
                            final status = await ref
                                .read(session.notifier)
                                .api('requests/intake-status?courtId=$v');
                            if (mounted && court == v) {
                              setState(() {
                                intake = status as Data;
                                if (nextDayOnly) {
                                  values['hearingDate'] = status['targetDate'];
                                }
                                error = '';
                              });
                            }
                          } catch (e) {
                            if (mounted && court == v) {
                              setState(() => error = errorText(e));
                            }
                          } finally {
                            if (mounted && court == v) {
                              setState(() => checkingIntake = false);
                            }
                          }
                        },
                      ),

                      if (dep?['deadline'] != null)
                        Text(
                          "${tr('آخر وقت', 'Heure limite')} ${dep['deadline']}",
                        ),
                      if (nextDayOnly && intake != null)
                        Text(
                          "${tr('طلبات الغد حتى', 'Demandes pour demain jusqu’à')} ${intake!['cutoff']}",
                        ),
                    ],
                  ),
                ),
                gap,
                paper(
                  Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      heading(tr('القضية', 'Affaire')),
                      const SizedBox(height: 8),
                      field(
                        values,
                        'caseNumber',
                        fields['caseNumber']!,
                        icon: Icons.tag_rounded,
                        action: TextInputAction.next,
                      ),
                      field(
                        values,
                        'concernedPersonName',
                        fields['concernedPersonName']!,
                        icon: Icons.person_outline,
                      ),
                      if (nextDayOnly)
                        ListTile(
                          contentPadding: EdgeInsets.zero,
                          title: Text("${fields['hearingDate']} *"),
                          subtitle: Text(
                            values['hearingDate'] == null
                                ? '—'
                                : shortDate(values['hearingDate']),
                          ),
                          leading: const Icon(Icons.event_available_outlined),
                        )
                      else
                        ListTile(
                          contentPadding: EdgeInsets.zero,
                          title: Text(
                            fields['hearingDate']! + (hearing ? ' *' : ''),
                          ),
                          subtitle: Text(
                            values['hearingDate'] == null
                                ? tr('اختر تاريخًا', 'Choisir une date')
                                : shortDate(values['hearingDate']),
                          ),
                          leading: const Icon(Icons.event),
                          onTap: () async {
                            final v = await pickDate(context);
                            if (mounted && v != null) {
                              setState(() => values['hearingDate'] = v);
                            }
                          },
                          trailing: values['hearingDate'] == null
                              ? const Icon(Icons.expand_more)
                              : IconButton(
                                  tooltip: tr('مسح التاريخ', 'Effacer la date'),
                                  icon: const Icon(Icons.close),
                                  onPressed: () => setState(
                                    () => values['hearingDate'] = null,
                                  ),
                                ),
                        ),
                      if (cfg['reason'] == true || cfg['requireReason'] == true)
                        field(
                          values,
                          'reason',
                          fields['reason']! +
                              (cfg['requireReason'] == true
                                  ? ''
                                  : tr(' (اختياري)', ' (facultatif)')),
                          required: cfg['requireReason'] == true,
                        ),
                      field(
                        values,
                        'notes',
                        fields['notes']! +
                            (cfg['requireNotes'] == true
                                ? ''
                                : tr(' (اختياري)', ' (facultatif)')),
                        required: cfg['requireNotes'] == true,
                        lines: 3,
                      ),
                      if (old != null)
                        field(values, 'changeReason', fields['changeReason']!),
                    ],
                  ),
                ),
              ],
              gap,
              if (error.isNotEmpty) feedback(error),
              if (intakeClosed)
                feedback(
                  tr(
                    'أُغلق استقبال طلبات الغد لهذه المحكمة',
                    'Le dépôt pour demain est clôturé pour ce tribunal',
                  ),
                ),
              actionButton(
                review
                    ? tr('تأكيد وإرسال', 'Confirmer et envoyer')
                    : tr('مراجعة', 'Vérifier'),
                busy ||
                        checkingIntake ||
                        intakeClosed ||
                        (old == null && intake == null)
                    ? null
                    : () async {
                        if (!review) {
                          FocusScope.of(context).unfocus();
                          if (!form.currentState!.validate()) {
                            setState(
                              () => error = tr(
                                'يرجى إكمال الحقول المطلوبة',
                                'Complétez les champs obligatoires.',
                              ),
                            );
                            return;
                          }
                          if (dep == null) {
                            setState(
                              () => error = tr(
                                'المحكمة غير متاحة',
                                'Tribunal indisponible',
                              ),
                            );
                            return;
                          }
                          if (hearing && values['hearingDate'] == null) {
                            setState(
                              () => error = tr(
                                'يرجى تحديد تاريخ الجلسة',
                                'Indiquez la date de l’audience.',
                              ),
                            );
                            return;
                          }
                          setState(() {
                            review = true;
                            error = '';
                          });
                          return;
                        }
                        if (submitted != null &&
                            !mapEquals(submitted, payload)) {
                          key = const Uuid().v4();
                        }
                        submitted = payload;
                        setState(() {
                          busy = true;
                          error = '';
                        });
                        try {
                          final result = await ref
                              .read(session.notifier)
                              .api(
                                old == null
                                    ? 'requests'
                                    : "requests/${old['id']}",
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
                icon: review ? Icons.send_rounded : Icons.arrow_forward_rounded,
              ),
              if (review)
                TextButton(
                  onPressed: busy
                      ? null
                      : () => setState(() {
                          review = false;
                          error = '';
                        }),
                  child: Text(tr('رجوع', 'Retour')),
                ),
            ],
          ),
        ),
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
        const SizedBox(height: 8),
        Wrap(
          alignment: WrapAlignment.spaceBetween,
          crossAxisAlignment: WrapCrossAlignment.center,
          spacing: 10,
          runSpacing: 6,
          children: [caption(stamp(x['createdAt'])), statusChip(x['status'])],
        ),
        gap,
        summary({
          ...x,
          'court': x['department']['court'],
          'province': x['department']['court']['province'],
        }),
        gap,
        heading(tr('مسار الطلب', 'Historique')),
        for (final h in x['requestHistoryrequest'])
          ListTile(
            contentPadding: EdgeInsets.zero,
            leading: iconBox(Icons.history, fg: ochre, bg: cream),
            title: Text(states[h['newStatus']]!),
            subtitle: Text(
              "${stamp(h['createdAt'])} ${h['remark'] ?? ''} ${h['changeReason'] ?? ''}",
            ),
          ),
        for (final h in x['requestRevisionrequest'])
          ListTile(
            contentPadding: EdgeInsets.zero,
            leading: iconBox(Icons.edit_outlined),
            title: Text(h['modificationReason']),
            subtitle: Text(stamp(h['createdAt'])),
          ),
        if (x['status'] == 'SUBMITTED') ...[
          if (p['allowEdit'] == true)
            FilledButton(
              onPressed: () => context.push("/form/${x['typeId']}", extra: x),
              child: Text(tr('تعديل', 'Modifier')),
            ),
          if (p['allowCancel'] == true)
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
                style: const TextStyle(color: red),
              ),
            ),
        ],
      ],
    );
  }
}
