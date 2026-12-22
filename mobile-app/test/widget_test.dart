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
    expect(await s.storage.read(key: 'refresh'), 'demo');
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
    s.dio.interceptors.add(
      InterceptorsWrapper(
        onRequest: (o, h) {
          keys.add(o.headers['Idempotency-Key']);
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
      'settings': {},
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

    await tap('مراجعة');
    expect(find.text('حقل مطلوب'), findsWidgets);
    await tap('المحكمة');
    await tap('محكمة');
    await tap('القسم');
    await tap('قسم');
    await tester.enterText(find.byType(TextFormField).at(0), '0001');
    await tester.enterText(find.byType(TextFormField).at(1), 'اسم تجريبي');
    await tap('مراجعة');
    await tap('تأكيد وإرسال');
    expect(find.text('REQ-TEST'), findsNothing);
    await tap('تأكيد وإرسال');
    expect(keys[0], keys[1]);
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
}
