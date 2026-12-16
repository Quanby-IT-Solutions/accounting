import 'package:flutter/material.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:skeletonizer/skeletonizer.dart';

/// What the skeleton stands in for (spec 2.8).
enum SkeletonLayout {
  /// The figure panel, its action and the metric grid (Dashboard). No
  /// outer margin: it stands where the report will, inside the page's own.
  dashboard,

  /// Six list rows.
  list,

  /// Two form section cards.
  form,
}

/// A loading placeholder shaped like the real layout, built with
/// skeletonizer. One "Loading" live node; the shimmer stops when the
/// platform asks for reduced motion. Never shows earlier numbers.
class AppLoadingSkeleton extends StatelessWidget {
  const AppLoadingSkeleton({
    super.key,
    this.layout = SkeletonLayout.list,
    this.rows = 6,
  });

  final SkeletonLayout layout;
  final int rows;

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    final still = MediaQuery.maybeDisableAnimationsOf(context) ?? false;
    final effect = still
        ? ShimmerEffect(
            baseColor: colors.surfaceContainerLow,
            highlightColor: colors.surfaceContainerLow,
          )
        : ShimmerEffect(
            baseColor: colors.surfaceContainerLow,
            highlightColor: colors.surfaceContainerHigh,
            duration: const Duration(milliseconds: 1200),
          );
    Widget block(double height, {double? width, double radius = 12}) => Bone(
      height: height,
      width: width,
      borderRadius: BorderRadius.circular(radius),
    );
    Widget row() => Padding(
      padding: const EdgeInsets.symmetric(vertical: 8),
      child: Row(
        children: [
          block(40, width: 40),
          const SizedBox(width: 16),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                block(14, width: 160, radius: 6),
                const SizedBox(height: 8),
                block(12, width: 110, radius: 6),
              ],
            ),
          ),
          block(14, width: 64, radius: 6),
        ],
      ),
    );
    final children = switch (layout) {
      SkeletonLayout.dashboard => [
        block(340, radius: AppRadii.hero),
        const SizedBox(height: 12),
        for (var i = 0; i < 2; i++) ...[
          if (i > 0) const SizedBox(height: 8),
          Row(
            children: [
              Expanded(child: block(96, radius: AppRadii.card)),
              const SizedBox(width: 8),
              Expanded(child: block(96, radius: AppRadii.card)),
            ],
          ),
        ],
      ],
      SkeletonLayout.list => [for (var i = 0; i < rows; i++) row()],
      SkeletonLayout.form => [
        block(200, radius: AppRadii.card),
        const SizedBox(height: 16),
        block(140, radius: AppRadii.card),
      ],
    };
    return Semantics(
      container: true,
      liveRegion: true,
      label: 'Loading',
      excludeSemantics: true,
      child: Skeletonizer.zone(
        effect: effect,
        enableSwitchAnimation: !still,
        child: Padding(
          padding: layout == SkeletonLayout.dashboard
              ? EdgeInsets.zero
              : const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            mainAxisSize: MainAxisSize.min,
            children: children,
          ),
        ),
      ),
    );
  }
}
