import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:legal_requests/session.dart';
import 'package:legal_requests/app.dart';
import 'package:timezone/data/latest.dart' as tz;
import 'package:dio/dio.dart';

final lawyer = {
  'id': 'demo',
  'role': 'LAWYER',
  'profile': {'registrationNumber': 'demo', 'provinceId': 'p'},
  'firstName': 'س',
  'lastName': 'م',
  'lang': 'ar',
  'mustChangePassword': false,
};
void main() {
  tz.initializeTimeZones();
  setUp(() {
    FlutterSecureStorage.setMockInitialValues({});
    language = 'ar';
  });
  test('lawyer name follows Arabic and French language', () {
    final user = {
      'firstName': 'سليم',
      'lastName': 'بن عيسى',
      'profile': {
        'firstNameAr': 'سليم',
        'lastNameAr': 'بن عيسى',
        'firstNameFr': 'Selim',
        'lastNameFr': 'Ben Aïssa',
      },
    };
    expect(name(user), 'سليم بن عيسى');
    language = 'fr';
    expect(name(user), 'Selim Ben Aïssa');
  });
  testWidgets('login appears as soon as startup finishes', (tester) async {
    final container = ProviderContainer();
    addTearDown(container.dispose);
    await tester.pumpWidget(
      UncontrolledProviderScope(container: container, child: const Mizan()),
    );
    expect(find.byType(LaunchPanel), findsOneWidget);

    container.read(session.notifier).update({'loading': false});
    await tester.pump();
    expect(find.text('دخول'), findsOneWidget);
    expect(tester.widget<Checkbox>(find.byType(Checkbox)).value, isTrue);
  });
  testWidgets(
    'first password change asks for new password and confirmation only',
    (tester) async {
      final container = ProviderContainer();
      addTearDown(container.dispose);
      container.read(session.notifier).update({
        'loading': false,
        'user': {...lawyer, 'mustChangePassword': true},
      });
      await tester.pumpWidget(
        UncontrolledProviderScope(container: container, child: const Mizan()),
      );
      await tester.pump(const Duration(milliseconds: 600));
      expect(find.text('كلمة المرور الحالية'), findsNothing);
      expect(find.text('كلمة المرور الجديدة'), findsOneWidget);
      expect(find.text('تأكيد كلمة المرور الجديدة'), findsOneWidget);
      await tester.enterText(find.byKey(const ValueKey('next')), 'abcdefgh');
      await tester.enterText(find.byKey(const ValueKey('confirm')), 'abcdefgi');
      await tester.tap(find.text('حفظ'));
      await tester.pump();
      expect(find.text('كلمتا المرور غير متطابقتين'), findsOneWidget);
    },
  );
  test('saved login is restored and its rotated token is kept', () async {
    FlutterSecureStorage.setMockInitialValues({refreshStorageKey: 'old'});
    final container = ProviderContainer();
    addTearDown(container.dispose);
    final auth = container.read(session.notifier);
    auth.dio.interceptors.add(
      InterceptorsWrapper(
        onRequest: (options, handler) {
          if (options.path == 'health') {
            handler.resolve(
              Response(requestOptions: options, data: {'maintenance': false}),
            );
          } else if (options.path == 'auth/refresh') {
            expect(options.data['refresh'], 'old');
            handler.resolve(
              Response(
                requestOptions: options,
                data: {
                  'access': 'new-access',
                  'refresh': 'new',
                  'user': lawyer,
                },
              ),
            );
          } else {
            fail('Unexpected request: ${options.path}');
          }
        },
      ),
    );
    await auth.boot();
    expect(auth.user, lawyer);
    expect(auth.access, 'new-access');
    expect(await auth.storage.read(key: refreshStorageKey), 'new');
  });
  for (final lang in ['ar', 'fr']) {
    testWidgets('Connection failure and retry in $lang', (tester) async {
      FlutterSecureStorage.setMockInitialValues({
        'lang': lang,
        'refresh': 'legacy-session',
        'refresh.other-host': 'unrelated-session',
      });
      final container = ProviderContainer();
      addTearDown(container.dispose);
      final auth = container.read(session.notifier);
      final attempts = <String>[];
      auth.dio.interceptors.add(
        InterceptorsWrapper(
          onRequest: (options, handler) {
            attempts.add(options.path);
            if (attempts.length == 1) {
              handler.reject(DioException(requestOptions: options));
            } else {
              handler.resolve(
                Response(requestOptions: options, data: {'maintenance': false}),
              );
            }
          },
        ),
      );
      final startup = auth.boot();
      await tester.pumpAndSettle();
      await startup;
      await tester.pumpWidget(
        UncontrolledProviderScope(container: container, child: const Mizan()),
      );
      await tester.pumpAndSettle();
      expect(find.textContaining('USB'), findsNothing);
      expect(
        find.textContaining(
          lang == 'ar' ? 'تعذّر الاتصال' : 'Impossible de se connecter',
        ),
        findsOneWidget,
      );
      final retry = find.text(lang == 'ar' ? 'إعادة المحاولة' : 'Réessayer');
      await tester.ensureVisible(retry);
      await tester.pumpAndSettle();
      await tester.tap(retry);
      await tester.pump();
      await tester.pumpAndSettle();
      expect(attempts, ['health', 'health']);
      expect(find.text(lang == 'ar' ? 'دخول' : 'Connexion'), findsOneWidget);
    });
  }
  testWidgets('Arabic and French login directions', (tester) async {
    final c = ProviderContainer();
    c.read(session.notifier).update({'loading': false});
    await tester.pumpWidget(
      UncontrolledProviderScope(container: c, child: const Mizan()),
    );
    await tester.pumpAndSettle();
    expect(
      Directionality.of(tester.element(find.text('دخول'))),
      TextDirection.rtl,
    );
    await tester.tap(find.text('Français'));
    await tester.pumpAndSettle();
    expect(
      Directionality.of(tester.element(find.text('Connexion'))),
      TextDirection.ltr,
    );
  });
  test('authentication, secure refresh and expiry', () async {
    final c = ProviderContainer(), s = c.read(session.notifier);
    s.dio.interceptors.add(
      InterceptorsWrapper(
        onRequest: (o, h) {
          if (o.path == 'auth/login') {
            h.resolve(
              Response(
                requestOptions: o,
                data: {'access': 'token', 'refresh': 'demo', 'user': lawyer},
              ),
            );
          } else {
            h.reject(
              DioException(
                requestOptions: o,
                response: Response(requestOptions: o, statusCode: 401),
              ),
            );
          }
        },
      ),
    );
    await s.login('demo', 'pass', true);
    expect(await s.storage.read(key: refreshStorageKey), 'demo');
    await expectLater(s.api('requests/me'), throwsA(isA<DioException>()));
    expect(s.user, isNull);
  });
  testWidgets('validation, offline error, retry key and server receipt', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(1200, 2600);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    final c = ProviderContainer(), s = c.read(session.notifier);
    s.update({'user': lawyer});
    final keys = <String>[];
    final submittedNames = <String>[];
    s.dio.interceptors.add(
      InterceptorsWrapper(
        onRequest: (o, h) {
          if (o.path.startsWith('requests/intake-status')) {
            h.resolve(
              Response(
                requestOptions: o,
                data: {
                  'targetDate': '2026-04-06',
                  'cutoff': '14:30',
                  'closed': false,
                },
              ),
            );
            return;
          }
          keys.add(o.headers['Idempotency-Key']);
          submittedNames.add(o.data['concernedPersonName'] as String);
          if (keys.length == 1) {
            h.reject(DioException(requestOptions: o));
          } else {
            h.resolve(
              Response(
                requestOptions: o,
                data: {
                  'id': '1',
                  'referenceNumber': 'REQ-TEST',
                  'createdAt': '2026-04-05T10:00:00Z',
                  'status': 'SUBMITTED',
                },
              ),
            );
          }
        },
      ),
    );
    final data = {
      'types': [
        {'id': 't', 'nameAr': 'طلب', 'configuration': {}},
      ],
      'settings': {'lawyerNextDayOnly': true},
      'intake': {
        'targetDate': '2026-04-06',
        'cutoff': '14:30',
        'closed': false,
      },
      'provinces': [
        {'id': 'p', 'nameAr': 'ولاية'},
      ],
      'courts': [
        {'id': 'c', 'provinceId': 'p', 'nameAr': 'محكمة'},
      ],
      'departments': [
        {
          'id': 'd',
          'courtId': 'c',
          'nameAr': 'قسم',
          'departmentRequestTypedepartment': [
            {'typeId': 't'},
          ],
        },
      ],
    };
    await tester.pumpWidget(
      UncontrolledProviderScope(
        container: c,
        child: MaterialApp(home: Scaffold(body: RequestForm(data, 't', null))),
      ),
    );
    Future<void> tap(String label) async {
      await tester.tap(find.text(label).last);
      await tester.pumpAndSettle();
    }

    expect(find.text('ولاية خنشلة'), findsOneWidget);
    expect(find.text('الولاية'), findsNothing);
    await tap('مراجعة');
    expect(find.text('حقل مطلوب'), findsWidgets);
    await tap('المحكمة');
    await tap('محكمة');
    expect(find.text('القسم'), findsNothing);
    await tester.enterText(find.byType(TextFormField).at(0), '0001');
    await tester.enterText(find.byType(TextFormField).at(1), 'اسم تجريبي');
    await tap('مراجعة');
    await tap('تأكيد وإرسال');
    expect(find.text('REQ-TEST'), findsNothing);
    await tap('تأكيد وإرسال');
    expect(keys[0], keys[1]);
    expect(submittedNames, everyElement('اسم تجريبي'));
    expect(find.text('REQ-TEST'), findsOneWidget);
  });
  testWidgets('open history, then follow an inbox entry to the same detail', (
    tester,
  ) async {
    final c = ProviderContainer(), s = c.read(session.notifier);
    s.update({'loading': false, 'user': lawyer});
    const created = '2026-04-05T10:00:00Z';
    final record = {
      'id': 'r',
      'status': 'RECEIVED',
      'type': {'nameAr': 'طلب تأجيل'},
      'department': {
        'nameAr': 'قسم',
        'court': {
          'nameAr': 'محكمة',
          'province': {'nameAr': 'ولاية'},
        },
      },
      'createdAt': created,
      'referenceNumber': 'REQ-DEMO',
      'lawyerNameSnapshot': 'س م',
      'requestHistoryrequest': [],
      'requestRevisionrequest': [],
    };
    bool read = false;
    s.dio.interceptors.add(
      InterceptorsWrapper(
        onRequest: (o, h) {
          final p = o.path;
          if (p == 'notifications/n') read = true;
          final dynamic result = p == 'statistics'
              ? {'status': []}
              : p == 'requests/r'
              ? record
              : p.startsWith('requests/me')
              ? {
                  'items': [record],
                  'total': 1,
                }
              : p.startsWith('notifications?')
              ? {
                  'items': [
                    {
                      'id': 'n',
                      'relatedRequestId': 'r',
                      'createdAt': created,
                      'notificationType': 'RECEIVED',
                    },
                  ],
                  'total': 1,
                  'unread': 1,
                }
              : p == 'settings'
              ? {}
              : [];
          h.resolve(Response(requestOptions: o, data: result));
        },
      ),
    );
    await tester.pumpWidget(
      UncontrolledProviderScope(container: c, child: const Mizan()),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.byIcon(Icons.folder_outlined));
    await tester.pumpAndSettle();
    expect(find.textContaining('REQ-DEMO'), findsOneWidget);
    await tester.tap(find.byIcon(Icons.notifications_outlined).last);
    await tester.pumpAndSettle();
    await tester.tap(find.text('تم الاستلام'));
    await tester.pumpAndSettle();
    expect(read, isTrue);
    expect(find.text('REQ-DEMO'), findsOneWidget);
  });
  testWidgets('notification pages and mark all read', (tester) async {
    final container = ProviderContainer();
    addTearDown(container.dispose);
    container.read(session.notifier).update({'loading': false, 'user': lawyer});
    final calls = <String>[];
    var unread = 12;
    container
        .read(session.notifier)
        .dio
        .interceptors
        .add(
          InterceptorsWrapper(
            onRequest: (options, handler) {
              calls.add(options.path);
              if (options.path == 'notifications/read-all') unread = 0;
              final page =
                  Uri.parse(options.path).queryParameters['page'] == '2'
                  ? 2
                  : 1;
              final response = options.path.startsWith('notifications?')
                  ? {
                      'items': List.generate(
                        page == 1 ? 10 : 2,
                        (i) => {
                          'id': 'n${(page - 1) * 10 + i}',
                          'notificationType': 'ANNOUNCEMENT',
                          'title': 'إشعار ${(page - 1) * 10 + i}',
                          'message': 'Annonce',
                          'createdAt': '2026-04-05T10:00:00Z',
                          'readAt': unread == 0 ? '2026-04-05T10:00:00Z' : null,
                        },
                      ),
                      'total': 12,
                      'unread': unread,
                    }
                  : {'read': 12};
              handler.resolve(
                Response(requestOptions: options, data: response),
              );
            },
          ),
        );
    await tester.pumpWidget(
      UncontrolledProviderScope(
        container: container,
        child: const MaterialApp(home: Screen('alerts')),
      ),
    );
    await tester.pumpAndSettle();
    expect(calls, contains('notifications?page=1&limit=10'));
    expect(find.text('إشعار 0'), findsOneWidget);
    await tester.scrollUntilVisible(
      find.text('1 / 2'),
      500,
      scrollable: find.byType(Scrollable).first,
    );
    expect(find.text('1 / 2'), findsOneWidget);
    await tester.tap(find.byIcon(Icons.arrow_forward));
    await tester.pumpAndSettle();
    expect(calls, contains('notifications?page=2&limit=10'));
    expect(find.text('إشعار 10'), findsOneWidget);
    await tester.tap(find.byIcon(Icons.done_all));
    await tester.pumpAndSettle();
    expect(calls, contains('notifications/read-all'));
    expect(find.text('إشعار 10'), findsOneWidget);
  });
}
