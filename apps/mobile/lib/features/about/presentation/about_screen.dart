import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:mobile/core/app_info/app_update_gate.dart';
import 'package:mobile/core/app_info/app_version.dart';
import 'package:mobile/core/app_info/mobile_app_info.dart';
import 'package:mobile/core/legal/legal_links.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/shared/widgets/brand_logo.dart';
import 'package:mobile/shared/widgets/display/app_avatar.dart';
import 'package:mobile/shared/widgets/lists/entity_row_tile.dart';
import 'package:mobile/shared/widgets/lists/fact_row.dart';
import 'package:mobile/shared/widgets/lists/grouped_list_card.dart';

/// About this app (REL-7), under Setup. Open to every signed-in user: it
/// needs no page grant.
const aboutRoute = '/more/about';

/// Flutter's licence page, named for the app and, when known, its build.
/// Over the shell: the page has its own app bar.
void showAppLicences(BuildContext context, InstalledApp? installed) =>
    showLicensePage(
      context: context,
      applicationName: BrandLogo.name,
      applicationVersion: installed?.label,
      useRootNavigator: true,
    );

/// What is installed on this device, and the registered software it talks
/// to. The registered name and version are the server's: shown as they
/// arrive, never written in the app (BRAND-1).
class AboutScreen extends ConsumerWidget {
  const AboutScreen({super.key});

  static const _unknown = 'Not available';

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final installed = ref.watch(installedAppProvider);
    final server = ref.watch(mobileAppInfoProvider);
    // Its own (transparent) Material, for the rows' ink (see MoreScreen).
    return Material(
      type: MaterialType.transparency,
      child: ListView(
        padding: AppLayout.scrollPadding(
          context,
          const EdgeInsets.fromLTRB(
            AppSpacing.s16,
            AppSpacing.s8,
            AppSpacing.s16,
            AppSpacing.s16,
          ),
        ),
        children: [
          const AppGroupLabel('This app'),
          GroupedListCard(
            children: [
              const _Fact('App', BrandLogo.name),
              _Fact('Version', installed?.version ?? _unknown),
              _Fact(
                'Build',
                installed == null || installed.build.isEmpty
                    ? _unknown
                    : installed.build,
              ),
              _Fact(
                'Platform',
                installed == null
                    ? _unknown
                    : appPlatformLabel(installed.platform),
              ),
            ],
          ),
          const SizedBox(height: AppSpacing.s16),
          const AppGroupLabel('Registered software'),
          GroupedListCard(
            children: switch (server) {
              AsyncData(:final value) => [
                _Fact('Software name', value.softwareName),
                _Fact(
                  'Software version',
                  '${value.softwareVersionLabel} (${value.softwareVersion})',
                ),
              ],
              AsyncError() => [
                EntityRowTile(
                  icon: LucideIcons.refreshCw,
                  title: 'Could not load',
                  subtitle: 'Tap to try again',
                  semanticsLabel:
                      'Registered software could not load. Tap to try again',
                  onTap: () => ref.invalidate(mobileAppInfoProvider),
                ),
              ],
              _ => const [
                _Fact('Software name', 'Loading…'),
                _Fact('Software version', 'Loading…'),
              ],
            },
          ),
          const SizedBox(height: AppSpacing.s16),
          GroupedListCard(
            children: [
              EntityRowTile(
                icon: LucideIcons.scrollText,
                title: 'Open-source licences',
                showChevron: true,
                onTap: () => showAppLicences(context, installed),
              ),
              // STR-3: the store policies ask for both inside the app.
              for (final page in LegalPage.values)
                EntityRowTile(
                  icon: page == LegalPage.privacyPolicy
                      ? LucideIcons.shieldCheck
                      : LucideIcons.fileText,
                  title: page.label,
                  subtitle: 'Opens in the browser',
                  semanticsLabel: '${page.label}. Opens in the browser',
                  trailing: const Icon(LucideIcons.externalLink),
                  onTap: () => openLegalPage(context, ref, page),
                ),
            ],
          ),
        ],
      ),
    );
  }
}

/// One fact in a card: the label, and its value at the right edge.
class _Fact extends StatelessWidget {
  const _Fact(this.label, this.value);

  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return ConstrainedBox(
      constraints: const BoxConstraints(minHeight: AppSizes.control),
      child: Padding(
        padding: const EdgeInsets.symmetric(
          horizontal: AppSpacing.s16,
          vertical: AppSpacing.s12,
        ),
        child: Align(
          alignment: AlignmentDirectional.centerStart,
          child: FactRow(
            label,
            value,
            labelStyle: AppTypography.helper(theme),
            valueStyle: AppTypography.rowTitle(theme),
          ),
        ),
      ),
    );
  }
}
