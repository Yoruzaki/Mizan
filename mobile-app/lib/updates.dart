import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:package_info_plus/package_info_plus.dart';
import 'package:url_launcher/url_launcher.dart';

import 'session.dart';

final updateClient = Provider<Dio>((ref) {
  final dio = Dio(
    BaseOptions(
      baseUrl: endpoint,
      connectTimeout: const Duration(seconds: 8),
      receiveTimeout: const Duration(seconds: 8),
    ),
  );
  ref.onDispose(() => dio.close(force: true));
  return dio;
});
final installedPackage = FutureProvider<PackageInfo>(
  (ref) => PackageInfo.fromPlatform(),
  retry: (count, error) => null,
);
final androidUpdate = FutureProvider<Data?>((ref) async {
  if (kIsWeb || defaultTargetPlatform != TargetPlatform.android) return null;
  final installed = await ref.watch(installedPackage.future);
  final data = (await ref.watch(updateClient).get('settings/android-release'))
      .data;
  if (data is! Map || data['enabled'] != true) return null;
  final build = data['build'];
  final current = int.tryParse(installed.buildNumber);
  if (build is! int || current == null || build <= current) return null;
  final uri = Uri.tryParse(data['url']?.toString() ?? '');
  if (uri == null ||
      uri.scheme != 'https' ||
      uri.host.isEmpty ||
      uri.userInfo.isNotEmpty) {
    throw const FormatException('Invalid update link');
  }
  return Map<String, dynamic>.from(data);
}, retry: (count, error) => null);

class UpdateHost extends ConsumerStatefulWidget {
  final Widget child;
  const UpdateHost({super.key, required this.child});
  @override
  ConsumerState<UpdateHost> createState() => _UpdateHostState();
}

class _UpdateHostState extends ConsumerState<UpdateHost>
    with WidgetsBindingObserver {
  DateTime checked = DateTime.now();
  int? dismissed;
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed &&
        DateTime.now().difference(checked) >= const Duration(minutes: 30)) {
      checked = DateTime.now();
      ref.invalidate(androidUpdate);
    }
  }

  @override
  Widget build(BuildContext context) {
    final release = ref.watch(androidUpdate).asData?.value;
    return Column(
      children: [
        if (release != null && release['build'] != dismissed)
          Material(
            color: const Color(0xffeaf2f8),
            child: SafeArea(
              bottom: false,
              child: Padding(
                padding: const EdgeInsets.symmetric(
                  horizontal: 16,
                  vertical: 8,
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Text(
                      '${tr('تحديث متاح', 'Mise à jour disponible')} · ${release['version']}',
                      style: const TextStyle(fontWeight: FontWeight.bold),
                    ),
                    Wrap(
                      alignment: WrapAlignment.end,
                      spacing: 12,
                      children: [
                        TextButton(
                          onPressed: () =>
                              setState(() => dismissed = release['build']),
                          child: Text(tr('لاحقًا', 'Plus tard')),
                        ),
                        UpdateDownload(release: release),
                      ],
                    ),
                  ],
                ),
              ),
            ),
          ),
        Expanded(child: widget.child),
      ],
    );
  }
}

class UpdateDownload extends StatefulWidget {
  final Data release;
  const UpdateDownload({super.key, required this.release});
  @override
  State<UpdateDownload> createState() => _UpdateDownloadState();
}

class _UpdateDownloadState extends State<UpdateDownload> {
  String? error;
  bool busy = false;
  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      FilledButton.icon(
        icon: const Icon(Icons.system_update),
        label: Text(tr('تنزيل التحديث', 'Télécharger la mise à jour')),
        onPressed: busy
            ? null
            : () async {
                setState(() {
                  busy = true;
                  error = null;
                });
                try {
                  final url = Uri.parse(widget.release['url']);
                  if (url.scheme != 'https' ||
                      url.userInfo.isNotEmpty ||
                      !await launchUrl(
                        url,
                        mode: LaunchMode.externalApplication,
                      )) {
                    throw StateError('Download unavailable');
                  }
                } catch (_) {
                  if (mounted) {
                    setState(
                      () => error = tr(
                        'تعذر فتح التنزيل. حاول مجددًا.',
                        'Impossible d’ouvrir le téléchargement. Réessayez.',
                      ),
                    );
                  }
                } finally {
                  if (mounted) setState(() => busy = false);
                }
              },
      ),
      if (error != null)
        Text(error!, style: const TextStyle(color: Colors.red)),
    ],
  );
}

class UpdateSettings extends ConsumerWidget {
  const UpdateSettings({super.key});
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    if (kIsWeb || defaultTargetPlatform != TargetPlatform.android) {
      return const SizedBox.shrink();
    }
    final status = ref.watch(androidUpdate), release = status.asData?.value;
    final installed = ref.watch(installedPackage).asData?.value;
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(
              tr('تحديثات التطبيق', 'Mises à jour de l’application'),
              style: const TextStyle(fontWeight: FontWeight.bold),
            ),
            if (installed != null)
              Text(
                '${tr('منصة المحامي', 'Plateforme de l’avocat')} ${installed.version} (${installed.buildNumber})',
              ),
            if (status.isLoading) const LinearProgressIndicator(),
            if (status.hasError)
              Text(
                tr(
                  'تعذر التحقق. تحقق من اتصال الإنترنت.',
                  'Vérification impossible. Vérifiez votre connexion.',
                ),
              ),
            if (status.hasValue && release == null)
              Text(
                tr(
                  'لا يوجد تحديث أحدث معلن.',
                  'Aucune mise à jour plus récente annoncée.',
                ),
              ),
            if (release != null) ...[
              Text(
                '${tr('إصدار جديد', 'Nouvelle version')} ${release['version']}',
              ),
              Text(release[language == 'ar' ? 'notesAr' : 'notesFr'] ?? ''),
              Text(
                tr(
                  'نزّل الملف وافتحه، ثم أكد التثبيت. قد يطلب أندرويد السماح بالتثبيت من المتصفح.',
                  'Téléchargez puis ouvrez le fichier et confirmez l’installation. Android peut demander d’autoriser l’installation depuis le navigateur.',
                ),
              ),
              UpdateDownload(release: release),
            ],
            TextButton(
              onPressed: status.isLoading
                  ? null
                  : () => ref.invalidate(androidUpdate),
              child: Text(
                tr('التحقق من التحديثات', 'Rechercher une mise à jour'),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
