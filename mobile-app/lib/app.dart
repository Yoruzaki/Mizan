import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:url_launcher/url_launcher.dart';
import 'package:uuid/uuid.dart';

import 'session.dart';
part 'requests.dart';

const navy = Color(0xff14283f), gold = Color(0xffc6a15b);
final router = GoRouter(
  routes: [
    GoRoute(path: '/', builder: (_, s) => const Screen('home')),
    GoRoute(path: '/history', builder: (_, s) => const Screen('history')),
    GoRoute(path: '/alerts', builder: (_, s) => const Screen('alerts')),
    GoRoute(path: '/profile', builder: (_, s) => const Screen('profile')),
    GoRoute(
      path: '/request/:id',
      builder: (_, s) => Screen('details', id: s.pathParameters['id']),
    ),
    GoRoute(
      path: '/form/:id',
      builder: (_, s) => Screen(
        'form',
        id: s.pathParameters['id'],
        original: s.extra as Data?,
      ),
    ),
  ],
);

class Mizan extends ConsumerWidget {
  const Mizan({super.key});
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    ref.watch(session);
    return MaterialApp.router(
      routerConfig: router,
      debugShowCheckedModeBanner: false,
      locale: Locale(language),
      supportedLocales: const [Locale('ar'), Locale('fr')],
      localizationsDelegates: GlobalMaterialLocalizations.delegates,
      theme: ThemeData(
        colorScheme: ColorScheme.fromSeed(
          seedColor: navy,
          primary: navy,
          secondary: gold,
        ),
        scaffoldBackgroundColor: const Color(0xfff5f7fa),
        appBarTheme: const AppBarTheme(
          backgroundColor: navy,
          foregroundColor: Colors.white,
        ),
        inputDecorationTheme: const InputDecorationTheme(
          filled: true,
          fillColor: Colors.white,
          border: OutlineInputBorder(
            borderRadius: BorderRadius.all(Radius.circular(13)),
          ),
        ),
        filledButtonTheme: FilledButtonThemeData(
          style: FilledButton.styleFrom(
            minimumSize: const Size(0, 52),
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(13),
            ),
          ),
        ),
      ),
      builder: (context, child) {
        final s = ref.watch(session);
        if (s['loading'] == true ||
            s['maintenance'] == true ||
            s['error'] != null) {
          return Scaffold(
            body: Center(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  const Icon(Icons.balance, size: 72, color: gold),
                  const Text(
                    'ميزان',
                    style: TextStyle(fontSize: 32, fontWeight: FontWeight.bold),
                  ),
                  if (s['loading'] == true)
                    const CircularProgressIndicator()
                  else ...[
                    Text(
                      s['error'] ?? tr('صيانة مؤقتة', 'Maintenance en cours'),
                    ),
                    TextButton(
                      onPressed: ref.read(session.notifier).boot,
                      child: Text(tr('تحديث', 'Actualiser')),
                    ),
                  ],
                ],
              ),
            ),
          );
        }
        if (s['user'] == null) {
          return Navigator(
            key: const ValueKey('login'),
            onGenerateRoute: (_) =>
                MaterialPageRoute(builder: (_) => const Account(login: true)),
          );
        }
        if (s['user']['mustChangePassword']) {
          return Navigator(
            key: const ValueKey('forced'),
            onGenerateRoute: (_) =>
                MaterialPageRoute(builder: (_) => const Account(forced: true)),
          );
        }
        return child!;
      },
    );
  }
}

Widget heading(String text) => Padding(
  padding: const EdgeInsets.symmetric(vertical: 12),
  child: Text(
    text,
    style: const TextStyle(
      fontWeight: FontWeight.bold,
      fontSize: 19,
      color: navy,
    ),
  ),
);
Widget field(
  Data data,
  String key,
  String title, {
  bool required = true,
  bool secret = false,
  Widget? suffix,
  int lines = 1,
  TextInputType? type,
}) => Padding(
  padding: const EdgeInsets.symmetric(vertical: 8),
  child: TextFormField(
    key: ValueKey(key),
    initialValue: data[key],
    obscureText: secret,
    maxLines: lines,
    keyboardType: type,
    autocorrect: false,
    enableSuggestions: false,
    decoration: InputDecoration(labelText: title, suffixIcon: suffix),
    validator: (v) => required && (v ?? '').trim().isEmpty
        ? tr('حقل مطلوب', 'Champ obligatoire')
        : key == 'next' && (v?.length ?? 0) < 12
        ? tr('12 حرفا على الأقل', '12 caractères minimum')
        : null,
    onChanged: (v) => data[key] = v,
  ),
);

class Account extends ConsumerStatefulWidget {
  final bool login, forced;
  const Account({super.key, this.login = false, this.forced = false});
  @override
  ConsumerState<Account> createState() => _AccountState();
}

class _AccountState extends ConsumerState<Account> {
  final form = GlobalKey<FormState>();
  final data = <String, dynamic>{};
  bool show = false, busy = false, remember = false, change = false;
  String error = '';
  Future<void> action(Future<void> Function() fn) async {
    setState(() {
      busy = true;
      error = '';
    });
    try {
      await fn();
    } catch (e) {
      if (mounted) setState(() => error = errorText(e));
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final s = ref.watch(session),
        a = ref.read(session.notifier),
        u = s['user'],
        login = widget.login,
        pass = widget.forced || change;
    if (!login && u == null) return const SizedBox();
    final support = s['support'] ?? '';
    if (!login) {
      data.putIfAbsent('phone', () => u['phone']);
      data.putIfAbsent('email', () => u['email']);
    }
    return Scaffold(
      appBar: AppBar(
        title: Text(tr('ميزان', 'Mizan')),
        actions: [
          TextButton(
            onPressed: busy ? null : () => action(a.switchLanguage),
            child: Text(
              tr('Français', 'العربية'),
              style: const TextStyle(color: Colors.white),
            ),
          ),
        ],
      ),
      body: Form(
        key: form,
        child: ListView(
          padding: const EdgeInsets.all(22),
          children: [
            const SizedBox(height: 24),
            const Icon(Icons.balance, size: 58, color: gold),
            if (login) ...[
              heading(tr('دخول المحامي', 'Espace avocat')),
              field(
                data,
                'username',
                tr('رقم التسجيل أو اسم المستخدم', 'Matricule ou identifiant'),
              ),
            ] else ...[
              heading(name(u)),
              Text(
                "${u['profile']['registrationNumber']} · ${tr('نشط', 'Actif')}",
              ),
            ],
            if (login || pass) ...[
              if (pass)
                heading(tr('تغيير كلمة المرور', 'Changer le mot de passe')),
              field(
                data,
                'password',
                tr('كلمة المرور', 'Mot de passe'),
                secret: !show,
                suffix: IconButton(
                  icon: Icon(show ? Icons.visibility_off : Icons.visibility),
                  onPressed: () => setState(() => show = !show),
                ),
              ),
              if (pass)
                field(
                  data,
                  'next',
                  tr('كلمة المرور الجديدة', 'Nouveau mot de passe'),
                  secret: !show,
                ),
              if (login)
                CheckboxListTile(
                  contentPadding: EdgeInsets.zero,
                  value: remember,
                  onChanged: (v) => setState(() => remember = v!),
                  title: Text(tr('تذكر الجلسة', 'Rester connecté')),
                ),
            ] else ...[
              field(data, 'phone', tr('الهاتف', 'Téléphone'), required: false),
              field(
                data,
                'email',
                tr('البريد الإلكتروني', 'Courriel'),
                required: false,
              ),
            ],
            if (error.isNotEmpty)
              Text(error, style: const TextStyle(color: Colors.red)),
            const SizedBox(height: 12),
            FilledButton(
              onPressed: busy
                  ? null
                  : () => action(() async {
                      if (!form.currentState!.validate()) return;
                      if (login) {
                        await a.login(
                          data['username'],
                          data['password'],
                          remember,
                        );
                        router.go('/');
                      } else {
                        final result = pass
                            ? await a.api(
                                'auth/change-password',
                                body: {
                                  'current': data['password'],
                                  'next': data['next'],
                                },
                              )
                            : await a.api(
                                'users/me',
                                patch: true,
                                body: {
                                  'phone': data['phone'],
                                  'email': data['email'] == ''
                                      ? null
                                      : data['email'],
                                },
                              );
                        a.update({'user': result});
                        router.go('/');
                      }
                    }),
              child: Text(
                busy
                    ? '…'
                    : login
                    ? tr('دخول', 'Connexion')
                    : tr('حفظ', 'Enregistrer'),
              ),
            ),
            if (!login) ...[
              if (!widget.forced)
                TextButton(
                  onPressed: () => setState(() => change = !change),
                  child: Text(
                    change
                        ? tr('رجوع', 'Retour')
                        : tr('تغيير كلمة المرور', 'Changer le mot de passe'),
                  ),
                ),
              for (final all in [false, true])
                TextButton(
                  onPressed: busy
                      ? null
                      : () => action(() async {
                          await a.logout(all);
                          router.go('/');
                        }),
                  child: Text(
                    all
                        ? tr('الخروج من جميع الأجهزة', 'Déconnexion globale')
                        : tr('خروج', 'Déconnexion'),
                  ),
                ),
            ],
            TextButton(
              onPressed: () async {
                final uri = Uri(
                  scheme: support.contains('@') ? 'mailto' : 'tel',
                  path: support,
                );
                if (support.isEmpty || !await launchUrl(uri)) {
                  if (context.mounted) {
                    ScaffoldMessenger.of(context).showSnackBar(
                      SnackBar(
                        content: Text(
                          support.isEmpty
                              ? tr(
                                  'يرجى الاتصال بالإدارة المحلية',
                                  'Contactez votre administration locale',
                                )
                              : support,
                        ),
                      ),
                    );
                  }
                }
              },
              child: Text("${tr('الاتصال بالإدارة', 'Assistance')} $support"),
            ),
            const Center(child: Text('Mizan · 1.0.0')),
          ],
        ),
      ),
    );
  }
}

class Screen extends ConsumerStatefulWidget {
  final String kind;
  final String? id;
  final Data? original;
  const Screen(this.kind, {this.id, this.original, super.key});
  @override
  ConsumerState<Screen> createState() => _ScreenState();
}

class _ScreenState extends ConsumerState<Screen> {
  late final Session a;
  late Future<Data> future;
  final filters = <String, String>{};
  int page = 1;
  @override
  void initState() {
    super.initState();
    a = ref.read(session.notifier);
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
      if (kind == 'alerts') 'list': 'notifications?page=$page',
      if (kind == 'form' || kind == 'history' || kind == 'home') ...{
        'types': 'request-types',
        'departments': 'departments',
        'courts': 'courts',
        'provinces': 'provinces',
      },
      if (kind == 'form' || kind == 'details') 'settings': 'settings',
    };
    final values = await Future.wait(paths.values.map((path) => a.api(path)));
    return Data.fromIterables(paths.keys, values);
  }

  Future<void> reload() async {
    setState(() => future = load());
    try {
      await future;
    } catch (_) {}
  }

  @override
  Widget build(BuildContext context) {
    final u = ref.watch(session)['user'];
    if (u == null) return const SizedBox();
    final k = widget.kind,
        idx = ['home', 'history', 'alerts', 'profile'].indexOf(k);
    final titles = [
      tr('الرئيسية', 'Accueil'),
      tr('طلباتي', 'Demandes'),
      tr('الإشعارات', 'Notifications'),
      tr('حسابي', 'Compte'),
    ];
    return Scaffold(
      appBar: idx == 3
          ? null
          : AppBar(
              leading: idx < 0
                  ? BackButton(
                      onPressed: () =>
                          context.canPop() ? context.pop() : context.go('/'),
                    )
                  : const Icon(Icons.balance, color: gold),
              title: Text(
                idx >= 0
                    ? titles[idx]
                    : k == 'form'
                    ? tr('الطلب', 'Demande')
                    : tr('تفاصيل الطلب', 'Détails'),
              ),
              actions: [
                if (idx == 0)
                  IconButton(
                    onPressed: () => context.go('/alerts'),
                    icon: const Icon(Icons.notifications_outlined),
                  ),
              ],
            ),
      bottomNavigationBar: idx < 0
          ? null
          : NavigationBar(
              selectedIndex: idx,
              onDestinationSelected: (i) =>
                  context.go(['/', '/history', '/alerts', '/profile'][i]),
              destinations: [
                for (int i = 0; i < 4; i++)
                  NavigationDestination(
                    icon: Icon(
                      [
                        Icons.home_outlined,
                        Icons.folder_outlined,
                        Icons.notifications_outlined,
                        Icons.person_outline,
                      ][i],
                    ),
                    label: titles[i],
                  ),
              ],
            ),
      body: idx == 3
          ? const Account()
          : FutureBuilder<Data>(
              future: future,
              builder: (context, s) {
                if (s.connectionState != ConnectionState.done) {
                  return ListView(
                    padding: const EdgeInsets.all(16),
                    children: [
                      const LinearProgressIndicator(),
                      for (int i = 0; i < 5; i++)
                        const Card(child: SizedBox(height: 75)),
                    ],
                  );
                }
                if (s.hasError) {
                  return Center(
                    child: TextButton(
                      onPressed: reload,
                      child: Text(errorText(s.error!)),
                    ),
                  );
                }
                final d = s.data!;
                if (k == 'form') {
                  return RequestForm(d, widget.id!, widget.original);
                }
                if (k == 'details') return Details(d, reload);
                return RefreshIndicator(
                  onRefresh: reload,
                  child: ListView(
                    physics: const AlwaysScrollableScrollPhysics(),
                    padding: const EdgeInsets.all(16),
                    children: [
                      if (k == 'home') ...[
                        Container(
                          padding: const EdgeInsets.all(20),
                          decoration: BoxDecoration(
                            color: navy,
                            borderRadius: BorderRadius.circular(18),
                          ),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                "${tr('مرحبا', 'Bonjour')}، ${name(u)}",
                                style: const TextStyle(
                                  color: Colors.white,
                                  fontSize: 22,
                                  fontWeight: FontWeight.bold,
                                ),
                              ),
                              Text(
                                u['profile']['registrationNumber'],
                                style: const TextStyle(color: gold),
                              ),
                              const Divider(),
                              Wrap(
                                spacing: 18,
                                children: [
                                  for (final key in ['SUBMITTED', 'RECEIVED'])
                                    Text(
                                      "${states[key]}  ${(d['stats']['status'] as List).where((x) => x['status'] == key).firstOrNull?['_count'] ?? 0}",
                                      style: const TextStyle(
                                        color: Colors.white,
                                      ),
                                    ),
                                ],
                              ),
                            ],
                          ),
                        ),
                        heading(tr('طلب جديد', 'Nouvelle demande')),
                        for (final x in d['types'])
                          if ((d['departments'] as List).any(
                            (dep) =>
                                (dep['departmentRequestTypedepartment'] as List)
                                    .any((v) => v['typeId'] == x['id']),
                          ))
                            Padding(
                              padding: const EdgeInsets.only(bottom: 10),
                              child: FilledButton.icon(
                                onPressed: () async {
                                  await context.push("/form/${x['id']}");
                                  if (mounted) reload();
                                },
                                icon: Icon(
                                  x['code'] == 'REPORT'
                                      ? Icons.event_repeat
                                      : Icons.record_voice_over_outlined,
                                  color: gold,
                                ),
                                label: Text(name(x)),
                              ),
                            ),
                        TextButton(
                          onPressed: () => context.go('/history'),
                          child: Text(
                            tr(
                              'آخر الطلبات · عرض الكل',
                              'Demandes récentes · Voir tout',
                            ),
                          ),
                        ),
                      ],
                      if (k == 'history')
                        ExpansionTile(
                          title: Text(tr('بحث وتصفية', 'Recherche et filtres')),
                          children: [
                            TextFormField(
                              initialValue: filters['q'],
                              decoration: InputDecoration(
                                labelText: tr(
                                  'القضية أو المرجع',
                                  'Affaire ou référence',
                                ),
                              ),
                              onChanged: (v) => v.trim().isEmpty
                                  ? filters.remove('q')
                                  : filters['q'] = v.trim(),
                            ),
                            for (final key in [
                              'courtId',
                              'departmentId',
                              'typeId',
                              'status',
                            ])
                              dropdown(
                                key == 'status'
                                    ? states
                                    : options(
                                        d[{
                                          'courtId': 'courts',
                                          'departmentId': 'departments',
                                          'typeId': 'types',
                                        }[key]],
                                      ),
                                filters[key],
                                {
                                  'courtId': tr('المحكمة', 'Tribunal'),
                                  'departmentId': tr('القسم', 'Section'),
                                  'typeId': tr('النوع', 'Type'),
                                  'status': tr('الحالة', 'État'),
                                }[key]!,
                                (v) => setState(() => filters[key] = v),
                              ),
                            TextButton(
                              onPressed: () async {
                                final v = await pickDate(context);
                                if (v != null) {
                                  setState(
                                    () => filters['from'] = filters['to'] = v,
                                  );
                                }
                              },
                              child: Text(
                                filters['from'] ??
                                    tr('تاريخ الإرسال', 'Date d’envoi'),
                              ),
                            ),
                            Wrap(
                              children: [
                                TextButton(
                                  onPressed: () {
                                    filters.clear();
                                    page = 1;
                                    reload();
                                  },
                                  child: Text(tr('مسح', 'Effacer')),
                                ),
                                FilledButton(
                                  onPressed: () {
                                    page = 1;
                                    reload();
                                  },
                                  child: Text(tr('بحث', 'Rechercher')),
                                ),
                              ],
                            ),
                          ],
                        ),
                      if (d['list']['total'] == 0)
                        heading(tr('لا توجد نتائج', 'Aucun résultat')),
                      for (final x in d['list']['items'])
                        Card(
                          color: Colors.white,
                          child: ListTile(
                            leading: Icon(
                              k == 'alerts'
                                  ? Icons.notifications_outlined
                                  : Icons.description_outlined,
                              color: gold,
                            ),
                            title: Text(
                              k == 'alerts'
                                  ? (states[x['notificationType']] ??
                                        x[tr('title', 'message')])
                                  : name(x['type']),
                            ),
                            subtitle: Text(
                              "${k == 'alerts' ? '' : x['referenceNumber']}  ${stamp(x['createdAt'])}",
                            ),
                            trailing: k == 'alerts'
                                ? (x['readAt'] == null
                                      ? const Icon(Icons.circle, size: 10)
                                      : null)
                                : Text(states[x['status']]!),
                            onTap: () async {
                              try {
                                if (k == 'alerts') {
                                  await a.api(
                                    "notifications/${x['id']}",
                                    body: {},
                                    patch: true,
                                  );
                                }
                                final id = k == 'alerts'
                                    ? x['relatedRequestId']
                                    : x['id'];
                                if (id != null && context.mounted) {
                                  await context.push('/request/$id');
                                }
                                if (mounted) reload();
                              } catch (e) {
                                if (context.mounted) {
                                  ScaffoldMessenger.of(context).showSnackBar(
                                    SnackBar(content: Text(errorText(e))),
                                  );
                                }
                              }
                            },
                          ),
                        ),
                      if (idx != 0)
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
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
                            Text('$page'),
                            IconButton(
                              onPressed: page * 25 < d['list']['total']
                                  ? () {
                                      page++;
                                      reload();
                                    }
                                  : null,
                              icon: const Icon(Icons.arrow_forward),
                            ),
                          ],
                        ),
                    ],
                  ),
                );
              },
            ),
    );
  }
}
