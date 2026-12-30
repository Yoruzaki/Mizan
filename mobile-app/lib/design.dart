part of 'app.dart';

const navy = Color(0xff14283f),
    blue = Color(0xff203d59),
    gold = Color(0xffe5bf78),
    ochre = Color(0xff946628),
    mist = Color(0xfff4f6f9),
    muted = Color(0xff607187),
    line = Color(0xffe2e7ed),
    cream = Color(0xfffff2d9),
    success = Color(0xff116b50),
    red = Color(0xffad3030);
const tinyShadow = BoxShadow(
  color: Color(0x09132840),
  blurRadius: 18,
  offset: Offset(0, 5),
);
const gap = SizedBox(height: 16);
final rounded = BorderRadius.circular(20);
bool motion(BuildContext context) => !MediaQuery.disableAnimationsOf(context);
bool compact(BuildContext context) =>
    MediaQuery.sizeOf(context).width < 355 ||
    MediaQuery.textScalerOf(context).scale(16) > 19;
String shortDate(String value) => stamp(value).split(' ').first;
ThemeData mizanTheme() {
  final outline = OutlineInputBorder(
    borderSide: const BorderSide(color: line),
    borderRadius: BorderRadius.circular(14),
  );
  final base = ThemeData(
    useMaterial3: true,
    fontFamily: 'Inter',
    fontFamilyFallback: const ['Cairo'],
    colorScheme: ColorScheme.fromSeed(
      seedColor: navy,
      primary: navy,
      secondary: ochre,
      surface: Colors.white,
      error: red,
    ),
    scaffoldBackgroundColor: mist,
  );
  return base.copyWith(
    textTheme: base.textTheme.apply(bodyColor: navy, displayColor: navy),
    appBarTheme: const AppBarTheme(
      backgroundColor: mist,
      foregroundColor: navy,
      centerTitle: true,
      surfaceTintColor: Colors.transparent,
      scrolledUnderElevation: 0,
      titleTextStyle: TextStyle(
        color: navy,
        fontSize: 18,
        fontWeight: FontWeight.w700,
        fontFamily: 'Inter',
        fontFamilyFallback: ['Cairo'],
      ),
    ),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: Colors.white,
      labelStyle: const TextStyle(color: muted, fontSize: 14),
      hintStyle: const TextStyle(color: muted, fontSize: 14),
      contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 17),
      prefixIconColor: muted,
      suffixIconColor: muted,
      border: outline,
      enabledBorder: outline,
      disabledBorder: outline,
      focusedBorder: outline.copyWith(
        borderSide: const BorderSide(color: blue, width: 1.6),
      ),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        minimumSize: const Size(0, 54),
        backgroundColor: navy,
        foregroundColor: Colors.white,
        textStyle: const TextStyle(
          fontFamily: 'Inter',
          fontFamilyFallback: ['Cairo'],
          fontSize: 16,
          fontWeight: FontWeight.w700,
        ),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(15)),
      ),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(
        minimumSize: const Size(0, 50),
        side: const BorderSide(color: line),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(15)),
      ),
    ),
    dividerTheme: const DividerThemeData(color: line, space: 1, thickness: 1),
    snackBarTheme: SnackBarThemeData(
      backgroundColor: navy,
      behavior: SnackBarBehavior.floating,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
    ),
  );
}

class Reveal extends StatelessWidget {
  final Widget child;
  final int delay, duration;
  final double scale;
  const Reveal({
    super.key,
    required this.child,
    this.delay = 0,
    this.duration = 340,
    this.scale = 1,
  });
  @override
  Widget build(BuildContext context) {
    if (!motion(context)) return child;
    return TweenAnimationBuilder<double>(
      duration: Duration(milliseconds: delay + duration),
      tween: Tween(begin: 0, end: 1),
      curve: Interval(
        delay / (delay + duration),
        1,
        curve: Curves.easeOutCubic,
      ),
      builder: (_, v, child) => Opacity(
        opacity: v,
        child: Transform.translate(
          offset: Offset(0, 14 * (1 - v)),
          child: Transform.scale(scale: scale + (1 - scale) * v, child: child),
        ),
      ),
      child: child,
    );
  }
}

class Brand extends StatelessWidget {
  final double width;
  const Brand({super.key, this.width = 36});
  @override
  Widget build(BuildContext context) => Image.asset(
    'assets/brand/mizan.png',
    width: width,
    height: width * 5 / 6,
    excludeFromSemantics: true,
    filterQuality: FilterQuality.high,
  );
}

Widget wordmark(double size) => Text(
  tr('منصة المحامي', 'Plateforme de l’avocat'),
  style: TextStyle(
    fontSize: size * (language == 'ar' ? .78 : .55),
    color: Colors.white,
    fontWeight: FontWeight.w800,
    height: 1.35,
    letterSpacing: language == 'ar' ? 0 : -.4,
  ),
);

class Architecture extends StatelessWidget {
  final double opacity;
  const Architecture({super.key, this.opacity = .45});
  @override
  Widget build(BuildContext context) => IgnorePointer(
    child: Opacity(
      opacity: opacity,
      child: Image.asset(
        'assets/brand/court.png',
        excludeFromSemantics: true,
        fit: BoxFit.contain,
      ),
    ),
  );
}

Widget heading(String text) => Text(
  text,
  style: const TextStyle(
    fontWeight: FontWeight.w800,
    fontSize: 18,
    height: 1.55,
  ),
);
Widget caption(String text) =>
    Text(text, style: const TextStyle(fontSize: 13, color: muted, height: 1.6));
Widget paper(
  Widget child, {
  EdgeInsetsGeometry padding = const EdgeInsets.all(16),
}) => Container(
  width: double.infinity,
  padding: padding,
  decoration: BoxDecoration(
    color: Colors.white,
    borderRadius: rounded,
    border: Border.all(color: line),
    boxShadow: const [tinyShadow],
  ),
  child: Material(type: MaterialType.transparency, child: child),
);
Widget feedback(String text) => Padding(
  padding: const EdgeInsets.only(bottom: 12),
  child: Semantics(
    liveRegion: true,
    child: Text(
      text,
      style: const TextStyle(color: red, fontWeight: FontWeight.w600),
    ),
  ),
);
Widget actionButton(
  String title,
  VoidCallback? tap, {
  IconData icon = Icons.arrow_forward_rounded,
}) => SizedBox(
  width: double.infinity,
  child: FilledButton(
    onPressed: tap,
    child: AnimatedSwitcher(
      duration: const Duration(milliseconds: 180),
      child: tap == null
          ? const SizedBox.square(
              dimension: 22,
              child: CircularProgressIndicator(color: navy, strokeWidth: 2),
            )
          : Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Flexible(child: Text(title, textAlign: TextAlign.center)),
                const SizedBox(width: 10),
                Icon(icon, size: 21, color: gold),
              ],
            ),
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
  IconData? icon,
  int lines = 1,
  TextInputType? type,
  TextInputAction? action,
  ValueChanged<String>? submit,
}) => Padding(
  padding: const EdgeInsets.symmetric(vertical: 8),
  child: TextFormField(
    key: ValueKey(key),
    initialValue: data[key],
    obscureText: secret,
    keyboardType: type ?? TextInputType.text,
    hintLocales: !secret && (type == null || type == TextInputType.text)
        ? const [Locale('ar', 'DZ'), Locale('fr', 'DZ')]
        : null,
    textInputAction: action,
    onFieldSubmitted: submit,
    maxLines: lines,
    autocorrect:
        !secret && type != TextInputType.emailAddress && key != 'caseNumber',
    enableSuggestions:
        !secret && type != TextInputType.emailAddress && key != 'caseNumber',
    decoration: InputDecoration(
      labelText: title,
      suffixIcon: suffix,
      prefixIcon: icon == null ? null : Icon(icon, size: 21),
    ),
    validator: (v) => required && (v ?? '').trim().isEmpty
        ? tr('حقل مطلوب', 'Champ obligatoire')
        : key == 'next' && (v?.length ?? 0) < 8
        ? tr('8 أحرف على الأقل', '8 caractères minimum')
        : null,
    onChanged: (v) => data[key] = v,
  ),
);
Widget statusChip(String status) {
  final (bg, fg) = switch (status) {
    'SUBMITTED' => (const Color(0xfffff3da), const Color(0xff845415)),
    'RECEIVED' || 'PROCESSED' => (const Color(0xffe2f4ee), success),
    'CANCELLED' => (const Color(0xffffeaea), red),
    _ => (const Color(0xffe6eef9), blue),
  };
  return Container(
    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
    decoration: BoxDecoration(
      color: bg,
      borderRadius: BorderRadius.circular(20),
    ),
    child: Text(
      states[status] ?? status,
      style: TextStyle(color: fg, fontSize: 12, fontWeight: FontWeight.w700),
    ),
  );
}

Widget iconBox(
  IconData icon, {
  Color fg = blue,
  Color bg = mist,
  double size = 44,
}) => Container(
  width: size,
  height: size,
  decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(14)),
  child: Icon(icon, size: size * .5, color: fg),
);

class Tabs extends StatelessWidget {
  final int index;
  const Tabs(this.index, {super.key});
  @override
  Widget build(BuildContext context) {
    final labels = [
      tr('الرئيسية', 'Accueil'),
      tr('طلباتي', 'Demandes'),
      tr('الإشعارات', 'Notifications'),
      tr('حسابي', 'Compte'),
    ];
    return DecoratedBox(
      decoration: const BoxDecoration(
        color: Colors.white,
        border: Border(top: BorderSide(color: line)),
      ),
      child: SafeArea(
        top: false,
        child: Row(
          children: List.generate(4, (i) {
            final selected = index == i;
            return Expanded(
              child: Semantics(
                selected: selected,
                button: true,
                child: Material(
                  color: Colors.transparent,
                  child: InkWell(
                    onTap: () =>
                        context.go(['/', '/history', '/alerts', '/profile'][i]),
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        AnimatedContainer(
                          duration: Duration(
                            milliseconds: motion(context) ? 220 : 0,
                          ),
                          height: 3,
                          width: selected ? 32 : 0,
                          decoration: BoxDecoration(
                            color: gold,
                            borderRadius: BorderRadius.circular(4),
                          ),
                        ),
                        const SizedBox(height: 10),
                        Icon(
                          [
                            Icons.home_outlined,
                            Icons.folder_outlined,
                            Icons.notifications_outlined,
                            Icons.person_outline,
                          ][i],
                          color: selected ? navy : muted,
                          size: 25,
                        ),
                        const SizedBox(height: 3),
                        Padding(
                          padding: const EdgeInsets.symmetric(horizontal: 2),
                          child: Text(
                            labels[i],
                            textAlign: TextAlign.center,
                            style: TextStyle(
                              fontSize: 11,
                              fontWeight: selected
                                  ? FontWeight.w800
                                  : FontWeight.w500,
                              color: selected ? navy : muted,
                            ),
                          ),
                        ),
                        const SizedBox(height: 10),
                      ],
                    ),
                  ),
                ),
              ),
            );
          }),
        ),
      ),
    );
  }
}
