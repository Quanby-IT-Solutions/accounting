/// The web's Contact and Track a ticket pages (PUB-1). Neither sends anything
/// to this app's server: Contact links the live support page and offers the
/// web's form as a ready email ([ContactForm]); Track a ticket opens the live
/// tracking page (`marketing-support-handoff.tsx`).
library;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/public_info/data/public_info_copy.dart';
import 'package:mobile/features/public_info/presentation/contact_form.dart';
import 'package:mobile/features/public_info/presentation/public_info_links.dart';
import 'package:mobile/features/public_info/presentation/public_info_widgets.dart';

/// The live support form, and live ticket tracking.
final contactFormUrl = officialSupportUrl('contact');
final ticketTrackingUrl = officialSupportUrl('track');

class ContactScreen extends ConsumerWidget {
  const ContactScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final theme = Theme.of(context);
    return PublicInfoScaffold(
      title: NavCopy.contact,
      children: [
        const PublicPageHeading(
          eyebrow: SupportCopy.contactEyebrow,
          title: SupportCopy.contactTitle,
          lead: SupportCopy.contactLead,
        ),
        Text(
          '${SupportCopy.openContactForm} ${SupportCopy.contactFormTail}',
          style: theme.textTheme.bodyMedium,
        ),
        PublicPageAction(
          label: SupportCopy.openContactForm,
          primary: true,
          external: true,
          onPressed: () => openOutside(context, ref, contactFormUrl),
        ),
        const SizedBox(height: AppSpacing.s16),
        const ContactForm(),
        const PublicCard(
          children: [
            PublicCardTitle(SupportCopy.nextTitle),
            SizedBox(height: AppSpacing.s4),
            Text(SupportCopy.nextBody),
            PublicLinkButton(label: NavCopy.trackTicket, href: '/track'),
          ],
        ),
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

class TrackTicketScreen extends ConsumerWidget {
  const TrackTicketScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final theme = Theme.of(context);
    return PublicInfoScaffold(
      title: NavCopy.trackTicket,
      children: [
        const PublicPageHeading(
          eyebrow: SupportCopy.trackEyebrow,
          title: SupportCopy.trackTitle,
          lead: SupportCopy.trackLead,
        ),
        Text(
          '${SupportCopy.openTracking} ${SupportCopy.trackingTail}',
          style: theme.textTheme.bodyMedium,
        ),
        PublicPageAction(
          label: SupportCopy.openTracking,
          primary: true,
          external: true,
          onPressed: () => openOutside(context, ref, ticketTrackingUrl),
        ),
        const SizedBox(height: AppSpacing.s8),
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
