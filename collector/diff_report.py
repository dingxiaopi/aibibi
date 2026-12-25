"""Compare a new price snapshot with the previous one and list what needs a human look.

Only the two snapshots are read: nothing is fetched, estimated or rewritten, and
every listed price keeps its original observation time. Price moves are measured
on the local App Store list price, so exchange rates cannot cause one; a rate that
jumps is listed on its own, because it would shift every converted price and rank.

    python3 -m collector.diff_report previous.json current.json --output-dir out/
"""
import argparse
import json
from pathlib import Path
import sys

DEFAULT_THRESHOLD = 0.2
# A currency rarely moves this much against the dollar between two collections; a bad rate easily does.
FX_THRESHOLD = 0.1
# Sections that make a run "anomalous": a reviewer should look before it is published.
ANOMALIES = ('plans_removed', 'disappeared', 'new_missing', 'new_failures', 'price_moves', 'currency_changes', 'rate_moves')
SECTION_TITLES = {
    'plans_added': '新登记的套餐',
    'plans_removed': '取消登记的套餐',
    'new_items': '新出现的未登记内购项目（可能是新套餐）',
    'appeared': '新取得价格的套餐 / 地区',
    'disappeared': '消失的套餐价格',
    'new_missing': '新增缺价或待核对',
    'new_failures': '新增采集失败的地区',
    'recovered': '恢复采集的地区',
    'price_moves': '涨跌超过阈值的价格',
    'currency_changes': '标价币种变化',
    'rate_moves': '汇率变动超过 10%（会影响全部折算价和排名，请先核对）',
}
STATUS_NAMES = {'missing': '页面没有这个套餐', 'review': '多个价格待核对', 'unavailable': 'App Store 不再上架',
                'absent': '快照里没有这条记录'}


def is_store(row):
    return row.get('channel', 'ios') == 'ios'


def priced(row):
    return bool(row) and row.get('status') == 'ok' and isinstance(row.get('price'), (int, float)) \
        and not isinstance(row.get('price'), bool)


def index(snapshot):
    prices = {(r['app'], r['plan'], r['region']): r for r in snapshot.get('prices', []) if is_store(r)}
    failures = {(f['app'], f['region']): f for f in snapshot.get('failures', []) if is_store(f)}
    unavailable = {(u['app'], u['region']) for u in snapshot.get('unavailable', []) if is_store(u)}
    plans = {(p['app'], p['id']): p for p in snapshot.get('plans', [])}
    return prices, failures, unavailable, plans


def names(current, previous):
    """Display names from the new snapshot, falling back to the old one for retired entries."""
    apps, plans, regions = {}, {}, {}
    for snapshot in (previous, current):
        apps.update({a['id']: a.get('name', a['id']) for a in snapshot.get('apps', [])})
        plans.update({(p['app'], p['id']): p.get('label', p['id']) for p in snapshot.get('plans', [])})
        regions.update({r['code']: r.get('name', r['code']) for r in snapshot.get('regions', [])})
    return apps, plans, regions


def diff(previous, current, threshold=DEFAULT_THRESHOLD):
    """Differences between two snapshots, grouped into the sections in SECTION_TITLES."""
    if not 0 < threshold < 10:
        raise ValueError('Change threshold must be a fraction such as 0.2')
    report = {'previous_collected_at': (previous or {}).get('collected_at'),
              'collected_at': current.get('collected_at'), 'threshold': threshold,
              'baseline': not (previous or {}).get('prices')}
    sections = {key: [] for key in SECTION_TITLES}
    report['sections'] = sections
    if report['baseline']:
        # Nothing to compare with: the first snapshot is the baseline, not a list of anomalies.
        report.update(anomalies=0, anomalous=False, counts={k: 0 for k in SECTION_TITLES})
        return report
    old_prices, old_failures, old_unavailable, old_plans = index(previous)
    new_prices, new_failures, new_unavailable, new_plans = index(current)
    app_names, plan_names, region_names = names(current, previous)

    def plan_ref(app, plan):
        return {'app': app, 'app_name': app_names.get(app, app), 'plan': plan,
                'plan_name': plan_names.get((app, plan), plan)}

    def place(app, plan, region):
        return {**plan_ref(app, plan), 'region': region, 'region_name': region_names.get(region, region)}

    for key in sorted(new_plans.keys() - old_plans.keys()):
        sections['plans_added'].append(plan_ref(*key))
    for key in sorted(old_plans.keys() - new_plans.keys()):
        sections['plans_removed'].append(plan_ref(*key))
    for app, items in sorted(current.get('unmatched', {}).items()):
        known = previous.get('unmatched', {}).get(app, {})
        for name, regions in sorted(items.items()):
            if name not in known:
                sections['new_items'].append({'app': app, 'app_name': app_names.get(app, app),
                                              'name': name, 'regions': sorted(regions)})

    for key in sorted(old_prices.keys() | new_prices.keys()):
        app, plan, region = key
        if (app, plan) not in new_plans:
            continue  # retired plans are listed once under plans_removed
        old, new = old_prices.get(key), new_prices.get(key)
        failed = (app, region) in new_failures
        if priced(old) and priced(new) and not new.get('stale'):
            if old.get('currency') != new.get('currency'):
                sections['currency_changes'].append({
                    **place(*key), 'from': old.get('display_price'), 'to': new.get('display_price'),
                    'from_currency': old.get('currency'), 'to_currency': new.get('currency'),
                    'observed_at': new.get('observed_at')})
            elif old['price'] > 0 and new['price'] != old['price']:
                change = new['price'] / old['price'] - 1
                if abs(change) >= threshold:
                    sections['price_moves'].append({
                        **place(*key), 'from': old.get('display_price') or old['price'],
                        'to': new.get('display_price') or new['price'], 'currency': new.get('currency'),
                        'pct': round(change * 100, 1), 'from_observed_at': old.get('observed_at'),
                        'observed_at': new.get('observed_at')})
            continue
        if priced(new) and not new.get('stale') and not priced(old):
            was = 'unavailable' if (app, region) in old_unavailable else old.get('status') if old else 'absent'
            sections['appeared'].append({**place(*key), 'was': was, 'to': new.get('display_price'),
                                         'observed_at': new.get('observed_at')})
            continue
        if failed:
            continue  # a failed page is listed once under new_failures
        now = 'unavailable' if (app, region) in new_unavailable else new.get('status') if new else 'absent'
        if priced(old) and now in ('missing', 'unavailable', 'absent'):
            sections['disappeared'].append({**place(*key), 'now': now, 'reason': STATUS_NAMES.get(now, now),
                                            'from': old.get('display_price'),
                                            'from_observed_at': old.get('observed_at'),
                                            'checked_at': (new or {}).get('attempted_at') or current.get('collected_at')})
        elif now in ('missing', 'review') and (old or {}).get('status') != now:
            entry = {**place(*key), 'now': now, 'reason': STATUS_NAMES[now],
                     'checked_at': new.get('attempted_at') or new.get('observed_at')}
            if new.get('candidates'):
                entry['candidates'] = [c.get('display_price') for c in new['candidates']]
            sections['new_missing'].append(entry)

    old_rates, new_rates = ((s.get('fx') or {}).get('rates') or {} for s in (previous, current))
    for code in sorted(old_rates.keys() & new_rates.keys()):
        if old_rates[code] > 0 and new_rates[code] > 0:
            change = new_rates[code] / old_rates[code] - 1
            if abs(change) >= FX_THRESHOLD:
                sections['rate_moves'].append({'currency': code, 'from': old_rates[code], 'to': new_rates[code],
                                               'pct': round(change * 100, 1)})

    for key in sorted(new_failures.keys() - old_failures.keys()):
        failure = new_failures[key]
        sections['new_failures'].append({'app': key[0], 'app_name': app_names.get(key[0], key[0]),
                                         'region': key[1], 'region_name': region_names.get(key[1], key[1]),
                                         'error': failure.get('error', ''), 'attempted_at': failure.get('attempted_at')})
    checked = {(a, r) for (a, _, r), row in new_prices.items() if not row.get('stale')} | new_unavailable
    for key in sorted(old_failures.keys() - new_failures.keys()):
        if key in checked:
            sections['recovered'].append({'app': key[0], 'app_name': app_names.get(key[0], key[0]),
                                          'region': key[1], 'region_name': region_names.get(key[1], key[1])})

    counts = {k: len(v) for k, v in sections.items()}
    report['counts'] = counts
    report['anomalies'] = sum(counts[k] for k in ANOMALIES)
    report['anomalous'] = report['anomalies'] > 0
    return report


def _place(entry):
    text = f"{entry['app_name']} · {entry.get('plan_name', '')}".rstrip(' ·')
    return f"{text} · {entry['region_name']}" if 'region_name' in entry else text


def markdown(report, limit=200):
    """A readable report for the Actions summary and the artifact."""
    lines = ['# App Store 价格差异报告', '',
             f"- 本次快照：{report.get('collected_at')}",
             f"- 对比快照：{report.get('previous_collected_at') or '无'}",
             f"- 涨跌阈值：{round(report['threshold'] * 100, 1)}%（按本币标价计算，不受汇率影响）"]
    if report['baseline']:
        lines += ['', '没有上一次快照，本次作为基线，不列差异。']
        return '\n'.join(lines) + '\n'
    lines.append(f"- 需要人工确认的差异：{report['anomalies']} 条" if report['anomalous'] else '- 没有需要人工确认的差异')
    for key, title in SECTION_TITLES.items():
        rows = report['sections'][key]
        if not rows:
            continue
        mark = ' ⚠️' if key in ANOMALIES else ''
        lines += ['', f'## {title}（{len(rows)}）{mark}', '']
        for entry in rows[:limit]:
            if key == 'new_items':
                lines.append(f"- {entry['app_name']}：「{entry['name']}」（{','.join(entry['regions'])}）")
            elif key == 'appeared':
                lines.append(f"- {_place(entry)}：{entry['to']}（原为 {STATUS_NAMES.get(entry['was'], entry['was'])}，观察于 {entry['observed_at']}）")
            elif key == 'disappeared':
                lines.append(f"- {_place(entry)}：原价 {entry['from']}（观察于 {entry['from_observed_at']}），现在{entry['reason']}")
            elif key == 'new_missing':
                extra = f"：{' / '.join(entry['candidates'])}" if entry.get('candidates') else ''
                lines.append(f"- {_place(entry)}：{entry['reason']}{extra}")
            elif key == 'new_failures':
                lines.append(f"- {_place(entry)}：{entry['error'] or '未知错误'}（{entry['attempted_at']}）")
            elif key == 'price_moves':
                lines.append(f"- {_place(entry)}：{entry['from']} → {entry['to']}（{entry['pct']:+}%，"
                             f"原观察 {entry['from_observed_at']}，新观察 {entry['observed_at']}）")
            elif key == 'rate_moves':
                lines.append(f"- {entry['currency']}：1 美元 = {entry['from']} → {entry['to']}（{entry['pct']:+}%）")
            elif key == 'currency_changes':
                lines.append(f"- {_place(entry)}：{entry['from']}（{entry['from_currency']}）→ "
                             f"{entry['to']}（{entry['to_currency']}）")
            else:
                lines.append(f'- {_place(entry)}')
        if len(rows) > limit:
            lines.append(f'- …… 另有 {len(rows) - limit} 条，见 diff.json')
    return '\n'.join(lines) + '\n'


def write(report, directory):
    """Write diff.json and diff.md next to the candidate snapshot."""
    directory = Path(directory)
    directory.mkdir(parents=True, exist_ok=True)
    (directory / 'diff.json').write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
    (directory / 'diff.md').write_text(markdown(report))


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument('previous', type=Path)
    parser.add_argument('current', type=Path)
    parser.add_argument('--threshold', type=float, default=DEFAULT_THRESHOLD,
                        help='Report local price moves of at least this fraction (default 0.2 = 20%%)')
    parser.add_argument('--output-dir', type=Path, help='Write diff.json and diff.md here; otherwise print Markdown')
    args = parser.parse_args()
    previous = json.loads(args.previous.read_text()) if args.previous.exists() else {}
    report = diff(previous, json.loads(args.current.read_text()), args.threshold)
    if args.output_dir:
        write(report, args.output_dir)
    else:
        sys.stdout.write(markdown(report))
    return 0


if __name__ == '__main__':
    sys.exit(main())
