import 'package:flutter/material.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/core/format/money.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/core/theme/brand_colors.dart';
import 'package:mobile/features/dashboard/data/dashboard_report.dart';
import 'package:mobile/features/dashboard/data/sales_movement.dart';
import 'package:mobile/features/dashboard/presentation/widgets/sales_bar_plot.dart';
import 'package:mobile/features/invoices/data/invoice_editor.dart';
import 'package:mobile/shared/widgets/amount_text.dart';
import 'package:mobile/shared/widgets/cards/unified_kpi_card.dart';
import 'package:mobile/shared/widgets/display/app_avatar.dart';

String _posted(int count) =>
    '${formatCount(count)} posted ${count == 1 ? 'invoice' : 'invoices'}';

/// "Sales movement" (RON-423), the web's section under the dashboard's main
/// cards: four figures, net sales by day, week or month, and the customers
/// who bought the most. Everything comes from the answer the cards use.
///
/// Without a [report] (loading or failed) only the heading and the search
/// show, so the search can still be changed.
class SalesMovementSection extends StatelessWidget {
  const SalesMovementSection({
    super.key,
    required this.from,
    required this.to,
    required this.scope,
    required this.search,
    this.report,
    this.onClearFilters,
  });

  final BusinessDate from;
  final BusinessDate to;

  /// The branch the figures cover.
  final String scope;
  final Widget search;
  final DashboardReport? report;

  /// Clears the filters, offered when nothing matches them.
  final VoidCallback? onClearFilters;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final data = report;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        const AppGroupLabel('Sales movement'),
        Padding(
          padding: const EdgeInsets.fromLTRB(
            AppSpacing.s4,
            0,
            AppSpacing.s4,
            AppSpacing.s12,
          ),
          child: Text(
            'Posted invoices, after credits · ${from.rangeLabelTo(to)} · '
            '$scope',
            style: AppTypography.helper(theme),
          ),
        ),
        search,
        if (data != null) ...[
          const SizedBox(height: AppSpacing.s12),
          ..._figures(theme, data),
        ],
      ],
    );
  }

  List<Widget> _figures(ThemeData theme, DashboardReport data) {
    final analytics = data.analytics;
    final customers = analytics?.topCustomers;
    return [
      _PostedInvoiceFigures(report: data, from: from, to: to),
      const SizedBox(height: AppSpacing.s12),
      if (analytics != null) ...[
        _SalesChart(
          from: from,
          to: to,
          daily: analytics.daily,
          onClearFilters: onClearFilters,
        ),
        const SizedBox(height: AppSpacing.s12),
      ] else if (data.totals.issuedCount == 0) ...[
        _Card(child: _NoSales(onClearFilters: onClearFilters)),
        const SizedBox(height: AppSpacing.s12),
      ],
      if (analytics?.salesChannels case final channels?) ...[
        _StoreChannels(channels: channels),
        const SizedBox(height: AppSpacing.s12),
      ],
      if (analytics?.delivery case final delivery?) ...[
        _InvoiceDelivery(delivery: delivery),
        const SizedBox(height: AppSpacing.s12),
      ],
      if (customers != null) ...[
        _TopCustomers(
          customers: customers,
          net: moneyCents(data.totals.netInvoiced),
        ),
        const SizedBox(height: AppSpacing.s12),
      ],
      Padding(
        padding: const EdgeInsets.symmetric(horizontal: AppSpacing.s4),
        child: Text(
          'Sales use posted electronic invoices and posted credits. '
          'Historical records and manual paper invoices are not included. '
          'The CSV lists every matching invoice, with its credits, balance '
          'and refunds.',
          style: AppTypography.helper(theme),
        ),
      ),
    ];
  }
}

/// What the cards above don't say: direction, size and corrections.
class _PostedInvoiceFigures extends StatelessWidget {
  const _PostedInvoiceFigures({
    required this.report,
    required this.from,
    required this.to,
  });

  final DashboardReport report;
  final BusinessDate from;
  final BusinessDate to;

  @override
  Widget build(BuildContext context) {
    final style = AppTypography.helper(Theme.of(context));
    final totals = report.totals;
    final daily = report.analytics?.daily;
    final month = daily == null ? null : monthToDateSales(from, to, daily);
    final before = month?.before;
    final best = daily == null ? null : bestDay(daily);
    KpiItem item(String label, BigInt? cents, Widget detail) => KpiItem(
      label: label,
      value: cents == null ? '—' : centsText(cents),
      semanticsLabel: '$label, ${cents == null ? 'none' : centsMoney(cents)}',
      detail: detail,
    );
    return UnifiedKpiCard(
      items: [
        if (month != null)
          item(
            month.from.rangeLabelTo(to),
            month.net,
            before == null
                ? Text('Sales in the latest month shown', style: style)
                : _SalesChange(
                    now: month.net,
                    before: before.net,
                    against: before.from.rangeLabelTo(before.to),
                  ),
          ),
        item(
          'Average posted invoice',
          averageInvoice(totals),
          Text('From ${_posted(totals.issuedCount)}', style: style),
        ),
        if (daily != null)
          item(
            'Best day',
            best?.net,
            Text(best?.date.label ?? 'No sales yet', style: style),
          ),
        item(
          'Posted credits',
          moneyCents(totals.credits),
          Text(
            'Taken off ${formatMoney(totals.originalInvoiced)} originally '
            'invoiced',
            style: style,
          ),
        ),
      ],
    );
  }
}

/// `▲ Up 12.5% vs Nov 1 – 10, 2026`. The word says the direction; the arrow
/// and the colour only help the eye.
class _SalesChange extends StatelessWidget {
  const _SalesChange({
    required this.now,
    required this.before,
    required this.against,
  });

  final BigInt now;
  final BigInt before;
  final String against;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final style = AppTypography.helper(theme);
    final change = salesChange(now, before);
    if (change == null) return Text('No sales in $against', style: style);
    if (change == 0) return Text('No change from $against', style: style);
    final up = change > 0;
    final words = '${up ? 'Up' : 'Down'} ${tenthsLabel(change)}%';
    return Text.rich(
      TextSpan(
        children: [
          TextSpan(
            text: '${up ? '▲' : '▼'} $words',
            style: TextStyle(
              fontWeight: FontWeight.w600,
              color: BrandColors.status(
                theme.colorScheme,
                up ? StatusHue.positive : StatusHue.danger,
              ).$2,
            ),
          ),
          TextSpan(text: ' vs $against'),
        ],
      ),
      style: style,
      semanticsLabel: '$words vs $against',
    );
  }
}

class _Card extends StatelessWidget {
  const _Card({required this.child, this.title});

  final String? title;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final heading = title;
    return Material(
      color: AppSurfaces.cardFill(theme.colorScheme),
      shape: AppSurfaces.cardShape(theme.colorScheme),
      child: Padding(
        padding: const EdgeInsets.all(AppSpacing.s16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          mainAxisSize: MainAxisSize.min,
          children: [
            if (heading != null) ...[
              Semantics(
                header: true,
                child: Text(heading, style: AppTypography.rowTitle(theme)),
              ),
              const SizedBox(height: AppSpacing.s12),
            ],
            child,
          ],
        ),
      ),
    );
  }
}

class _NoSales extends StatelessWidget {
  const _NoSales({this.onClearFilters});

  final VoidCallback? onClearFilters;

  @override
  Widget build(BuildContext context) => Column(
    mainAxisSize: MainAxisSize.min,
    children: [
      Padding(
        padding: const EdgeInsets.symmetric(vertical: AppSpacing.s16),
        child: Text(
          'No posted sales match the selected period and filters.',
          textAlign: TextAlign.center,
          style: AppTypography.helper(Theme.of(context)),
        ),
      ),
      if (onClearFilters != null)
        OutlinedButton(
          style: OutlinedButton.styleFrom(
            minimumSize: const Size(48, AppSizes.controlSmall),
          ),
          onPressed: onClearFilters,
          child: const Text('Clear filters'),
        ),
    ],
  );
}

/// Net sales by day, week or month. One bar is always read out above the
/// bars: the latest with sales, until another is picked.
class _SalesChart extends StatefulWidget {
  const _SalesChart({
    required this.from,
    required this.to,
    required this.daily,
    this.onClearFilters,
  });

  final BusinessDate from;
  final BusinessDate to;
  final List<ReportDay> daily;
  final VoidCallback? onClearFilters;

  @override
  State<_SalesChart> createState() => _SalesChartState();
}

class _SalesChartState extends State<_SalesChart> {
  late SalesMovement _sales = _read();

  /// The first day of the picked bar; kept over a refresh of the same
  /// period.
  BusinessDate? _picked;
  bool _table = false;

  SalesMovement _read() => SalesMovement(widget.from, widget.to, widget.daily);

  @override
  void didUpdateWidget(_SalesChart old) {
    super.didUpdateWidget(old);
    final moved = old.from != widget.from || old.to != widget.to;
    if (moved) _picked = null;
    if (moved || !identical(old.daily, widget.daily)) _sales = _read();
  }

  void _pick(int index) {
    final bucket = _sales.buckets[index];
    if (_picked != bucket.from) setState(() => _picked = bucket.from);
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final unit = _sales.unit.name;
    final buckets = _sales.buckets;
    final picked = buckets.indexWhere((b) => b.from == _picked);
    final active = picked < 0 ? _sales.latest : picked;
    if (active < 0) {
      return _Card(
        title: 'Net sales by $unit',
        child: _NoSales(onClearFilters: widget.onClearFilters),
      );
    }
    final bucket = buckets[active];
    final before = _sales.previous(active);
    final helper = AppTypography.helper(theme);
    return _Card(
      title: 'Net sales by $unit',
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          Semantics(
            key: const ValueKey('sales-reading'),
            container: true,
            liveRegion: true,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: [
                Text(_sales.label(bucket), style: helper),
                AmountText(
                  centsText(bucket.net),
                  style: AppTypography.moneyKpi(theme),
                ),
                Text(_posted(bucket.issued), style: helper),
                if (before != null)
                  _SalesChange(
                    now: bucket.net,
                    before: before.net,
                    against: _sales.unit == SalesUnit.month
                        ? _sales.label(before)
                        : 'the $unit before',
                  ),
              ],
            ),
          ),
          const SizedBox(height: AppSpacing.s16),
          SalesBarPlot(sales: _sales, active: active, onPick: _pick),
          const SizedBox(height: AppSpacing.s4),
          Align(
            alignment: AlignmentDirectional.centerStart,
            child: MergeSemantics(
              child: Semantics(
                expanded: _table,
                child: TextButton.icon(
                  style: TextButton.styleFrom(
                    minimumSize: const Size(48, AppSizes.controlSmall),
                    padding: const EdgeInsets.symmetric(
                      horizontal: AppSpacing.s4,
                    ),
                    foregroundColor: theme.colorScheme.onSurface,
                  ),
                  onPressed: () => setState(() => _table = !_table),
                  icon: Icon(_table ? Icons.expand_less : Icons.expand_more),
                  label: const Text('View as a table'),
                ),
              ),
            ),
          ),
          if (_table) _Table(sales: _sales),
        ],
      ),
    );
  }
}

/// The bars as rows, newest first. Two lines a row, so the figures fit a
/// phone at large text.
class _Table extends StatelessWidget {
  const _Table({required this.sales});

  final SalesMovement sales;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Column(
      key: const ValueKey('sales-table'),
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        for (var i = sales.buckets.length - 1; i >= 0; i--) ...[
          Divider(height: 1, color: theme.colorScheme.outlineVariant),
          _row(theme, sales.buckets[i], sales.change(i)),
        ],
      ],
    );
  }

  Widget _row(ThemeData theme, SalesBucket bucket, int? change) {
    final helper = AppTypography.helper(theme);
    final label = sales.label(bucket);
    final net = centsMoney(bucket.net);
    final sign = switch (change) {
      null || 0 => '',
      > 0 => '+',
      _ => '-',
    };
    final changed = change == null ? '—' : '$sign${tenthsLabel(change)}%';
    return Semantics(
      container: true,
      excludeSemantics: true,
      label:
          '$label, ${_posted(bucket.issued)}, net sales $net, '
          '${change == null ? 'no change shown' : 'change $changed'}',
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: AppSpacing.s8),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          mainAxisSize: MainAxisSize.min,
          children: [
            _Pair(
              Text(label, style: theme.textTheme.bodyMedium),
              Text(
                net,
                textAlign: TextAlign.end,
                style: AppTypography.moneyRow(theme).copyWith(fontSize: 14),
              ),
            ),
            _Pair(
              Text(_posted(bucket.issued), style: helper),
              Text('Change $changed', textAlign: TextAlign.end, style: helper),
            ),
          ],
        ),
      ),
    );
  }
}

/// Two texts on a line, the second at the right edge; each wraps in its half.
class _Pair extends StatelessWidget {
  const _Pair(this.start, this.end);

  final Widget start;
  final Widget end;

  @override
  Widget build(BuildContext context) => Row(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      Expanded(child: start),
      const SizedBox(width: AppSpacing.s12),
      Expanded(child: end),
    ],
  );
}

class _StoreChannels extends StatelessWidget {
  const _StoreChannels({required this.channels});

  final Map<InvoiceSalesChannel, ReportChannelTotals> channels;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return _Card(
      title: 'Sales channels',
      child: Column(
        spacing: AppSpacing.s12,
        children: [
          for (final channel in const [
            InvoiceSalesChannel.online,
            InvoiceSalesChannel.physical,
            InvoiceSalesChannel.unclassified,
          ])
            _Pair(
              Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(channel.label),
                  Text(
                    _posted(channels[channel]?.issuedCount ?? 0),
                    style: AppTypography.helper(theme),
                  ),
                ],
              ),
              AmountText(
                channels[channel]?.netInvoiced ?? '0.00',
                style: AppTypography.moneyRow(theme),
                alignment: AlignmentDirectional.centerEnd,
              ),
            ),
        ],
      ),
    );
  }
}

class _InvoiceDelivery extends StatelessWidget {
  const _InvoiceDelivery({required this.delivery});

  final ReportDeliveryCounts delivery;

  @override
  Widget build(BuildContext context) => _Card(
    title: 'Invoice delivery',
    child: Column(
      spacing: AppSpacing.s12,
      children: [
        for (final (label, count) in [
          ('Email sent', delivery.emailSent),
          ('Latest send pending', delivery.emailPending),
          ('Email failed', delivery.emailFailed),
          ('Email received', delivery.received),
          if (delivery.invoiceViewed case final viewed?)
            ('Invoice viewed', viewed)
          else
            ('Invoice viewed (QR)', delivery.qrViewed),
        ])
          _Pair(
            Text(label),
            Text(formatCount(count), textAlign: TextAlign.end),
          ),
      ],
    ),
  );
}

class _TopCustomers extends StatelessWidget {
  const _TopCustomers({required this.customers, required this.net});

  final List<ReportCustomer> customers;

  /// The period's net sales in cents: what each share is of.
  final BigInt net;

  @override
  Widget build(BuildContext context) => _Card(
    title: 'Top customers',
    child: customers.isEmpty
        ? const _NoSales()
        : Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            mainAxisSize: MainAxisSize.min,
            spacing: AppSpacing.s16,
            children: [
              for (final customer in customers)
                _row(Theme.of(context), customer),
            ],
          ),
  );

  Widget _row(ThemeData theme, ReportCustomer customer) {
    final colors = theme.colorScheme;
    final name = customer.name?.trim().isNotEmpty == true
        ? customer.name!
        : 'Customer not recorded';
    final cents = moneyCents(customer.netInvoiced);
    final posted = '${formatCount(customer.issuedCount)} posted';
    final share = '${shareLabel(cents, net)}% of sales';
    return Semantics(
      container: true,
      excludeSemantics: true,
      label: '$name, ${centsMoney(cents)}, $posted, $share',
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          _Pair(
            Text(
              name,
              style: theme.textTheme.bodyMedium,
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
            ),
            AmountText(
              customer.netInvoiced,
              style: AppTypography.moneyRow(theme),
              alignment: AlignmentDirectional.centerEnd,
            ),
          ),
          const SizedBox(height: AppSpacing.s4),
          ClipRRect(
            borderRadius: BorderRadius.circular(AppRadii.circle),
            child: Container(
              height: 6,
              color: colors.primary.withValues(alpha: 0.14),
              alignment: AlignmentDirectional.centerStart,
              child: FractionallySizedBox(
                widthFactor: (portion(cents, net) / 10000).clamp(0.0, 1.0),
                heightFactor: 1,
                child: ColoredBox(color: colors.primary),
              ),
            ),
          ),
          const SizedBox(height: AppSpacing.s4),
          Text('$posted · $share', style: AppTypography.helper(theme)),
        ],
      ),
    );
  }
}
