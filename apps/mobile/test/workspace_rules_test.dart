import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/data/workspace_rules.dart';

Map<String, dynamic> company(
  String id, {
  bool isHome = false,
  bool isArchived = false,
  bool canEnter = true,
}) => {
  'id': id,
  'name': 'Company $id',
  'tradeName': null,
  'isHome': isHome,
  'isArchived': isArchived,
  'canEnter': canEnter,
};

ClientWorkspaceDirectory directory({
  String mode = 'firm_admin',
  bool visible = true,
  bool firmEnabled = true,
  bool canSelectClients = true,
  List<Map<String, dynamic>>? workspaces,
}) {
  final list =
      workspaces ?? [company('firm', isHome: true), company('a'), company('b')];
  return ClientWorkspaceDirectory.fromJson({
    'canSelectClients': canSelectClients,
    'homeCompanyId': 'firm',
    'activeCompanyId': null,
    'selectorPolicy': {
      'visible': visible,
      'mode': mode,
      'activeClientCount': list.where((w) => w['isHome'] != true).length,
    },
    'firm': {'id': 'firm', 'name': 'Firm', 'enabled': firmEnabled},
    'workspaces': list,
  });
}

Map<String, dynamic> branch(int id, {bool head = false}) => {
  'id': id,
  'name': 'Branch $id',
  'code': id.toString().padLeft(5, '0'),
  'isHeadOffice': head,
};

BranchWorkspaceDirectory branches({
  bool isAdmin = true,
  int? assigned,
  List<Map<String, dynamic>>? list,
}) => BranchWorkspaceDirectory.fromJson({
  'companyId': 'c1',
  'isAdmin': isAdmin,
  'assignedBranchId': assigned,
  'branches': list ?? [branch(1, head: true), branch(2)],
});

void main() {
  group('company choice', () {
    test('a firm administrator picks home or an enterable client', () {
      expect(selectableCompanies(directory()).map((c) => c.id), [
        'firm',
        'a',
        'b',
      ]);
    });

    test('archived, closed and duplicate clients are not offered', () {
      final offered = selectableCompanies(
        directory(
          workspaces: [
            company('firm', isHome: true),
            company('a'),
            company('a'),
            company('old', isArchived: true),
            company('shut', canEnter: false),
          ],
        ),
      );
      expect(offered.map((c) => c.id), ['firm', 'a']);
    });

    test('staff and unverified firms get no company switch', () {
      expect(selectableCompanies(directory(mode: 'hidden')), isEmpty);
      expect(selectableCompanies(directory(visible: false)), isEmpty);
      expect(selectableCompanies(directory(firmEnabled: false)), isEmpty);
      expect(selectableCompanies(directory(canSelectClients: false)), isEmpty);
    });

    test('an accountant needs at least two clients', () {
      final one = directory(
        mode: 'accountant',
        workspaces: [company('firm', isHome: true), company('a')],
      );
      expect(selectableCompanies(one), isEmpty);
      expect(
        selectableCompanies(directory(mode: 'accountant')).map((c) => c.id),
        ['a', 'b'],
      );
    });

    test('a malformed selector policy hides the selector', () {
      final parsed = ClientWorkspaceDirectory.fromJson({
        'homeCompanyId': 'firm',
        'activeCompanyId': null,
        'canSelectClients': true,
        'selectorPolicy': {'visible': true, 'mode': 'everyone'},
        'firm': {'id': 'firm', 'enabled': true},
        'workspaces': [company('firm', isHome: true), company('a')],
      });
      expect(selectableCompanies(parsed), isEmpty);
    });
  });

  group('branch choice (P04)', () {
    test('staff get their assigned branch and nothing else', () {
      expect(
        automaticBranch(
          branches(isAdmin: false, assigned: 2, list: [branch(2)]),
        ),
        2,
      );
    });

    test('staff whose assigned branch is not listed have no workspace', () {
      expect(
        () => automaticBranch(
          branches(isAdmin: false, assigned: 9, list: [branch(2)]),
        ),
        throwsA(isA<WorkspaceUnavailable>()),
      );
      expect(
        () => automaticBranch(branches(isAdmin: false, list: [])),
        throwsA(isA<WorkspaceUnavailable>()),
      );
    });

    test('an administrator with one branch opens it', () {
      expect(automaticBranch(branches(list: [branch(5)])), 5);
    });

    test('an administrator with several branches confirms one', () {
      expect(automaticBranch(branches()), isNull);
    });

    test('the default is the sole branch or the single head office', () {
      expect(defaultAdminBranch(branches().branches), 1);
      expect(defaultAdminBranch([BranchWorkspace.fromJson(branch(7))]), 7);
    });

    test('no unambiguous default never falls back to All branches', () {
      expect(
        defaultAdminBranch(branches(list: [branch(1), branch(2)]).branches),
        isNull,
      );
      expect(
        defaultAdminBranch(
          branches(
            list: [branch(1, head: true), branch(2, head: true)],
          ).branches,
        ),
        isNull,
      );
    });
  });

  group('parsing', () {
    test('a branch list with a bad ID is unverified', () {
      expect(
        () => branches(list: [branch(0)]),
        throwsA(isA<WorkspaceUnverified>()),
      );
      expect(
        () => BranchWorkspaceDirectory.fromJson({'companyId': 'c1'}),
        throwsA(isA<WorkspaceUnverified>()),
      );
      expect(
        () => ClientWorkspaceDirectory.fromJson('nope'),
        throwsA(isA<WorkspaceUnverified>()),
      );
    });

    test('All branches sends `all` and cannot issue', () {
      const all = Workspace(
        userId: 'u',
        companyId: 'c',
        companyName: 'C',
        branchId: null,
        branchName: 'All branches',
        canSwitchCompany: false,
        canSwitchBranch: true,
      );
      expect(all.branchHeader, 'all');
      expect(all.canIssue, isFalse);
    });
  });

  group('workspace rejection', () {
    test('the guard and branch-scope messages are rejections', () {
      for (final message in [
        'Workspace changed. Reload before continuing.',
        'This workspace is no longer available. Choose an authorized workspace.',
        'Select a valid branch workspace and reload before continuing.',
        'The selected branch workspace is unavailable.',
        'This account is limited to its assigned branch.',
        'The selected branch is not active in this company workspace.',
      ]) {
        expect(
          isWorkspaceRejection(403, {'message': message}),
          isTrue,
          reason: message,
        );
      }
    });

    test('other 403s and other statuses keep the workspace', () {
      expect(
        isWorkspaceRejection(403, {
          'message': 'Select an issuing branch before creating an invoice.',
        }),
        isFalse,
      );
      expect(
        isWorkspaceRejection(403, {'message': 'Page access is required'}),
        isFalse,
      );
      expect(
        isWorkspaceRejection(409, {
          'message': 'Workspace changed. Reload before continuing.',
        }),
        isFalse,
      );
      expect(isWorkspaceRejection(403, 'Workspace changed'), isFalse);
    });
  });
}
