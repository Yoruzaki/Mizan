import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:timezone/data/latest.dart' as tz;

import 'session.dart';
import 'app.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  tz.initializeTimeZones();
  final container = ProviderContainer();
  runApp(UncontrolledProviderScope(container: container, child: const Mizan()));
  container.read(session.notifier).boot();
}
