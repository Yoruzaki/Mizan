import 'dart:math' as math;

import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';
import 'package:flutter/foundation.dart' show mapEquals;
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:url_launcher/url_launcher.dart';
import 'package:uuid/uuid.dart';

import 'session.dart';

part 'design.dart';
part 'account.dart';
part 'workspace.dart';
part 'requests.dart';

final router = GoRouter(
  routes: [
    GoRoute(path: '/', builder: (_, s) => const Screen('home')),
    GoRoute(
      path: '/history',
      builder: (_, s) =>
          Screen('history', status: s.uri.queryParameters['status']),
    ),
    GoRoute(path: '/alerts', builder: (_, s) => const Screen('alerts')),
    GoRoute(path: '/profile', builder: (_, s) => const Account()),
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
      theme: mizanTheme(),
      debugShowCheckedModeBanner: false,
      locale: Locale(language),
      supportedLocales: const [Locale('ar'), Locale('fr')],
      localizationsDelegates: GlobalMaterialLocalizations.delegates,
      builder: (context, child) => _Gate(child: child!),
    );
  }
}

class _Gate extends ConsumerStatefulWidget {
  final Widget child;
  const _Gate({required this.child});
  @override
  ConsumerState<_Gate> createState() => _GateState();
}

class _GateState extends ConsumerState<_Gate> {
  bool entering = false;
  @override
  void initState() {
    super.initState();
    entering = ref.read(session)['loading'] == true;
    if (entering) {
      Future<void>.delayed(const Duration(milliseconds: 850), () {
        if (mounted) setState(() => entering = false);
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final s = ref.watch(session);
    if (s['loading'] == true ||
        s['maintenance'] == true ||
        s['error'] != null ||
        (entering && motion(context))) {
      return LaunchPanel(state: s);
    }
    final login = s['user'] == null;
    if (login || s['user']['mustChangePassword'] == true) {
      return Navigator(
        key: ValueKey(login),
        onGenerateRoute: (_) => MaterialPageRoute(
          builder: (_) => Account(login: login, forced: !login),
        ),
      );
    }
    return widget.child;
  }
}

class LaunchPanel extends ConsumerWidget {
  final Data state;
  const LaunchPanel({required this.state, super.key});
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final failed =
        state['loading'] != true &&
        (state['error'] != null || state['maintenance'] == true);
    return Scaffold(
      backgroundColor: navy,
      body: AnnotatedRegion<SystemUiOverlayStyle>(
        value: SystemUiOverlayStyle.light,
        child: Stack(
          fit: StackFit.expand,
          children: [
            const Positioned(
              bottom: 0,
              left: -32,
              right: -32,
              child: Architecture(opacity: .26),
            ),
            SafeArea(
              child: Center(
                child: SingleChildScrollView(
                  padding: const EdgeInsets.all(28),
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Reveal(
                        duration: 620,
                        scale: .86,
                        child: const Brand(width: 112),
                      ),
                      const SizedBox(height: 14),
                      Reveal(delay: 130, child: wordmark(40)),
                      const SizedBox(height: 32),
                      if (!failed) ...[
                        SizedBox(
                          width: 96,
                          child: LinearProgressIndicator(
                            value: motion(context) ? null : 1,
                            color: gold,
                            backgroundColor: Colors.white12,
                            minHeight: 2.5,
                            borderRadius: BorderRadius.circular(4),
                          ),
                        ),
                        const SizedBox(height: 18),
                        Text(
                          tr(
                            'جارٍ التحقق من الجلسة',
                            'Vérification de la session',
                          ),
                          style: const TextStyle(color: Colors.white70),
                        ),
                      ] else ...[
                        Text(
                          state['error'] ??
                              tr('صيانة مؤقتة', 'Maintenance en cours'),
                          style: const TextStyle(
                            color: Colors.white,
                            fontSize: 16,
                          ),
                          textAlign: TextAlign.center,
                        ),
                        if (endpoint.startsWith('http://127.0.0.1:') &&
                            state['error'] != null)
                          Padding(
                            padding: const EdgeInsets.only(top: 10),
                            child: Text(
                              tr(
                                'تحقق من كابل USB وشغّل أداة الاتصال على الحاسوب.',
                                'Vérifiez le câble USB et relancez la connexion sur le PC.',
                              ),
                              textAlign: TextAlign.center,
                              style: const TextStyle(color: Colors.white70),
                            ),
                          ),
                        const SizedBox(height: 20),
                        FilledButton.icon(
                          style: FilledButton.styleFrom(
                            backgroundColor: gold,
                            foregroundColor: navy,
                          ),
                          onPressed: () => ref.read(session.notifier).boot(),
                          icon: const Icon(Icons.refresh),
                          label: Text(tr('إعادة المحاولة', 'Réessayer')),
                        ),
                      ],
                    ],
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
