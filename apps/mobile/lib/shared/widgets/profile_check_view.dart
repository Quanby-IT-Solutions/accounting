import 'dart:math' as math;
import 'dart:ui' show ImageFilter;

import 'package:flutter/material.dart';
import 'package:mobile/core/theme/app_styles.dart';

/// The web's "Checking your profile" loading view (the login page's overlay):
/// a turning ring around a pulsing mark, one title, one sentence and three
/// bouncing dots. Colours are theme roles only (BRAND-1). With reduce motion
/// it is the same picture, still.
class ProfileCheckView extends StatefulWidget {
  const ProfileCheckView({
    super.key,
    this.title = 'Checking your profile',
    this.message = 'Preparing your workspace and setup status.',
  });

  final String title;
  final String message;

  @override
  State<ProfileCheckView> createState() => _ProfileCheckViewState();
}

class _ProfileCheckViewState extends State<ProfileCheckView>
    with SingleTickerProviderStateMixin {
  late final AnimationController _controller = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 1500),
  );
  bool _started = false;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final reduced = AppMotion.reduced(context);
    if (reduced && _started) {
      _controller.stop();
      _started = false;
    } else if (!reduced && !_started) {
      _controller.repeat();
      _started = true;
    }
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    return Semantics(
      container: true,
      liveRegion: true,
      label: '${widget.title}. ${widget.message}',
      child: ExcludeSemantics(
        // REL-2: scrolls when large text leaves too little height.
        child: SingleChildScrollView(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 320),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                AnimatedBuilder(
                  animation: _controller,
                  builder: (context, _) => SizedBox.square(
                    dimension: 96,
                    child: CustomPaint(
                      painter: _RingPainter(
                        progress: _controller.value,
                        color: colors.primary,
                      ),
                    ),
                  ),
                ),
                const SizedBox(height: AppSpacing.s24),
                Text(
                  widget.title,
                  style: AppTypography.subScreenTitle(theme),
                  textAlign: TextAlign.center,
                ),
                const SizedBox(height: AppSpacing.s8),
                Text(
                  widget.message,
                  style: theme.textTheme.bodyMedium?.copyWith(
                    color: colors.onSurfaceVariant,
                  ),
                  textAlign: TextAlign.center,
                ),
                const SizedBox(height: AppSpacing.s24),
                AnimatedBuilder(
                  animation: _controller,
                  builder: (context, _) => Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      for (var i = 0; i < 3; i++) ...[
                        if (i > 0) const SizedBox(width: 6),
                        Transform.translate(
                          offset: Offset(0, -6 * _bounce(_controller.value, i)),
                          child: Container(
                            width: 8,
                            height: 8,
                            decoration: BoxDecoration(
                              color: colors.primary.withValues(
                                alpha: i == 1 ? 0.65 : 1,
                              ),
                              shape: BoxShape.circle,
                            ),
                          ),
                        ),
                      ],
                    ],
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  /// 0 to 1 and back, each dot a little later than the one before.
  static double _bounce(double t, int index) {
    final phase = (t - index * 0.12) % 1.0;
    return math.sin(phase * math.pi).clamp(0.0, 1.0);
  }
}

class _RingPainter extends CustomPainter {
  const _RingPainter({required this.progress, required this.color});

  final double progress;
  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    final center = size.center(Offset.zero);
    final radius = size.width / 2;
    final track = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2
      ..color = color.withValues(alpha: 0.2);
    canvas.drawCircle(center, radius - 1, track);

    // The turning arc.
    final arc = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2
      ..strokeCap = StrokeCap.round
      ..color = color;
    canvas.drawArc(
      Rect.fromCircle(center: center, radius: radius - 9),
      progress * 2 * math.pi,
      math.pi * 0.9,
      false,
      arc,
    );

    // The soft pulse, then the mark.
    final pulse = 0.85 + 0.15 * math.sin(progress * 2 * math.pi);
    canvas.drawCircle(
      center,
      (radius - 20) * pulse,
      Paint()..color = color.withValues(alpha: 0.15),
    );
    canvas.drawCircle(center, 18, Paint()..color = color);
  }

  @override
  bool shouldRepaint(_RingPainter old) =>
      old.progress != progress || old.color != color;
}

/// [ProfileCheckView] over the whole screen, the page showing through blurred
/// (the web's login overlay).
class ProfileCheckOverlay extends StatelessWidget {
  const ProfileCheckOverlay({super.key});

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    return Positioned.fill(
      child: AbsorbPointer(
        child: ClipRect(
          child: BackdropFilter(
            filter: ImageFilter.blur(sigmaX: 8, sigmaY: 8),
            child: ColoredBox(
              color: colors.surface.withValues(alpha: 0.86),
              child: const Center(child: ProfileCheckView()),
            ),
          ),
        ),
      ),
    );
  }
}
