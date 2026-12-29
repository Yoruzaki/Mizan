import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:intl/intl.dart';
import 'package:timezone/timezone.dart' as tz;

typedef Data = Map<String, dynamic>;
const endpoint = String.fromEnvironment(
  'API_URL',
  defaultValue: 'http://10.0.2.2:3100/api/v1/',
);
const privacyPolicyUrl = String.fromEnvironment(
  'PRIVACY_POLICY_URL',
  defaultValue: 'https://mohami40.com/privacy/',
);
// A build pointed at a new host must never send the previous host's session.
final refreshStorageKey = 'refresh.${Uri.encodeComponent(endpoint)}';
final session = NotifierProvider<Session, Data>(Session.new);
String language = 'ar';
String tr(String ar, String fr) => language == 'ar' ? ar : fr;
String name(dynamic x) {
  if (x == null) return '—';
  final labelled = x[tr('nameAr', 'nameFr')];
  if (labelled != null) return labelled;
  final profile = x['profile'];
  if (profile != null) {
    final parts = [
      profile[tr('firstNameAr', 'firstNameFr')],
      profile[tr('lastNameAr', 'lastNameFr')],
    ].whereType<String>().where((part) => part.isNotEmpty).toList();
    if (parts.isNotEmpty) return parts.join(' ');
  }
  return "${x['firstName']} ${x['lastName']}";
}

String stamp(String input) => DateFormat('dd/MM/yyyy HH:mm').format(
  tz.TZDateTime.from(DateTime.parse(input), tz.getLocation('Africa/Algiers')),
);
Map<String, String> get states => {
  'SUBMITTED': tr('تم الإرسال', 'Envoyée'),
  'RECEIVED': tr('تم الاستلام', 'Reçue'),
  'FORWARDED': tr('تمت الإحالة', 'Transmise'),
  'PROCESSED': tr('تمت المعالجة الإدارية', 'Traitée'),
  'CANCELLED': tr('تم الإلغاء', 'Annulée'),
  'EDIT': tr('تم التعديل', 'Modifiée'),
};
String errorText(Object e) {
  if (e is DioException && e.response?.data is Map) {
    return e.response?.data[language] ??
        tr('تعذر إتمام العملية', 'Opération impossible');
  }
  return tr(
    'تعذّر الاتصال بمنصة المحامي. يُرجى المحاولة مرة أخرى.',
    'Impossible de se connecter à la plateforme de l’avocat. Veuillez réessayer.',
  );
}

class Session extends Notifier<Data> {
  final storage = const FlutterSecureStorage();
  final dio = Dio(
    BaseOptions(
      baseUrl: endpoint,
      connectTimeout: const Duration(seconds: 12),
      receiveTimeout: const Duration(seconds: 22),
      headers: {'X-Legal-Client': '1'},
    ),
  );
  String? access, refresh;
  bool remember = false;
  Future<void>? rotating;
  @override
  Data build() => {'loading': true};
  Data? get user => state['user'];
  void update(Data values) => state = {...state, ...values};
  Future<void> boot() async {
    if (state['loading'] != true) update({'loading': true, 'error': null});
    if (kReleaseMode && !endpoint.startsWith('https://')) {
      state = {
        'error': tr(
          'تعذّر إنشاء اتصال آمن بمنصة المحامي.',
          'Impossible d’établir une connexion sécurisée à la plateforme de l’avocat.',
        ),
      };
      return;
    }
    try {
      language = await storage.read(key: 'lang') ?? 'ar';
      final startup = await Future.wait<Object?>([
        dio.get('health'),
        storage.read(key: refreshStorageKey),
      ]);
      final h = (startup[0] as Response).data;
      update({'support': h['support'], 'maintenance': h['maintenance']});
      if (!h['maintenance']) {
        refresh = startup[1] as String?;
        remember = refresh != null;
        if (remember) await rotate();
      }
      update({'loading': false, 'error': null});
    } catch (e) {
      update({'loading': false, 'error': errorText(e)});
    }
  }

  Future<void> accept(Data data) async {
    if (data['user']['role'] != 'LAWYER') throw StateError('role');
    access = data['access'];
    refresh = data['refresh'];
    await storage.write(
      key: refreshStorageKey,
      value: remember ? refresh : null,
    );
    language = data['user']['lang'];
    await storage.write(key: 'lang', value: language);
    update({'user': data['user'], 'loading': false, 'error': null});
  }

  Future<void> login(String username, String password, bool persist) async {
    remember = persist;
    await accept(
      (await dio.post(
        'auth/login',
        data: {
          'username': username,
          'password': password,
          'remember': persist,
          'mobile': true,
        },
      )).data,
    );
  }

  Future<void> rotate() async {
    try {
      await accept(
        (await dio.post('auth/refresh', data: {'refresh': refresh})).data,
      );
    } on DioException catch (e) {
      if (e.response?.statusCode == 401 || e.response?.statusCode == 400) {
        await clear();
      } else {
        rethrow;
      }
    }
  }

  Future<dynamic> api(
    String path, {
    Data? body,
    bool patch = false,
    String? key,
    bool retry = true,
  }) async {
    final current = access;
    try {
      return (await dio.request(
        path,
        data: body,
        options: Options(
          method: patch
              ? 'PATCH'
              : body == null
              ? 'GET'
              : 'POST',
          headers: {
            'Authorization': 'Bearer $current',
            'Idempotency-Key': ?key,
          },
        ),
      )).data;
    } on DioException catch (e) {
      if (e.response?.statusCode == 503) update({'maintenance': true});
      if (e.response?.statusCode == 401 && retry && refresh != null) {
        if (access == current) {
          await (rotating ??= rotate().whenComplete(() => rotating = null));
        }
        if (access != null) {
          return api(path, body: body, patch: patch, key: key, retry: false);
        }
      }
      if (e.response?.statusCode == 401) await clear();
      rethrow;
    }
  }

  Future<void> clear() async {
    access = null;
    refresh = null;
    await storage.delete(key: refreshStorageKey);
    state = {'support': state['support']};
  }

  Future<void> logout(bool all) async {
    try {
      await api('auth/logout', body: {'all': all});
    } finally {
      await clear();
    }
  }

  Future<void> switchLanguage() async {
    final next = tr('fr', 'ar');
    if (user != null && !user!['mustChangePassword']) {
      update({
        'user': await api('users/me', body: {'lang': next}, patch: true),
      });
    }
    language = next;
    await storage.write(key: 'lang', value: next);
    update({'lang': next});
  }
}
