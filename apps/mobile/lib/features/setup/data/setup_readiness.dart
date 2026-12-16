import 'package:dio/dio.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'setup_readiness.g.dart';

/// The server answered something that is not setup state. Shown as failed.
class MalformedSetupState implements Exception {
  const MalformedSetupState();
}

/// The onboarding steps (F2, the web's SETUP_FLOW_STEPS): Company → Tax →
/// Invoice Template, each with its setup screen (SET-1, SET-4, SET-3).
enum OnboardingStep {
  company('company', 'Company Profile', '/more/company-profile'),
  tax('tax', 'Tax Settings', '/more/tax-settings'),
  template('template', 'Invoice Template', '/more/invoice-setup');

  const OnboardingStep(this.key, this.label, this.route);

  /// The server's key (`setupSteps`, `skippedSteps`, `skip-step`).
  final String key;
  final String label;
  final String route;
}

/// A step's status, as the web words it.
enum StepStatus {
  saved('Saved'),
  skipped('Skipped'),
  needed('Needs setup');

  const StepStatus(this.label);
  final String label;
}

/// `GET /setup/state`. Only onboarding (the three steps) is a gate, as on the
/// web: once it is finished, what else the server lists in `requirements`
/// never blocks an invoice (RON-414).
class SetupReadiness {
  const SetupReadiness({
    required this.ready,
    required this.onboardingFinished,
    required this.steps,
    this.companyId,
  });

  /// The company the server answered for (RON-369).
  final String? companyId;

  /// The server's `isComplete`. It gates nothing.
  final bool ready;

  /// Onboarding was finished (or the seller is already complete).
  final bool onboardingFinished;
  final Map<OnboardingStep, StepStatus> steps;

  /// Every step is saved or skipped, and onboarding is not yet finished.
  bool get canFinishOnboarding =>
      !onboardingFinished &&
      steps.values.every((status) => status != StepStatus.needed);
}

SetupReadiness parseSetupReadiness(Object? json) {
  if (json is! Map) throw const MalformedSetupState();
  final steps = json['setupSteps'];
  final skipped = json['skippedSteps'];
  final requirements = json['requirements'];
  final complete = json['isComplete'];
  if (steps is! Map ||
      skipped is! List ||
      requirements is! Map ||
      complete is! bool) {
    throw const MalformedSetupState();
  }
  final company = json['companyId'];
  return SetupReadiness(
    companyId: company is String ? company : null,
    ready: complete,
    onboardingFinished: json['onboardingFinished'] == true || complete,
    steps: {
      for (final step in OnboardingStep.values)
        step: steps[step.key] == true
            ? StepStatus.saved
            : skipped.contains(step.key)
            ? StepStatus.skipped
            : StepStatus.needed,
    },
  );
}

/// The setup endpoints the readiness view uses. It never calls
/// `initialize-records`: reading readiness seeds nothing.
class SetupRepository {
  SetupRepository(this._dio);

  final Dio _dio;

  Future<SetupReadiness> state() async {
    final response = await _dio.get<Object?>(
      '${ApiConstants.versionedUrl}/setup/state',
      options: Options(headers: {'Cache-Control': 'no-store'}),
    );
    return parseSetupReadiness(response.data);
  }

  /// `POST /setup/skip-step`, a registered replay-safe write.
  Future<SetupReadiness> skipStep(OnboardingStep step, {String? key}) =>
      sendWrite(WriteOperation.setupSkipStep, (options) async {
        final response = await _dio.post<Object?>(
          '${ApiConstants.versionedUrl}/setup/skip-step',
          data: {'step': step.key},
          options: options,
        );
        return parseSetupReadiness(response.data);
      }, key: key);

  /// `POST /setup/finish-onboarding`, a registered replay-safe write.
  Future<SetupReadiness> finishOnboarding({String? key}) =>
      sendWrite(WriteOperation.setupFinishOnboarding, (options) async {
        final response = await _dio.post<Object?>(
          '${ApiConstants.versionedUrl}/setup/finish-onboarding',
          data: const <String, Object?>{},
          options: options,
        );
        return parseSetupReadiness(response.data);
      }, key: key);
}

@riverpod
SetupRepository setupRepository(Ref ref) =>
    SetupRepository(ref.watch(dioProvider));
