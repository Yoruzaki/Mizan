import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:legal_requests/app.dart';
import 'package:legal_requests/session.dart';
import 'package:timezone/data/latest.dart' as tz;
import 'package:dio/dio.dart';

const sampleTypes = [
  {
    'id': 'postpone',
    'code': 'REPORT',
    'nameAr': 'طلب تأجيل',
    'nameFr': 'Demande de report',
    'configuration': {'reason': true},
  },
  {
    'id': 'plead',
    'code': 'PLEADING',
    'nameAr': 'طلب مرافعة',
    'nameFr': 'Demande de plaidoirie',
    'configuration': {},
  },
];
const province = {'id': 'p', 'nameAr': 'خنشلة', 'nameFr': 'Khenchela'};
const court = {
  'province': province,
  'id': 'c',
  'provinceId': 'p',
  'nameAr': 'محكمة الندى',
  'nameFr': 'Tribunal Rosée',
};
const department = {
  'nameAr': 'القسم المدني',
  'nameFr': 'Section civile',
  'court': court,
  'id': 'd',
  'courtId': 'c',
  'departmentRequestTypedepartment': [
    {'typeId': 'postpone'},
    {'typeId': 'plead'},
  ],
};
const user = {
  'profile': {'registrationNumber': 'KH-0248', 'provinceId': 'p'},
  'firstName': 'ليان',
  'lastName': 'التجريبية',
  'mustChangePassword': false,
};
final records = [
  for (int i = 0; i < 4; i++)
    {
      'id': 'r$i',
      'type': sampleTypes[i % 2],
      'status': ['SUBMITTED', 'RECEIVED', 'PROCESSED', 'FORWARDED'][i],
      'createdAt': '2026-12-${22 - i}T10:30:00Z',
      'referenceNumber': 'REQ-2026-0001${42 - i}',
      'department': department,
      'caseNumber': '0021/26',
      'concernedPersonName': 'اسم تجريبي',
      'lawyerNameSnapshot': 'ليان التجريبية',
      'requestHistoryrequest': [
        {'createdAt': '2026-12-22T10:30:00Z', 'newStatus': 'SUBMITTED'},
      ],
      'requestRevisionrequest': [],
    },
];
void main() {
  tz.initializeTimeZones();
  setUpAll(() async {
    for (final entry in {
      'MaterialIcons': 'fonts/MaterialIcons-Regular.otf',
      'Cairo': 'assets/fonts/cairo.ttf',
      'Inter': 'assets/fonts/inter.ttf',
    }.entries) {
      await (FontLoader(
        entry.key,
      )..addFont(rootBundle.load(entry.value))).load();
    }
  });
  testWidgets(
    'Phone walkthrough in Arabic and French, with narrow-screen navigation',
    (tester) async {
      tester.view.devicePixelRatio = 1;
      tester.view.physicalSize = const Size(390, 844);
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      language = 'ar';
      FlutterSecureStorage.setMockInitialValues({});
      final algiersNow = DateTime.now().toUtc().add(const Duration(hours: 1));
      final tomorrow = DateTime.utc(
        algiersNow.year,
        algiersNow.month,
        algiersNow.day + 1,
      ).toIso8601String().substring(0, 10);
      final container = ProviderContainer(),
          a = container.read(session.notifier);
      addTearDown(container.dispose);
      a.dio.interceptors.add(
        InterceptorsWrapper(
          onRequest: (o, h) {
            final p = o.path;
            final dynamic result = p.startsWith('requests/me')
                ? {'items': records, 'total': records.length}
                : p.startsWith('notifications?')
                ? {'items': [], 'total': 0, 'unread': 2}
                : p.startsWith('requests/intake-status')
                ? {'targetDate': tomorrow, 'closed': false}
                : p.startsWith('requests/')
                ? records.first
                : {
                    'statistics': {
                      'status': [
                        {'status': 'SUBMITTED', '_count': 3},
                        {'status': 'RECEIVED', '_count': 12},
                      ],
                    },
                    'requests': records.first,
                    'request-types': sampleTypes,
                    'departments': [department],
                    'provinces': [province],
                    'courts': [court],
                    'settings': {
                      'defaultProvince': 'p',
                      'allowEdit': true,
                      'allowCancel': true,
                    },
                  }[p];
            h.resolve(Response(requestOptions: o, data: result));
          },
        ),
      );
      final boundary = GlobalKey();
      await tester.pumpWidget(
        RepaintBoundary(
          key: boundary,
          child: UncontrolledProviderScope(
            container: container,
            child: const Mizan(),
          ),
        ),
      );
      await tester.runAsync(() async {
        for (final img in ['report', 'mizan', 'court', 'pleading']) {
          await precacheImage(
            AssetImage('assets/brand/$img.png'),
            tester.element(find.byType(Scaffold).first),
          );
        }
      });
      Future<void> snapshot(String file) async {
        await tester.pump();
        if (!const bool.fromEnvironment('CAPTURE')) return;
        final b =
            boundary.currentContext!.findRenderObject()!
                as RenderRepaintBoundary;
        await tester.runAsync(() async {
          final img = await b.toImage(pixelRatio: 1.5);
          final bytes = (await img.toByteData(format: ui.ImageByteFormat.png))!;
          await Directory('build/previews').create(recursive: true);
          await File('build/previews/$file.png')
              .writeAsBytes(bytes.buffer.asUint8List());
          img.dispose();
        });
      }

      await tester.pump(const Duration(milliseconds: 800));
      await snapshot('launch');
      a.update({'loading': false});
      await tester.pumpAndSettle();
      await snapshot('login');
      await tester.tap(find.text('Français'));
      await tester.pumpAndSettle();
      await snapshot('login-fr');
      language = 'ar';
      a.update({'user': user});
      await tester.pumpAndSettle();
      await snapshot('home');
      for (final i in [0, 1]) {
        await tester.tap(find.text(sampleTypes[i]['nameAr'] as String).first);
        await tester.pumpAndSettle();
        expect(find.byType(RequestForm), findsOneWidget);
        await snapshot('form$i');
        await tester.tap(find.byType(BackButton));
        await tester.pumpAndSettle();
      }
      await tester.tap(find.textContaining('REQ-2026-000142').first);
      await tester.pumpAndSettle();
      await snapshot('detail');
      await tester.tap(find.byType(BackButton));
      await tester.pumpAndSettle();
      language = 'fr';
      a.update({'lang': 'fr'});
      await tester.pumpAndSettle();
      await snapshot('home-fr');
      Future<void> tapLabel(String label) async {
        final target = find.text(label).last;
        await tester.ensureVisible(target);
        await tester.pumpAndSettle();
        await tester.tap(target);
        await tester.pumpAndSettle();
      }

      for (final i in [0, 1]) {
        await tester.tap(find.text(sampleTypes[i]['nameFr'] as String).first);
        await tester.pumpAndSettle();
        expect(
          find.textContaining('Motif du report'),
          i == 0 ? findsOneWidget : findsNothing,
        );
        await snapshot('form$i-fr');
        await tapLabel('Tribunal');
        await tapLabel('Tribunal Rosée');
        expect(find.text('Section'), findsNothing);
        await tester.enterText(find.byType(TextFormField).at(0), '0021/26');
        await tester.enterText(
          find.byType(TextFormField).at(1),
          'Exemple fictif',
        );
        await tapLabel('Vérifier');
        expect(find.text('0021/26'), findsOneWidget);
        expect(find.text('Exemple fictif'), findsOneWidget);
        await snapshot('review$i-fr');
        await tapLabel('Confirmer et envoyer');
        expect(find.text('Enregistrement confirmé'), findsOneWidget);
        await snapshot('receipt-fr');
        await tester.tap(find.byType(BackButton));
        await tester.pumpAndSettle();
      }
      tester.view.physicalSize = const Size(320, 660);
      await tester.pumpAndSettle();
      await snapshot('narrow-fr');
      await tester.tap(find.byIcon(Icons.folder_outlined));
      await tester.pumpAndSettle();
      expect(find.text('Mes demandes'), findsOneWidget);
      await tester.tap(find.byIcon(Icons.person_outline));
      await tester.pumpAndSettle();
      await snapshot('profile-fr');
    },
  );
}
