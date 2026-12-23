import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:package_info_plus/package_info_plus.dart';
import 'package:legal_requests/updates.dart';
import 'package:legal_requests/session.dart';
import 'package:material_ui/material_ui.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  testWidgets('shows and dismisses an update notice without blocking the app', (
    tester,
  ) async {
    language = 'fr';
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          androidUpdate.overrideWith(
            (ref) async => {
              'enabled': true,
              'build': 4,
              'version': '1.2.1',
              'url': 'https://example.invalid/app.apk',
            },
          ),
        ],
        child: const MaterialApp(
          home: UpdateHost(child: Scaffold(body: Text('Application'))),
        ),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('Mise à jour disponible · 1.2.1'), findsOneWidget);
    expect(find.text('Application'), findsOneWidget);
    await tester.tap(find.text('Plus tard'));
    await tester.pumpAndSettle();
    expect(find.text('Mise à jour disponible · 1.2.1'), findsNothing);
    expect(find.text('Application'), findsOneWidget);
  });
  for (final build in [2, 3, 4]) {
    test(
      'only offers builds newer than installed build 3, remote build $build',
      () async {
        final dio = Dio();
        dio.interceptors.add(
          InterceptorsWrapper(
            onRequest: (options, handler) {
              expect(options.headers.containsKey('Authorization'), false);
              handler.resolve(
                Response(
                  requestOptions: options,
                  data: {
                    'enabled': true,
                    'build': build,
                    'version': '1.2.1',
                    'url': 'https://example.invalid/app.apk',
                  },
                ),
              );
            },
          ),
        );
        final c = ProviderContainer(
          overrides: [
            updateClient.overrideWithValue(dio),
            installedPackage.overrideWith(
              (ref) async => PackageInfo(
                appName: 'Mizan',
                packageName: 'test',
                version: '1.2.0',
                buildNumber: '3',
              ),
            ),
          ],
        );
        addTearDown(c.dispose);
        final result = await c.read(androidUpdate.future);
        expect(result != null, build > 3);
      },
    );
  }
  test('rejects insecure links and reports failed network checks', () async {
    final dio = Dio();
    bool offline = false;
    dio.interceptors.add(
      InterceptorsWrapper(
        onRequest: (options, handler) {
          if (offline) {
            handler.reject(DioException(requestOptions: options));
            return;
          }
          handler.resolve(
            Response(
              requestOptions: options,
              data: {
                'enabled': true,
                'build': 4,
                'url': 'http://example.invalid/app.apk',
              },
            ),
          );
        },
      ),
    );
    final c = ProviderContainer(
      overrides: [
        updateClient.overrideWithValue(dio),
        installedPackage.overrideWith(
          (ref) async => PackageInfo(
            appName: 'Mizan',
            packageName: 'test',
            version: '1.2.0',
            buildNumber: '3',
          ),
        ),
      ],
    );
    addTearDown(c.dispose);
    await expectLater(c.read(androidUpdate.future), throwsFormatException);
    offline = true;
    c.invalidate(androidUpdate);
    await expectLater(
      c.read(androidUpdate.future),
      throwsA(isA<DioException>()),
    );
  });
}
