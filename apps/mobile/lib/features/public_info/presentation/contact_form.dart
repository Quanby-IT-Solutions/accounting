/// The web's Contact form (`marketing-support.tsx`). The web stores nothing:
/// on invoices.ph it opens an email to support, so the app opens one too,
/// with what was typed already in it. Nothing is sent or saved by the app.
library;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/navigation/legal_links.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/public_info/data/public_info_content.dart';
import 'package:mobile/features/public_info/data/public_info_copy.dart';
import 'package:mobile/features/public_info/presentation/public_info_links.dart';
import 'package:mobile/features/public_info/presentation/public_info_widgets.dart';

class ContactForm extends ConsumerStatefulWidget {
  const ContactForm({super.key});

  static const roles = [
    'Client',
    'Partner',
    'Business or enterprise',
    'Someone else',
  ];
  static const topics = [
    'Getting started',
    'Using the service',
    'ID verification',
    'Fees and billing',
    'Invoices and documents',
    'Partnerships',
    'Agreements',
    'Technical issue',
    'Enterprise teams or API',
    'Something else',
  ];
  static const nameLabel = 'Name';
  static const emailLabel = 'Your email';
  static const roleLabel = 'I am a';
  static const topicLabel = 'Topic';
  static const messageLabel = 'Message';
  static const messageHelp =
      'Include your invoice or reference number and a short description of '
      'the issue, if you know them.';
  static const privacyNote =
      'invoices.ph uses the details in this form to handle your support '
      'request under the Data Privacy Act of 2012 (RA 10173).';
  static const consent =
      'I have read the privacy notice (version 2026-10-17) and I consent to '
      'this use of my personal data.';
  static const consentMissing = 'Tick the box to continue.';
  static const submit = 'Continue to send ticket';
  static const sendNote =
      'Your email app opens with the message ready. Attach any file there, '
      'then press send.';
  static const subject = 'New support request';

  @override
  ConsumerState<ContactForm> createState() => _ContactFormState();
}

class _ContactFormState extends ConsumerState<ContactForm> {
  final _formKey = GlobalKey<FormState>();
  final _name = TextEditingController();
  final _email = TextEditingController();
  final _message = TextEditingController();
  String? _role;
  String? _topic;
  var _consent = false;
  var _consentMissing = false;

  @override
  void dispose() {
    _name.dispose();
    _email.dispose();
    _message.dispose();
    super.dispose();
  }

  String? _required(String? value) =>
      value == null || value.trim().isEmpty ? 'Fill in this field.' : null;

  Future<void> _submit() async {
    final valid = _formKey.currentState!.validate();
    setState(() => _consentMissing = !_consent);
    if (!valid || !_consent) return;
    final body = [
      'Name: ${_name.text.trim()}',
      'Email: ${_email.text.trim()}',
      'I am a: $_role',
      'Topic: $_topic',
      '',
      _message.text.trim(),
    ].join('\r\n');
    // Built by hand: `Uri(queryParameters:)` writes spaces as "+", which a
    // mail app shows literally.
    await openOutside(
      context,
      ref,
      Uri.parse(
        'mailto:${SupportCopy.supportEmail}'
        '?subject=${Uri.encodeComponent(ContactForm.subject)}'
        '&body=${Uri.encodeComponent(body)}',
      ),
    );
  }

  Widget _choice(
    String label,
    List<String> options,
    String? value,
    ValueChanged<String?> onChanged,
  ) => DropdownButtonFormField<String>(
    initialValue: value,
    isExpanded: true,
    decoration: InputDecoration(labelText: label),
    items: [
      for (final option in options)
        DropdownMenuItem(value: option, child: Text(option)),
    ],
    validator: _required,
    onChanged: onChanged,
  );

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    const gap = SizedBox(height: AppSpacing.s12);
    return Form(
      key: _formKey,
      child: PublicCard(
        children: [
          TextFormField(
            controller: _name,
            decoration: const InputDecoration(labelText: ContactForm.nameLabel),
            autofillHints: const [AutofillHints.name],
            textCapitalization: TextCapitalization.words,
            textInputAction: TextInputAction.next,
            validator: _required,
          ),
          gap,
          TextFormField(
            controller: _email,
            decoration: const InputDecoration(
              labelText: ContactForm.emailLabel,
            ),
            autofillHints: const [AutofillHints.email],
            keyboardType: TextInputType.emailAddress,
            textInputAction: TextInputAction.next,
            autocorrect: false,
            validator: (value) => (value ?? '').trim().contains('@')
                ? null
                : 'Enter an email address.',
          ),
          gap,
          _choice(
            ContactForm.roleLabel,
            ContactForm.roles,
            _role,
            (value) => setState(() => _role = value),
          ),
          gap,
          _choice(
            ContactForm.topicLabel,
            ContactForm.topics,
            _topic,
            (value) => setState(() => _topic = value),
          ),
          gap,
          TextFormField(
            controller: _message,
            decoration: const InputDecoration(
              labelText: ContactForm.messageLabel,
              helperText: ContactForm.messageHelp,
              helperMaxLines: 3,
              alignLabelWithHint: true,
            ),
            minLines: 4,
            maxLines: 8,
            maxLength: 1500,
            textCapitalization: TextCapitalization.sentences,
            validator: _required,
          ),
          gap,
          LinkedText(const [
            InlinePart('${ContactForm.privacyNote} '),
            InlinePart('Privacy notice', href: privacyPolicyPath),
          ], style: AppTypography.helper(theme)),
          // The card paints its own fill, so the tile needs its own surface
          // for the ink splash.
          Material(
            type: MaterialType.transparency,
            child: CheckboxListTile(
              value: _consent,
              contentPadding: EdgeInsets.zero,
              controlAffinity: ListTileControlAffinity.leading,
              title: Text(
                ContactForm.consent,
                style: theme.textTheme.bodyMedium,
              ),
              onChanged: (value) => setState(() {
                _consent = value ?? false;
                if (_consent) _consentMissing = false;
              }),
            ),
          ),
          if (_consentMissing)
            Semantics(
              liveRegion: true,
              child: Text(
                ContactForm.consentMissing,
                style: theme.textTheme.bodySmall?.copyWith(
                  color: theme.colorScheme.error,
                ),
              ),
            ),
          PublicPageAction(
            label: ContactForm.submit,
            primary: true,
            external: true,
            onPressed: _submit,
          ),
          gap,
          Text(ContactForm.sendNote, style: AppTypography.helper(theme)),
        ],
      ),
    );
  }
}
