part of 'app.dart';

class Screen extends ConsumerStatefulWidget {
  final String kind;
  final String? id, status;
  final Data? original;
  const Screen(this.kind, {this.id, this.status, this.original, super.key});
  @override
  ConsumerState<Screen> createState() => _ScreenState();
}

class _ScreenState extends ConsumerState<Screen> {
  static const notificationPageSize = 10;
  late final Session a;
  late Future<Data> future;
  final filters = <String, String>{};
  int page = 1;
  @override
  void initState() {
    super.initState();
    a = ref.read(session.notifier);
    if (widget.status != null) filters['status'] = widget.status!;
    future = load();
  }

  Future<Data> load() async {
    final kind = widget.kind;
    final paths = <String, String>{
      if (kind == 'home') ...{
        'stats': 'statistics',
        'list': 'requests/me?limit=5',
        'notifications': 'notifications?limit=1',
      },
      if (kind == 'history')
        'list':
            'requests/me?${Uri(queryParameters: {...filters, 'page': '$page'}).query}',
      if (kind == 'details') 'item': 'requests/${widget.id}',
      if (kind == 'alerts')
        'list': 'notifications?page=$page&limit=$notificationPageSize',
      if (kind == 'form' || kind == 'history' || kind == 'home') ...{
        'types': 'request-types',
        'departments': 'departments',
      },
      if (kind == 'form' || kind == 'history') 'courts': 'courts',
      if (kind == 'form' || kind == 'details') 'settings': 'settings',
      if (kind == 'form') 'intake': 'requests/intake-status',
    };
    final values = await Future.wait(paths.values.map((path) => a.api(path)));
    return Data.fromIterables(paths.keys, values);
  }

  Future<void> reload() async {
    setState(() {
      future = load();
    });
    try {
      await future;
    } catch (_) {}
  }

  Future<void> visit(String path) async {
    await context.push(path);
    if (mounted) reload();
  }

  Future<void> tapItem(Data x) async {
    final alert = widget.kind == 'alerts';
    try {
      if (alert && x['readAt'] == null) {
        await a.api("notifications/${x['id']}", body: {}, patch: true);
      }
      final id = alert ? x['relatedRequestId'] : x['id'];
      if (!mounted) return;
      if (id != null) {
        await visit('/request/$id');
      } else {
        await reload();
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(errorText(e))));
      }
    }
  }

  Future<void> readAllNotifications() async {
    try {
      await a.api('notifications/read-all', body: {}, patch: true);
      if (mounted) await reload();
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(errorText(e))));
      }
    }
  }

  Future<void> filterSheet(Data d) async {
    final f = Map<String, String>.from(filters);
    final applied = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      showDragHandle: true,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, set) {
          return SingleChildScrollView(
            padding: EdgeInsets.fromLTRB(
              22,
              0,
              22,
              28 + MediaQuery.viewInsetsOf(ctx).bottom,
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                heading(tr('بحث وتصفية', 'Recherche et filtres')),
                gap,
                TextFormField(
                  initialValue: f['q'],
                  onChanged: (q) => f['q'] = q,
                  decoration: InputDecoration(
                    prefixIcon: const Icon(Icons.search),
                    labelText: tr('القضية أو المرجع', 'Affaire ou référence'),
                  ),
                ),
                const SizedBox(height: 8),
                for (final key in ['courtId', 'typeId', 'status'])
                  dropdown(
                    key == 'status'
                        ? states
                        : options(key == 'courtId' ? d['courts'] : d['types']),
                    f[key],
                    {
                      'courtId': fields['court']!,
                      'typeId': tr('النوع', 'Type'),
                      'status': tr('الحالة', 'État'),
                    }[key]!,
                    (v) => set(() {
                      f[key] = v;
                    }),
                  ),
                ListTile(
                  contentPadding: EdgeInsets.zero,
                  leading: const Icon(Icons.event_outlined),
                  title: Text(f['from'] ?? tr('تاريخ الإرسال', 'Date d’envoi')),
                  trailing: f['from'] == null
                      ? null
                      : IconButton(
                          onPressed: () => set(() {
                            f.remove('from');
                            f.remove('to');
                          }),
                          icon: const Icon(Icons.close),
                        ),
                  onTap: () async {
                    final v = await pickDate(ctx);
                    if (ctx.mounted && v != null) {
                      set(() => f['from'] = f['to'] = v);
                    }
                  },
                ),
                gap,
                actionButton(tr('عرض النتائج', 'Afficher les résultats'), () {
                  final q = (f['q'] ?? '').trim();
                  f.remove('q');
                  if (q.isNotEmpty) f['q'] = q;
                  Navigator.pop(ctx, true);
                }, icon: Icons.search),
                TextButton(
                  onPressed: () {
                    f.clear();
                    Navigator.pop(ctx, true);
                  },
                  child: Text(tr('مسح الفلاتر', 'Effacer les filtres')),
                ),
              ],
            ),
          );
        },
      ),
    );
    if (applied == true && mounted) {
      filters
        ..clear()
        ..addAll(f);
      page = 1;
      reload();
    }
  }

  @override
  Widget build(BuildContext context) {
    final u = ref.watch(session)['user'];
    if (u == null) return const SizedBox();
    final k = widget.kind, idx = ['home', 'history', 'alerts'].indexOf(k);
    final title = switch (k) {
      'history' => tr('طلباتي', 'Mes demandes'),
      'alerts' => tr('الإشعارات', 'Notifications'),
      'form' =>
        widget.original == null
            ? tr('طلب جديد', 'Nouvelle demande')
            : tr('تعديل الطلب', 'Modifier la demande'),
      _ => tr('تفاصيل الطلب', 'Détails'),
    };
    return Scaffold(
      appBar: idx == 0
          ? null
          : AppBar(
              automaticallyImplyLeading: false,
              leading: idx < 0
                  ? BackButton(
                      onPressed: () =>
                          context.canPop() ? context.pop() : context.go('/'),
                    )
                  : null,
              title: Text(title),
              actions: k == 'alerts'
                  ? [
                      IconButton(
                        tooltip: tr(
                          'تعليم الكل كمقروء',
                          'Tout marquer comme lu',
                        ),
                        icon: const Icon(Icons.done_all),
                        onPressed: readAllNotifications,
                      ),
                    ]
                  : null,
            ),
      bottomNavigationBar: idx < 0 ? null : Tabs(idx),
      body: FutureBuilder<Data>(
        future: future,
        builder: (context, s) {
          if (s.connectionState != ConnectionState.done) {
            return const _Skeleton();
          }
          if (s.hasError) {
            return Center(
              child: Padding(
                padding: const EdgeInsets.all(28),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    const Icon(
                      Icons.cloud_off_outlined,
                      size: 44,
                      color: muted,
                    ),
                    gap,
                    Text(errorText(s.error!), textAlign: TextAlign.center),
                    gap,
                    OutlinedButton.icon(
                      onPressed: reload,
                      icon: const Icon(Icons.refresh),
                      label: Text(tr('تحديث', 'Actualiser')),
                    ),
                  ],
                ),
              ),
            );
          }
          final d = s.data!;
          if (k == 'form') return RequestForm(d, widget.id!, widget.original);
          if (k == 'details') return Details(d, reload);
          final items = d['list']['items'] as List;
          final total = d['list']['total'] as int;
          return AnnotatedRegion<SystemUiOverlayStyle>(
            value: idx == 0
                ? SystemUiOverlayStyle.light
                : SystemUiOverlayStyle.dark,
            child: RefreshIndicator(
              onRefresh: reload,
              child: ListView(
                physics: const AlwaysScrollableScrollPhysics(),
                padding: EdgeInsets.zero,
                children: [
                  if (k == 'home') ...[
                    _Welcome(d, u),
                    Padding(
                      padding: const EdgeInsets.fromLTRB(20, 18, 20, 0),
                      child: Reveal(
                        delay: 40,
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            heading(tr('طلب جديد', 'Nouvelle demande')),
                            const SizedBox(height: 12),
                            _Actions(d, visit),
                            const SizedBox(height: 12),
                            Row(
                              mainAxisAlignment: MainAxisAlignment.spaceBetween,
                              children: [
                                Flexible(
                                  child: heading(
                                    tr('آخر الطلبات', 'Demandes récentes'),
                                  ),
                                ),
                                TextButton(
                                  onPressed: () => context.go('/history'),
                                  child: Text(
                                    tr('عرض الكل', 'Tout voir'),
                                    style: const TextStyle(
                                      color: ochre,
                                      fontWeight: FontWeight.w700,
                                    ),
                                  ),
                                ),
                              ],
                            ),
                          ],
                        ),
                      ),
                    ),
                  ] else if (k == 'history')
                    Padding(
                      padding: const EdgeInsets.fromLTRB(20, 6, 20, 12),
                      child: Row(
                        children: [
                          Expanded(
                            child: OutlinedButton.icon(
                              onPressed: () => filterSheet(d),
                              icon: const Icon(Icons.tune_rounded),
                              label: Text(
                                tr('بحث وتصفية', 'Recherche et filtres'),
                              ),
                            ),
                          ),
                          if (filters.isNotEmpty)
                            IconButton(
                              tooltip: tr('مسح', 'Effacer'),
                              onPressed: () {
                                filters.clear();
                                page = 1;
                                reload();
                              },
                              icon: const Icon(Icons.filter_alt_off_outlined),
                            ),
                        ],
                      ),
                    ),
                  if (k == 'history' && filters.isNotEmpty)
                    Padding(
                      padding: const EdgeInsetsDirectional.fromSTEB(
                        22,
                        0,
                        22,
                        8,
                      ),
                      child: caption(
                        [
                          states[filters['status']],
                          filters['q'],
                          filters['from'],
                          tr('$total نتيجة', '$total résultat(s)'),
                        ].whereType<String>().join('  ·  '),
                      ),
                    ),
                  if (items.isEmpty)
                    Padding(
                      padding: const EdgeInsets.all(24),
                      child: Column(
                        children: [
                          iconBox(
                            k == 'alerts'
                                ? Icons.notifications_none
                                : Icons.inbox_outlined,
                            bg: Colors.white,
                            size: 56,
                          ),
                          gap,
                          caption(
                            k == 'alerts'
                                ? tr('لا توجد إشعارات', 'Aucune notification')
                                : tr('لا توجد طلبات', 'Aucune demande'),
                          ),
                        ],
                      ),
                    ),
                  for (final (i, x) in items.indexed)
                    Padding(
                      padding: const EdgeInsets.fromLTRB(20, 0, 20, 10),
                      child: Reveal(
                        delay: math.min(i, 4) * 40,
                        child: _Record(
                          x,
                          alert: k == 'alerts',
                          tap: () => tapItem(x),
                        ),
                      ),
                    ),
                  if (idx != 0 &&
                      total > (k == 'alerts' ? notificationPageSize : 25))
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceEvenly,
                      children: [
                        IconButton(
                          onPressed: page > 1
                              ? () {
                                  page--;
                                  reload();
                                }
                              : null,
                          icon: const Icon(Icons.arrow_back),
                        ),
                        Text(
                          '$page / ${(total / (k == 'alerts' ? notificationPageSize : 25)).ceil()}',
                        ),
                        IconButton(
                          onPressed:
                              page *
                                      (k == 'alerts'
                                          ? notificationPageSize
                                          : 25) <
                                  total
                              ? () {
                                  page++;
                                  reload();
                                }
                              : null,
                          icon: const Icon(Icons.arrow_forward),
                        ),
                      ],
                    ),
                  gap,
                ],
              ),
            ),
          );
        },
      ),
    );
  }
}

class _Skeleton extends StatelessWidget {
  const _Skeleton();
  @override
  Widget build(BuildContext context) => SafeArea(
    child: ListView(
      padding: const EdgeInsets.all(20),
      children: [
        LinearProgressIndicator(
          value: motion(context) ? null : 1,
          color: gold,
          minHeight: 2,
        ),
        gap,
        for (int i = 0; i < 4; i++)
          Padding(
            padding: const EdgeInsets.only(bottom: 14),
            child: paper(SizedBox(height: i == 0 ? 125 : 62)),
          ),
      ],
    ),
  );
}

class _Welcome extends StatelessWidget {
  final Data data, user;
  const _Welcome(this.data, this.user);
  @override
  Widget build(BuildContext context) {
    final unread = data['notifications']['unread'] as int? ?? 0;
    final status = data['stats']['status'] as List;
    return Stack(
      children: [
        Positioned.fill(
          bottom: 43,
          child: Container(
            decoration: const BoxDecoration(
              color: navy,
              borderRadius: BorderRadius.vertical(bottom: Radius.circular(28)),
            ),
          ),
        ),
        const PositionedDirectional(
          end: -84,
          width: 280,
          bottom: 60,
          child: Architecture(opacity: .25),
        ),
        SafeArea(
          bottom: false,
          child: Padding(
            padding: const EdgeInsets.fromLTRB(20, 10, 20, 0),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    const Brand(),
                    const SizedBox(width: 10),
                    wordmark(24),
                    const Spacer(),
                    IconButton.filledTonal(
                      style: IconButton.styleFrom(
                        backgroundColor: Colors.white.withValues(alpha: .09),
                        foregroundColor: Colors.white,
                      ),
                      tooltip: tr('الإشعارات', 'Notifications'),
                      onPressed: () => context.go('/alerts'),
                      icon: Badge(
                        isLabelVisible: unread > 0,
                        backgroundColor: gold,
                        textColor: navy,
                        label: Text(unread > 99 ? '99+' : '$unread'),
                        child: const Icon(Icons.notifications_outlined),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 19),
                Reveal(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        tr('مرحبًا بك،', 'Bienvenue,'),
                        style: const TextStyle(
                          color: gold,
                          fontWeight: FontWeight.w600,
                          fontSize: 15,
                        ),
                      ),
                      Text(
                        name(user),
                        style: const TextStyle(
                          color: Colors.white,
                          fontWeight: FontWeight.w800,
                          fontSize: 24,
                          height: 1.5,
                        ),
                      ),
                      const SizedBox(height: 5),
                      Row(
                        children: [
                          const Icon(
                            Icons.badge_outlined,
                            size: 17,
                            color: Colors.white70,
                          ),
                          const SizedBox(width: 6),
                          Flexible(
                            child: Text(
                              "${tr('اسم المستخدم', 'Identifiant')}  ${user['username']}",
                              style: const TextStyle(
                                color: Color(0xffd3deea),
                                fontSize: 13,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 21),
                paper(
                  IntrinsicHeight(
                    child: Row(
                      children: [
                        for (final k in ['SUBMITTED', 'RECEIVED']) ...[
                          if (k == 'RECEIVED')
                            const VerticalDivider(
                              width: 1,
                              indent: 18,
                              endIndent: 18,
                            ),
                          Expanded(
                            child: Material(
                              color: Colors.transparent,
                              child: InkWell(
                                borderRadius: rounded,
                                onTap: () => context.go('/history?status=$k'),
                                child: Padding(
                                  padding: const EdgeInsets.symmetric(
                                    horizontal: 10,
                                    vertical: 15,
                                  ),
                                  child: _Count(
                                    k,
                                    status
                                            .where((x) => x['status'] == k)
                                            .firstOrNull?['_count'] ??
                                        0,
                                  ),
                                ),
                              ),
                            ),
                          ),
                        ],
                      ],
                    ),
                  ),
                  padding: EdgeInsets.zero,
                ),
              ],
            ),
          ),
        ),
      ],
    );
  }
}

class _Count extends StatelessWidget {
  final String code;
  final int count;
  const _Count(this.code, this.count);
  @override
  Widget build(BuildContext context) {
    final pending = code == 'SUBMITTED';
    return Row(
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        if (!compact(context)) ...[
          iconBox(
            pending ? Icons.schedule_rounded : Icons.done_all_rounded,
            fg: pending ? ochre : success,
            bg: pending ? cream : const Color(0xffe2f4ee),
            size: 38,
          ),
          const SizedBox(width: 10),
        ],
        Flexible(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(
                '$count',
                style: const TextStyle(
                  fontSize: 22,
                  fontWeight: FontWeight.w800,
                  height: 1.3,
                ),
              ),
              Text(
                pending
                    ? tr('قيد الانتظار', 'En attente')
                    : tr('تم الاستلام', 'Reçues'),
                style: const TextStyle(
                  fontSize: 12,
                  color: muted,
                  fontWeight: FontWeight.w600,
                ),
              ),
            ],
          ),
        ),
      ],
    );
  }
}

class _Actions extends StatelessWidget {
  final Data d;
  final Future<void> Function(String) visit;
  const _Actions(this.d, this.visit);
  @override
  Widget build(BuildContext context) {
    final types = (d['types'] as List)
        .where(
          (x) => (d['departments'] as List).any(
            (dep) => (dep['departmentRequestTypedepartment'] as List).any(
              (v) => v['typeId'] == x['id'],
            ),
          ),
        )
        .toList();
    int rank(dynamic x) => switch (x['code']) {
      'REPORT' => 0,
      'PLEADING' => 1,
      _ => 2,
    };
    types.sort((a, b) => rank(a).compareTo(rank(b)));
    if (types.isEmpty) {
      return paper(
        caption(
          tr(
            'لا توجد أنواع طلبات متاحة حاليًا.',
            'Aucun type de demande disponible.',
          ),
        ),
      );
    }
    return Column(
      children: [
        for (int i = 0; i < types.length; i += 2)
          Padding(
            padding: EdgeInsets.only(top: i == 0 ? 0 : 12),
            child: IntrinsicHeight(
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  for (final (j, x) in types.skip(i).take(2).indexed) ...[
                    if (j == 1) const SizedBox(width: 12),
                    Expanded(
                      child: _ActionCard(x, () => visit("/form/${x['id']}")),
                    ),
                  ],
                ],
              ),
            ),
          ),
      ],
    );
  }
}

class _ActionCard extends StatefulWidget {
  final Data type;
  final VoidCallback onTap;
  const _ActionCard(this.type, this.onTap);
  @override
  State<_ActionCard> createState() => _ActionCardState();
}

class _ActionCardState extends State<_ActionCard> {
  bool down = false;
  @override
  Widget build(BuildContext context) {
    final (colors, ink) = switch (widget.type['code']) {
      'REPORT' => (
        const [Color(0xffd8efff), Color(0xffa1d7ff), Color(0xff79adfa)],
        const Color(0xff103764),
      ),
      'PLEADING' => (
        const [Color(0xffd1f8ea), Color(0xff91e5d8), Color(0xff5ec7c2)],
        const Color(0xff094840),
      ),
      _ => (const [blue, navy], Colors.white),
    };
    return AnimatedScale(
      scale: down ? 0.965 : 1,
      duration: Duration(milliseconds: motion(context) ? 110 : 0),
      child: Material(
        borderRadius: rounded,
        clipBehavior: Clip.antiAlias,
        child: Ink(
          decoration: BoxDecoration(
            gradient: LinearGradient(
              begin: Alignment.topLeft,
              end: Alignment.bottomRight,
              colors: colors,
            ),
          ),
          child: InkWell(
            onHighlightChanged: (v) => setState(() => down = v),
            onTap: widget.onTap,
            child: CustomPaint(
              painter: const _ButtonWaves(),
              child: Container(
                constraints: const BoxConstraints(minHeight: 92),
                alignment: Alignment.center,
                padding: const EdgeInsets.symmetric(
                  vertical: 22,
                  horizontal: 10,
                ),
                child: Text(
                  name(widget.type),
                  textAlign: TextAlign.center,
                  style: TextStyle(
                    color: ink,
                    fontSize: language == 'ar' ? 19 : 15,
                    fontWeight: FontWeight.w800,
                    height: 1.4,
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _ButtonWaves extends CustomPainter {
  const _ButtonWaves();
  @override
  void paint(Canvas canvas, Size size) {
    final w = size.width, h = size.height;
    final wash = Paint()..color = const Color(0x36ffffff);
    canvas.drawPath(
      Path()
        ..moveTo(0, h - 22)
        ..cubicTo(w * .36, h + 2, w * .62, h - 2, w, h - 30)
        ..lineTo(w, h)
        ..lineTo(0, h)
        ..close(),
      wash,
    );
    canvas.drawPath(
      Path()
        ..moveTo(0, h)
        ..cubicTo(w * .42, h + 3, w * .58, h - 28, w, h - 11)
        ..lineTo(w, h)
        ..close(),
      wash,
    );
  }

  @override
  bool shouldRepaint(_ButtonWaves oldDelegate) => false;
}

class _Record extends StatelessWidget {
  final Data item;
  final bool alert;
  final VoidCallback tap;
  const _Record(this.item, {required this.alert, required this.tap});
  @override
  Widget build(BuildContext context) {
    final x = item, unread = alert && x['readAt'] == null;
    final title = alert
        ? (states[x['notificationType']] ?? x[tr('title', 'message')])
        : name(x['type']);
    final icon = alert
        ? Icons.notifications_none_outlined
        : x['type']['code'] == 'REPORT'
        ? Icons.event_repeat_rounded
        : Icons.record_voice_over_outlined;
    return Material(
      color: Colors.white,
      shape: RoundedRectangleBorder(
        side: BorderSide(color: unread ? gold : line),
        borderRadius: BorderRadius.circular(17),
      ),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: tap,
        child: Padding(
          padding: const EdgeInsets.all(14),
          child: Row(
            children: [
              if (!compact(context)) ...[
                iconBox(
                  icon,
                  fg: unread ? ochre : blue,
                  bg: unread ? cream : mist,
                  size: 40,
                ),
                const SizedBox(width: 12),
              ],
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Wrap(
                      alignment: WrapAlignment.spaceBetween,
                      spacing: 8,
                      runSpacing: 6,
                      crossAxisAlignment: WrapCrossAlignment.center,
                      children: [
                        Text(
                          title,
                          style: const TextStyle(
                            fontSize: 15,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                        if (!alert)
                          statusChip(x['status'])
                        else if (unread)
                          const Icon(Icons.circle, color: ochre, size: 8),
                      ],
                    ),
                    const SizedBox(height: 5),
                    Text(
                      alert
                          ? stamp(x['createdAt'])
                          : "${x['referenceNumber']}   ·   ${shortDate(x['createdAt'])}",
                      textDirection: TextDirection.ltr,
                      style: const TextStyle(
                        color: muted,
                        fontSize: 12,
                        fontWeight: FontWeight.w500,
                      ),
                    ),
                  ],
                ),
              ),
              if (alert && x['relatedRequestId'] != null)
                const Icon(Icons.chevron_right_rounded, color: muted),
            ],
          ),
        ),
      ),
    );
  }
}
