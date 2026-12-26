/// The web's Contact and Track a ticket pages (PUB-1). Neither sends anything
/// to this app's server: Contact links the live support page and offers the
/// web's form as a ready email ([ContactForm]); Track a ticket opens the live
/// tracking page (`marketing-support-handoff.tsx`).
library;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/public_info/data/public_info_content.dart';
import 'package:mobile/features/public_info/data/public_info_copy.dart';
import 'package:mobile/features/public_info/presentation/contact_form.dart';
import 'package:mobile/features/public_info/presentation/public_info_links.dart';
import 'package:mobile/features/public_info/presentation/public_info_widgets.dart';
import 'package:mobile/shared/widgets/app_text_field.dart';

/// The live support form, and live ticket tracking.
final contactFormUrl = officialSupportUrl('contact');
final ticketTrackingUrl = officialSupportUrl('track');

class ContactScreen extends ConsumerWidget {
  const ContactScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    return PublicInfoScaffold(
      title: NavCopy.contact,
      children: [
        const PublicPageHeading(
          eyebrow: SupportCopy.contactEyebrow,
          title: SupportCopy.contactTitle,
          lead: SupportCopy.contactLead,
          deadline: true,
        ),
        const PublicCard(
          children: [
            PublicCardTitle(SupportCopy.nextTitle),
            SizedBox(height: AppSpacing.s4),
            Text(SupportCopy.nextBody),
            PublicLinkButton(label: NavCopy.trackTicket, href: '/track'),
          ],
        ),
        const ContactForm(),
        const SizedBox(height: AppSpacing.s16),
        const PublicCard(
          children: [
            PublicCardTitle(SupportCopy.email),
            SizedBox(height: AppSpacing.s4),
            Text(SupportCopy.company),
            PublicLinkButton(
              label: SupportCopy.supportEmail,
              href: 'mailto:${SupportCopy.supportEmail}',
            ),
          ],
        ),
        const PublicCard(
          children: [
            PublicCardTitle(SupportCopy.salesTitle),
            SizedBox(height: AppSpacing.s4),
            Text(SupportCopy.salesBody),
          ],
        ),
      ],
    );
  }
}

class TrackTicketScreen extends ConsumerStatefulWidget {
  const TrackTicketScreen({super.key});

  @override
  ConsumerState<TrackTicketScreen> createState() => _TrackTicketScreenState();
}

/// The web's form. It sends neither field anywhere: like the web away from
/// invoices.ph, it opens the live tracking page.
class _TrackTicketScreenState extends ConsumerState<TrackTicketScreen> {
  final _formKey = GlobalKey<FormState>();

  Future<void> _open() => openOutside(context, ref, ticketTrackingUrl);

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return PublicInfoScaffold(
      title: NavCopy.trackTicket,
      children: [
        const PublicPageHeading(
          eyebrow: SupportCopy.trackEyebrow,
          title: SupportCopy.trackTitle,
          lead: SupportCopy.trackLead,
        ),
        Form(
          key: _formKey,
          child: PublicCard(
            children: [
              LinkedText([
                InlinePart(
                  SupportCopy.openTracking,
                  href: ticketTrackingUrl.toString(),
                ),
                const InlinePart(' ${SupportCopy.trackingTail}'),
              ], style: AppTypography.helper(theme)),
              const SizedBox(height: AppSpacing.s12),
              FieldLabel(
                label: SupportCopy.reference,
                child: TextFormField(
                  key: const Key('track-reference'),
                  autocorrect: false,
                  textInputAction: TextInputAction.next,
                  validator: (value) => (value ?? '').trim().isEmpty
                      ? 'Fill in this field.'
                      : null,
                ),
              ),
              const SizedBox(height: AppSpacing.s12),
              FieldLabel(
                label: SupportCopy.email,
                child: TextFormField(
                  key: const Key('track-email'),
                  autocorrect: false,
                  keyboardType: TextInputType.emailAddress,
                  autofillHints: const [AutofillHints.email],
                  validator: (value) => (value ?? '').trim().contains('@')
                      ? null
                      : 'Enter an email address.',
                ),
              ),
              PublicPageAction(
                label: SupportCopy.showTicket,
                primary: true,
                external: true,
                onPressed: () {
                  if (_formKey.currentState!.validate()) _open();
                },
              ),
            ],
          ),
        ),
        const Align(
          alignment: AlignmentDirectional.centerStart,
          child: PublicLinkButton(
            label: KnowledgeCopy.contactSupport,
            href: '/contact',
          ),
        ),
      ],
    );
  }
}
