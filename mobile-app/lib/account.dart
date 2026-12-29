part of 'app.dart';

class Account extends ConsumerStatefulWidget {
  final bool login, forced;
  const Account({super.key, this.login = false, this.forced = false});
  @override
  ConsumerState<Account> createState() => _AccountState();
}

class _AccountState extends ConsumerState<Account> {
  final form = GlobalKey<FormState>();
  final data = <String, dynamic>{};
  bool show = false, busy = false, remember = true, change = false;
  String error = '';
  Future<void> action(Future<void> Function() fn) async {
    if (busy) return;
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

  Future<void> submit() => action(() async {
    if (!form.currentState!.validate()) return;
    if (widget.forced && data['next'] != data['confirm']) {
      setState(
        () => error = tr(
          'كلمتا المرور غير متطابقتين',
          'Les mots de passe ne correspondent pas.',
        ),
      );
      return;
    }
    FocusScope.of(context).unfocus();
    final a = ref.read(session.notifier);
    if (widget.login) {
      await a.login(data['username'].trim(), data['password'], remember);
      router.go('/');
    } else {
      final pass = widget.forced || change;
      final result = pass
          ? await a.api(
              'auth/change-password',
              body: {
                if (!widget.forced) 'current': data['password'],
                'next': data['next'],
              },
            )
          : await a.api(
              'users/me',
              patch: true,
              body: {
                'phone': data['phone'],
                'email': data['email'] == '' ? null : data['email'],
              },
            );
      a.update({'user': result});
      if (widget.forced) {
        router.go('/');
        return;
      }
      if (mounted) {
        data.remove('password');
        data.remove('next');
        setState(() {
          change = false;
          show = false;
        });
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(tr('تم حفظ التغييرات', 'Modifications enregistrées')),
          ),
        );
      }
    }
  });
  Future<void> logout(bool all) async {
    if (all &&
        await showDialog<bool>(
              context: context,
              builder: (ctx) => AlertDialog(
                title: Text(
                  tr(
                    'الخروج من جميع الأجهزة؟',
                    'Déconnexion de tous les appareils ?',
                  ),
                ),
                actions: [
                  TextButton(
                    onPressed: () => Navigator.pop(ctx, false),
                    child: Text(tr('رجوع', 'Retour')),
                  ),
                  FilledButton(
                    onPressed: () => Navigator.pop(ctx, true),
                    child: Text(tr('خروج', 'Déconnexion')),
                  ),
                ],
              ),
            ) !=
            true) {
      return;
    }
    if (!mounted) return;
    await action(() async {
      await ref.read(session.notifier).logout(all);
      router.go('/');
    });
  }

  Widget support(String value) => TextButton.icon(
    onPressed: () async {
      if (value.isNotEmpty) {
        try {
          if (await launchUrl(
            Uri(scheme: value.contains('@') ? 'mailto' : 'tel', path: value),
          )) {
            return;
          }
        } catch (_) {}
      }
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              value.isEmpty
                  ? tr(
                      'يرجى الاتصال بالإدارة المحلية',
                      'Contactez votre administration locale',
                    )
                  : value,
            ),
          ),
        );
      }
    },
    icon: const Icon(Icons.headset_mic_outlined, size: 19),
    label: Text(tr('الاتصال بالإدارة', 'Assistance')),
  );
  Widget privacyLink() => TextButton(
    onPressed: () async {
      final uri = Uri.parse(privacyPolicyUrl);
      if (!await launchUrl(uri, mode: LaunchMode.externalApplication) && mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(tr('تعذر فتح سياسة الخصوصية', 'Impossible d’ouvrir la politique de confidentialité'))),
        );
      }
    },
    child: Text(tr('سياسة الخصوصية', 'Politique de confidentialité')),
  );
  @override
  Widget build(BuildContext context) {
    final s = ref.watch(session),
        a = ref.read(session.notifier),
        u = s['user'],
        login = widget.login,
        pass = widget.forced || change;
    if (!login && u == null) return const SizedBox();
    final contact = s['support'] ?? '';
    if (!login) {
      data.putIfAbsent('phone', () => u['phone']);
      data.putIfAbsent('email', () => u['email']);
    }
    final languageButton = TextButton.icon(
      onPressed: busy ? null : () => action(a.switchLanguage),
      icon: const Icon(Icons.language_rounded, size: 18),
      label: Text(tr('Français', 'العربية')),
      style: TextButton.styleFrom(foregroundColor: login ? Colors.white : blue),
    );
    final password = field(
      data,
      'password',
      pass
          ? tr('كلمة المرور الحالية', 'Mot de passe actuel')
          : tr('كلمة المرور', 'Mot de passe'),
      secret: !show,
      icon: Icons.lock_outline_rounded,
      action: pass ? TextInputAction.next : TextInputAction.done,
      submit: pass ? null : (_) => submit(),
      suffix: IconButton(
        tooltip: show ? tr('إخفاء', 'Masquer') : tr('إظهار', 'Afficher'),
        icon: Icon(
          show ? Icons.visibility_off_outlined : Icons.visibility_outlined,
          size: 22,
        ),
        onPressed: () => setState(() => show = !show),
      ),
    );
    if (login) {
      return Scaffold(
        backgroundColor: Colors.white,
        body: AnnotatedRegion<SystemUiOverlayStyle>(
          value: SystemUiOverlayStyle.light,
          child: LayoutBuilder(
            builder: (context, box) {
              final h = (MediaQuery.sizeOf(context).height * .34).clamp(
                235.0,
                330.0,
              );
              return SingleChildScrollView(
                keyboardDismissBehavior:
                    ScrollViewKeyboardDismissBehavior.onDrag,
                child: Column(
                  children: [
                    SizedBox(
                      height: h,
                      child: Stack(
                        fit: StackFit.expand,
                        children: [
                          const ColoredBox(color: navy),
                          Positioned(
                            left: -68,
                            right: -68,
                            bottom: -40,
                            child: ShaderMask(
                              shaderCallback: (rect) => const LinearGradient(
                                colors: [
                                  Colors.white,
                                  Colors.white24,
                                  Colors.transparent,
                                  Colors.transparent,
                                  Colors.white24,
                                  Colors.white,
                                ],
                                stops: [0, .24, .4, .6, .76, 1],
                              ).createShader(rect),
                              blendMode: BlendMode.dstIn,
                              child: const Architecture(opacity: .85),
                            ),
                          ),
                          SafeArea(
                            bottom: false,
                            child: Align(
                              alignment: AlignmentDirectional.topEnd,
                              child: Padding(
                                padding: const EdgeInsetsDirectional.only(
                                  end: 12,
                                ),
                                child: languageButton,
                              ),
                            ),
                          ),
                          Center(
                            child: Padding(
                              padding: const EdgeInsets.only(top: 12),
                              child: Reveal(
                                scale: .9,
                                child: Column(
                                  mainAxisSize: MainAxisSize.min,
                                  children: [
                                    const Brand(width: 80),
                                    const SizedBox(height: 7),
                                    wordmark(35),
                                  ],
                                ),
                              ),
                            ),
                          ),
                          const Positioned(
                            bottom: -1,
                            left: 0,
                            right: 0,
                            child: DecoratedBox(
                              decoration: BoxDecoration(
                                color: Colors.white,
                                borderRadius: BorderRadius.vertical(
                                  top: Radius.circular(32),
                                ),
                              ),
                              child: SizedBox(height: 32),
                            ),
                          ),
                        ],
                      ),
                    ),
                    SafeArea(
                      top: false,
                      child: ConstrainedBox(
                        constraints: const BoxConstraints(maxWidth: 500),
                        child: Padding(
                          padding: const EdgeInsets.fromLTRB(26, 2, 26, 18),
                          child: Reveal(
                            delay: 65,
                            child: Form(
                              key: form,
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.stretch,
                                children: [
                                  Text(
                                    tr('دخول المحامي', 'Espace avocat'),
                                    style: const TextStyle(
                                      fontSize: 26,
                                      fontWeight: FontWeight.w800,
                                      height: 1.45,
                                    ),
                                  ),
                                  const SizedBox(height: 5),
                                  caption(
                                    tr(
                                      'سجّل الدخول لإرسال طلباتك ومتابعتها.',
                                      'Connectez-vous pour déposer et suivre vos demandes.',
                                    ),
                                  ),
                                  const SizedBox(height: 20),
                                  field(
                                    data,
                                    'username',
                                    tr(
                                      'اسم المستخدم أو المعرّف الداخلي',
                                      'Identifiant ou référence interne',
                                    ),
                                    icon: Icons.badge_outlined,
                                    action: TextInputAction.next,
                                  ),
                                  password,
                                  Row(
                                    children: [
                                      Checkbox(
                                        value: remember,
                                        onChanged: (v) =>
                                            setState(() => remember = v!),
                                        shape: RoundedRectangleBorder(
                                          borderRadius: BorderRadius.circular(
                                            5,
                                          ),
                                        ),
                                        visualDensity: VisualDensity.compact,
                                      ),
                                      Expanded(
                                        child: InkWell(
                                          onTap: () => setState(
                                            () => remember = !remember,
                                          ),
                                          child: Padding(
                                            padding: const EdgeInsets.symmetric(
                                              vertical: 12,
                                            ),
                                            child: Text(
                                              tr(
                                                'تذكر الجلسة',
                                                'Rester connecté',
                                              ),
                                              style: const TextStyle(
                                                fontSize: 14,
                                                fontWeight: FontWeight.w600,
                                              ),
                                            ),
                                          ),
                                        ),
                                      ),
                                    ],
                                  ),
                                  gap,
                                  if (error.isNotEmpty) feedback(error),
                                  actionButton(
                                    tr('دخول', 'Connexion'),
                                    busy ? null : submit,
                                  ),
                                  gap,
                                  Center(child: support(contact)),
                                  Center(child: privacyLink()),
                                  const SizedBox(height: 10),
                                  Center(
                                    child: Text(
                                      tr(
                                        'منصة المحامي',
                                        'Plateforme de l’avocat',
                                      ),
                                      style: const TextStyle(
                                        color: muted,
                                        fontSize: 11,
                                        letterSpacing: 1.1,
                                      ),
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ),
                        ),
                      ),
                    ),
                  ],
                ),
              );
            },
          ),
        ),
      );
    }
    return Scaffold(
      appBar: AppBar(
        title: Text(
          widget.forced
              ? tr('تأمين الحساب', 'Sécurité')
              : tr('حسابي', 'Mon compte'),
        ),
        actions: [languageButton],
      ),
      bottomNavigationBar: widget.forced ? null : const Tabs(3),
      body: SafeArea(
        top: false,
        child: SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(20, 4, 20, 28),
          child: Reveal(
            child: Form(
              key: form,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Container(
                    decoration: BoxDecoration(
                      borderRadius: rounded,
                      color: navy,
                    ),
                    padding: const EdgeInsets.all(20),
                    child: Row(
                      children: [
                        const Brand(width: 44),
                        const SizedBox(width: 16),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                name(u),
                                style: const TextStyle(
                                  color: Colors.white,
                                  fontSize: 20,
                                  fontWeight: FontWeight.w700,
                                ),
                              ),
                              Text(
                                "${u['username']}  ·  ${tr('نشط', 'Actif')}",
                                style: const TextStyle(color: gold),
                              ),
                            ],
                          ),
                        ),
                      ],
                    ),
                  ),
                  gap,
                  paper(
                    Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        heading(
                          pass
                              ? tr(
                                  'تغيير كلمة المرور',
                                  'Changer le mot de passe',
                                )
                              : tr('معلومات الاتصال', 'Coordonnées'),
                        ),
                        if (pass) ...[
                          caption(
                            tr(
                              'اختر كلمة مرور جديدة من 8 أحرف على الأقل.',
                              'Choisissez au moins 8 caractères.',
                            ),
                          ),
                          if (!widget.forced) password,
                          field(
                            data,
                            'next',
                            tr('كلمة المرور الجديدة', 'Nouveau mot de passe'),
                            secret: !show,
                            icon: Icons.key_outlined,
                          ),
                          if (widget.forced)
                            field(
                              data,
                              'confirm',
                              tr(
                                'تأكيد كلمة المرور الجديدة',
                                'Confirmer le nouveau mot de passe',
                              ),
                              secret: !show,
                              icon: Icons.verified_user_outlined,
                            ),
                        ] else ...[
                          field(
                            data,
                            'phone',
                            tr('الهاتف', 'Téléphone'),
                            required: false,
                            icon: Icons.phone_outlined,
                            type: TextInputType.phone,
                          ),
                          field(
                            data,
                            'email',
                            tr('البريد الإلكتروني', 'Courriel'),
                            required: false,
                            icon: Icons.mail_outline,
                            type: TextInputType.emailAddress,
                          ),
                        ],
                        gap,
                        if (error.isNotEmpty) feedback(error),
                        actionButton(
                          tr('حفظ', 'Enregistrer'),
                          busy ? null : submit,
                          icon: Icons.check,
                        ),
                        if (!widget.forced)
                          TextButton(
                            onPressed: busy
                                ? null
                                : () => setState(() {
                                    change = !change;
                                    show = false;
                                    error = '';
                                  }),
                            child: Text(
                              change
                                  ? tr('رجوع', 'Retour')
                                  : tr(
                                      'تغيير كلمة المرور',
                                      'Changer le mot de passe',
                                    ),
                            ),
                          ),
                      ],
                    ),
                  ),
                  gap,
                  paper(
                    Column(
                      children: [
                        for (final all in [false, true])
                          ListTile(
                            contentPadding: EdgeInsets.zero,
                            leading: Icon(
                              all ? Icons.devices_outlined : Icons.logout,
                              color: all ? muted : red,
                            ),
                            title: Text(
                              all
                                  ? tr(
                                      'الخروج من جميع الأجهزة',
                                      'Déconnexion globale',
                                    )
                                  : tr('خروج', 'Déconnexion'),
                              style: TextStyle(
                                fontSize: 14,
                                color: all ? navy : red,
                              ),
                            ),
                            onTap: busy ? null : () => logout(all),
                          ),
                      ],
                    ),
                  ),
                  support(contact),
                  Center(child: privacyLink()),
                  if (contact.isNotEmpty) Center(child: caption(contact)),
                  const UpdateSettings(),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
