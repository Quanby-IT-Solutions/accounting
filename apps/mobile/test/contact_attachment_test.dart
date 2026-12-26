import 'package:flutter/material.dart';
import 'package:flutter_email_sender/flutter_email_sender.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/public_info/data/public_info_copy.dart';
import 'package:mobile/features/public_info/data/support_mail.dart';
import 'package:mobile/features/public_info/presentation/contact_form.dart';

void main() {
  Future<List<Email>> pump(
    WidgetTester tester, {
    required SupportAttachment file,
    bool opens = true,
  }) async {
    final sent = <Email>[];
    tester.view.physicalSize = const Size(360, 640);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          supportAttachmentPickerProvider.overrideWithValue(() async => file),
          supportMailerProvider.overrideWithValue((email) async {
            sent.add(email);
            return opens;
          }),
        ],
        child: const MaterialApp(
          home: Scaffold(body: SingleChildScrollView(child: ContactForm())),
        ),
      ),
    );
    return sent;
  }

  Future<void> tap(WidgetTester tester, Finder finder) async {
    await tester.ensureVisible(finder);
    await tester.pumpAndSettle();
    await tester.tap(finder);
    await tester.pumpAndSettle();
  }

  Future<void> fillAndSend(WidgetTester tester) async {
    await tester.enterText(find.byKey(const Key('contact-name')), 'Ana');
    await tester.enterText(find.byKey(const Key('contact-email')), 'a@b.ph');
    for (final (label, option) in [
      (ContactForm.roleLabel, 'Client'),
      (ContactForm.topicLabel, 'Technical issue'),
    ]) {
      await tap(tester, find.byKey(ValueKey('contact-$label')));
      await tap(tester, find.text(option).last);
    }
    await tester.enterText(find.byKey(const Key('contact-message')), 'Help');
    await tap(tester, find.byType(Checkbox));
    await tap(tester, find.text(ContactForm.submit));
  }

  const small = (name: 'scan.pdf', path: '/tmp/scan.pdf', size: 1024);

  testWidgets('the chosen file goes with the email to support', (tester) async {
    final sent = await pump(tester, file: small);
    await tap(tester, find.byKey(const Key('contact-attachment')));
    expect(find.text('scan.pdf'), findsOneWidget);
    await fillAndSend(tester);
    expect(sent.single.recipients, [SupportCopy.supportEmail]);
    expect(sent.single.subject, ContactForm.subject);
    expect(sent.single.attachmentPaths, ['/tmp/scan.pdf']);
    expect(sent.single.body, contains('Help'));
  });

  testWidgets('a file over 25 MB is refused', (tester) async {
    await pump(
      tester,
      file: (name: 'big.pdf', path: '/tmp/big.pdf', size: 26 * 1024 * 1024),
    );
    await tap(tester, find.byKey(const Key('contact-attachment')));
    expect(find.text(SupportCopy.attachmentTooBig), findsOneWidget);
    expect(find.text('big.pdf'), findsNothing);
  });

  testWidgets('a phone that cannot attach says so', (tester) async {
    await pump(tester, file: small, opens: false);
    await tap(tester, find.byKey(const Key('contact-attachment')));
    await fillAndSend(tester);
    expect(find.text(ContactForm.attachFailed), findsOneWidget);
  });
}
