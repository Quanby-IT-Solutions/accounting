import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/core/theme/brand_colors.dart';
import 'package:mobile/services/api/connection_monitor.dart';

/// Online or offline, in the header: an icon and the word on a soft wash
/// (never colour alone). It shows what the app's last request found;
/// tapping it checks again. Nothing is shown before the first answer.
class ConnectionIndicator extends ConsumerWidget {
  const ConnectionIndicator({
    super.key,
    this.monitor,
    this.iconOnlyWhenOnline = false,
  });

  /// Drops the word "Online" (the tooltip and label keep it); "Offline" is
  /// always written.
  final bool iconOnlyWhenOnline;

  /// Defaults to the app's [connectionMonitor].
  final ConnectionMonitor? monitor;

  @override
  Widget build(BuildContext context, WidgetRef ref) =>
      ValueListenableBuilder<bool?>(
        valueListenable: monitor ?? connectionMonitor,
        builder: (context, online, _) {
          if (online == null) return const SizedBox.shrink();
          final theme = Theme.of(context);
          final (fill, ink) = BrandColors.status(
            theme.colorScheme,
            online ? StatusHue.positive : StatusHue.caution,
          );
          final word = online ? 'Online' : 'Offline';
          final hint = online
              ? 'Online. Tap to check again'
              : 'Offline: the server can’t be reached. Tap to check again';
          // At large text the word goes and the icon stays.
          final compact =
              MediaQuery.textScalerOf(context).scale(1) > 1.3 ||
              online && iconOnlyWhenOnline;
          void check() =>
              ref.read(resumeRevalidationProvider.notifier).revalidate();
          return Tooltip(
            message: hint,
            child: Semantics(
              button: true,
              liveRegion: true,
              label: hint,
              excludeSemantics: true,
              onTap: check,
              child: InkWell(
                onTap: check,
                customBorder: const StadiumBorder(),
                child: ConstrainedBox(
                  constraints: const BoxConstraints(
                    minWidth: 48,
                    minHeight: 48,
                  ),
                  child: Center(
                    widthFactor: 1,
                    child: Container(
                      padding: EdgeInsets.symmetric(
                        horizontal: compact ? AppSpacing.s8 : 10,
                        vertical: 6,
                      ),
                      decoration: BoxDecoration(
                        color: fill,
                        borderRadius: BorderRadius.circular(AppRadii.circle),
                      ),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Icon(
                            online ? LucideIcons.wifi : LucideIcons.wifiOff,
                            size: 16,
                            color: ink,
                          ),
                          if (!compact) ...[
                            const SizedBox(width: 6),
                            Text(
                              word,
                              style: theme.textTheme.labelMedium?.copyWith(
                                fontSize: 12,
                                fontWeight: FontWeight.w700,
                                color: ink,
                              ),
                            ),
                          ],
                        ],
                      ),
                    ),
                  ),
                ),
              ),
            ),
          );
        },
      );
}
