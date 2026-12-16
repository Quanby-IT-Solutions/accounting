import 'package:flutter/material.dart';
import 'package:mobile/core/theme/app_styles.dart';

/// RON-335: the web's saved workspace tour (`offline-tour.ts`), in the phone's
/// words. It ships with the app, so it opens with no connection.
const offlineTourSteps = <(String, String)>[
  (
    'Work from this phone’s saved workspace',
    'Saved records are copies for the signed-in company, user and branch on '
        'this phone. The saved time says when each was taken: a copy can be '
        'older than the server’s records.',
  ),
  (
    'Choose and search a saved view',
    'Choose a saved view, then use Search saved records to narrow the rows. '
        'Open a row to read its saved values. Only views saved while online '
        'appear. Download copy shares the chosen view as a file; it does not '
        'refresh or change any record.',
  ),
  (
    'Read the saved time before using figures',
    'The saved time belongs to the chosen view. Refresh saved copies needs a '
        'connection and current access to the company. Reconnect to check '
        'current balances and documents. A saved copy is not a posted book or '
        'a filed return.',
  ),
  (
    'Prepare local drafts',
    'With no connection, New invoice in Invoices saves a sales invoice draft '
        'on this phone with a provisional OFF- reference. It does not post a '
        'transaction or issue an official invoice. Saved customers are needed '
        'first.',
  ),
  (
    'Reconnect, sync and check the result',
    'When connected, drafts are sent and the server checks your sign-in, '
        'permissions and the draft again. The same reference stops a retry '
        'from making a duplicate. An accepted draft still needs the normal '
        'online review and posting.',
  ),
  (
    'Keep a copy of unsynced work',
    'Download unsynced drafts in Invoices shares a file of the work that is '
        ' still only on this phone; it does not submit it. Clear this device '
        'removes saved copies and, only if you confirm it, unsynced drafts.',
  ),
];

Future<void> showOfflineTour(BuildContext context) =>
    showDialog<void>(context: context, builder: (_) => const OfflineTour());

class OfflineTour extends StatefulWidget {
  const OfflineTour({super.key});

  @override
  State<OfflineTour> createState() => _OfflineTourState();
}

class _OfflineTourState extends State<OfflineTour> {
  int _index = 0;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final (title, text) = offlineTourSteps[_index];
    final last = _index == offlineTourSteps.length - 1;
    const tall = Size(48, 48);
    return AlertDialog(
      scrollable: true,
      title: Semantics(header: true, child: Text(title)),
      content: Semantics(
        liveRegion: true,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              'Saved workspace tour · Step ${_index + 1} of '
              '${offlineTourSteps.length}',
              style: AppTypography.helper(theme),
            ),
            const SizedBox(height: AppSpacing.s8),
            Text(text),
          ],
        ),
      ),
      actions: [
        TextButton(
          style: TextButton.styleFrom(minimumSize: tall),
          onPressed: () => Navigator.of(context).pop(),
          child: const Text('Close'),
        ),
        TextButton(
          style: TextButton.styleFrom(minimumSize: tall),
          onPressed: _index == 0 ? null : () => setState(() => _index--),
          child: const Text('Back'),
        ),
        TextButton(
          style: TextButton.styleFrom(minimumSize: tall),
          onPressed: _index == 0 ? null : () => setState(() => _index = 0),
          child: const Text('Restart'),
        ),
        FilledButton(
          style: FilledButton.styleFrom(minimumSize: tall),
          onPressed: last
              ? () => Navigator.of(context).pop()
              : () => setState(() => _index++),
          child: Text(last ? 'Finish tour' : 'Next'),
        ),
      ],
    );
  }
}
