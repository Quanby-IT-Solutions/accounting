/// Ask Assistant (PUB-2): the web's chat panel (`marketing-assistant.tsx`)
/// as a screen. Answers come from [answerQuestion] on the phone: nothing is
/// sent, stored or logged, and the conversation is gone when the screen
/// closes. "Talk to an agent" opens the live support form, as on the web.
library;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/navigation/legal_links.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/public_info/data/assistant.dart';
import 'package:mobile/features/public_info/data/public_info_content.dart';
import 'package:mobile/features/public_info/data/public_info_copy.dart';
import 'package:mobile/features/public_info/presentation/public_info_links.dart';
import 'package:mobile/features/public_info/presentation/public_info_widgets.dart';
import 'package:mobile/features/public_info/presentation/support_screens.dart';

class _Message {
  const _Message.visitor(this.text) : reply = null;
  const _Message.assistant(AssistantReply this.reply) : text = null;

  final String? text;
  final AssistantReply? reply;
}

class AssistantScreen extends ConsumerStatefulWidget {
  const AssistantScreen({super.key});

  @override
  ConsumerState<AssistantScreen> createState() => _AssistantScreenState();
}

class _AssistantScreenState extends ConsumerState<AssistantScreen> {
  final _draft = TextEditingController();
  final _input = FocusNode();
  final _messages = <_Message>[];
  var _language = AssistantLanguage.auto;
  var _handoff = false;
  var _showConversation = false;

  @override
  void initState() {
    super.initState();
    _draft.addListener(() => setState(() {}));
  }

  @override
  void dispose() {
    _draft.dispose();
    _input.dispose();
    super.dispose();
  }

  void _send() {
    final question = _draft.text.trim();
    if (question.isEmpty) return;
    setState(() {
      _messages
        ..add(_Message.visitor(question))
        ..add(_Message.assistant(answerQuestion(question, _language)));
      _draft.clear();
    });
    _input.requestFocus();
  }

  void _newChat() {
    setState(() {
      _messages.clear();
      _draft.clear();
      _handoff = false;
      _showConversation = false;
    });
    _input.requestFocus();
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final showLog = !_handoff || _showConversation;
    return PublicInfoScaffold(
      title: AssistantCopy.title,
      showAssistant: false,
      showCallout: false,
      children: [
        Text(AssistantCopy.subtitle, style: AppTypography.helper(theme)),
        const SizedBox(height: AppSpacing.s12),
        DropdownButtonFormField<AssistantLanguage>(
          initialValue: _language,
          isExpanded: true,
          decoration: const InputDecoration(labelText: AssistantCopy.language),
          items: [
            for (final language in AssistantLanguage.values)
              DropdownMenuItem(value: language, child: Text(language.label)),
          ],
          onChanged: (value) =>
              setState(() => _language = value ?? AssistantLanguage.auto),
        ),
        Align(
          alignment: AlignmentDirectional.centerStart,
          child: Semantics(
            label: AssistantCopy.newChatLabel,
            excludeSemantics: true,
            button: true,
            child: TextButton.icon(
              style: TextButton.styleFrom(
                minimumSize: const Size(48, AppSpacing.s48),
              ),
              onPressed: _newChat,
              icon: const Icon(Icons.add),
              label: const Text(AssistantCopy.newChat),
            ),
          ),
        ),
        if (showLog)
          Semantics(
            label: AssistantCopy.conversation,
            container: true,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                const _Bubble(child: Text(AssistantCopy.introduction)),
                for (final message in _messages)
                  if (message.reply case final reply?)
                    _Bubble(
                      live: true,
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(reply.text),
                          PublicLinkButton(
                            label: reply.label,
                            href: reply.route,
                          ),
                        ],
                      ),
                    )
                  else
                    _Bubble(visitor: true, child: Text(message.text!)),
              ],
            ),
          ),
        const SizedBox(height: AppSpacing.s8),
        Text(AssistantCopy.notAdvice, style: AppTypography.helper(theme)),
        const SizedBox(height: AppSpacing.s4),
        LinkedText(const [
          InlinePart('${AssistantCopy.agreePrefix} '),
          InlinePart(AssistantCopy.privacyNotice, href: privacyPolicyPath),
        ], style: AppTypography.helper(theme)),
        const SizedBox(height: AppSpacing.s8),
        if (_handoff) ...[
          Align(
            alignment: AlignmentDirectional.centerStart,
            child: TextButton(
              style: TextButton.styleFrom(
                minimumSize: const Size(48, AppSpacing.s48),
              ),
              onPressed: () =>
                  setState(() => _showConversation = !_showConversation),
              child: Text(
                _showConversation
                    ? AssistantCopy.hideConversation
                    : AssistantCopy.showConversation,
              ),
            ),
          ),
          Text(
            '${SupportCopy.openContactForm} ${AssistantCopy.handoffTail}',
            style: theme.textTheme.bodyMedium,
          ),
          const SizedBox(height: AppSpacing.s4),
          Text(AssistantCopy.handoffEmail, style: AppTypography.helper(theme)),
          PublicPageAction(
            label: AssistantCopy.connect,
            primary: true,
            external: true,
            onPressed: () => openOutside(context, ref, contactFormUrl),
          ),
          PublicPageAction(
            label: AssistantCopy.cancel,
            onPressed: () => setState(() => _handoff = false),
          ),
        ] else ...[
          TextField(
            controller: _draft,
            focusNode: _input,
            minLines: 2,
            maxLines: 4,
            textInputAction: TextInputAction.newline,
            inputFormatters: [
              LengthLimitingTextInputFormatter(AssistantCopy.maxLength),
            ],
            decoration: const InputDecoration(
              labelText: AssistantCopy.ask,
              hintText: AssistantCopy.ask,
            ),
          ),
          PublicPageAction(
            label: AssistantCopy.send,
            primary: true,
            onPressed: _draft.text.trim().isEmpty ? null : _send,
          ),
          PublicPageAction(
            label: AssistantCopy.talkToAgent,
            onPressed: () => setState(() => _handoff = true),
          ),
        ],
      ],
    );
  }
}

/// One message: the assistant's on the card colour, the visitor's on the
/// primary container, at the end.
class _Bubble extends StatelessWidget {
  const _Bubble({required this.child, this.visitor = false, this.live = false});

  final Widget child;
  final bool visitor;

  /// A new answer is read out when it appears.
  final bool live;

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    final bubble = Container(
      margin: EdgeInsetsDirectional.only(
        top: AppSpacing.s8,
        start: visitor ? AppSpacing.s32 : 0,
        end: visitor ? 0 : AppSpacing.s32,
      ),
      padding: const EdgeInsets.all(AppSpacing.s12),
      decoration: visitor
          ? BoxDecoration(
              color: colors.primaryContainer,
              borderRadius: AppRadii.cardRadius,
            )
          : AppSurfaces.card(colors),
      child: DefaultTextStyle.merge(
        style: TextStyle(
          color: visitor ? colors.onPrimaryContainer : colors.onSurface,
        ),
        child: child,
      ),
    );
    return Semantics(liveRegion: live, container: true, child: bubble);
  }
}
