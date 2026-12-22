"""App Store price Actions entry point. An accepted collection can be pushed to the site."""
import argparse
from collections import Counter
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import sys
from urllib.error import HTTPError
from urllib.parse import urlsplit
from urllib.request import Request, urlopen

from . import diff_report
from .official_prices import APPS, REGIONS, OUTPUT, fx_rates, refresh

TRUE = {'1', 'true', 'yes', 'on'}


def scope_for(regions, apps=APPS):
    """Every requested app/region store page."""
    scope = {(a['id'], r['code']) for a in apps for r in regions}
    if not scope:
        raise ValueError('Empty official-price scope')
    return scope


def fresh(stamp, started_at):
    try:
        moment = datetime.fromisoformat((stamp or '').replace('Z', '+00:00'))
    except (ValueError, TypeError):
        return False
    return moment.tzinfo is not None and started_at <= moment <= datetime.now(timezone.utc)


MISSING = 'missing'


def known_gaps(previous):
    """Pages the last accepted snapshot recorded as unreadable, with the reason.

    A failed page keeps its error text; a page that was read but where no registered
    plan was found (every plan missing) is recorded as MISSING.
    """
    gaps = {(f['app'], f['region']): f.get('error', '') for f in previous.get('failures', [])
            if f.get('channel', 'ios') == 'ios'}
    statuses = {}
    for row in previous.get('prices', []):
        if row.get('channel', 'ios') == 'ios':
            statuses.setdefault((row['app'], row['region']), set()).add(row.get('status'))
    for key, seen in statuses.items():
        if seen == {MISSING} and key not in gaps:
            gaps[key] = MISSING
    return gaps


def repeated_gaps(result, scope, gaps, started_at):
    """Pages in scope that failed again exactly as the last accepted snapshot recorded.

    Only the same app, region and reason qualify: a different error, a new failure or a
    page that was readable last time is real breakage and still counts against the gate.
    """
    errors = {(f['app'], f['region']): f.get('error', '') for f in result['failures']}
    rows = {}
    for row in result['prices']:
        if fresh(row.get('observed_at'), started_at):
            rows.setdefault((row['app'], row['region']), set()).add(row.get('status'))
    repeated = set()
    for key in scope & set(gaps):
        if gaps[key] == MISSING:
            if key not in errors and rows.get(key) == {MISSING}:
                repeated.add(key)
        elif key in errors and errors[key] == gaps[key]:
            repeated.add(key)
    return repeated


def assess(result, scope, started_at, known=frozenset()):
    """Count pages checked in this run: fresh prices or a fresh "not listed here" answer.

    Retained, stale or unrelated rows never count. Each app must pass on its own.
    Pages in `known` (see repeated_gaps) are left out of the gate and listed separately.
    """
    known = set(known) & scope
    scope = scope - known
    failed = {(f['app'], f['region']) for f in result['failures']}
    usable = set()
    for row in result['prices']:
        key = (row['app'], row['region'])
        if key in scope and key not in failed and row['status'] == 'ok' and not row.get('stale') \
                and fresh(row.get('observed_at'), started_at):
            usable.add(key)
    for entry in result.get('unavailable', []):
        key = (entry['app'], entry['region'])
        if key in scope and key not in failed and fresh(entry.get('checked_at'), started_at):
            usable.add(key)
    totals = Counter(a for a, _ in scope)
    counts = Counter(a for a, _ in usable)
    groups = [{'app': a, 'successful_regions': counts[a], 'requested_regions': n,
               'passed': counts[a] / n >= 0.8} for a, n in sorted(totals.items())]
    errors = [f for f in result['failures'] if (f['app'], f['region']) in scope]
    report = {'accepted': bool(groups) and all(g['passed'] for g in groups), 'groups': groups,
              'successful_sources': len(usable), 'requested_sources': len(scope), 'failures': errors}
    if known:
        report['known_failures'] = [{'app': a, 'region': r} for a, r in sorted(known)]
    return report


def run(previous, regions, **kwargs):
    return refresh(previous, regions=regions, **kwargs)


def keep_previous(previous, result, rejected, fx):
    """The result with every rejected app put back as the previous snapshot had it.

    Old rows keep their original observation times, so they leave the rankings by
    themselves once too old; only the converted amounts follow the new exchange rates.
    """
    # Refreshing no page carries the previous snapshot over without fetching anything.
    old = refresh(previous, apps=[], regions=[], fx=fx)
    merged = dict(result)
    for name in ('prices', 'failures', 'unavailable'):
        merged[name] = [r for r in result.get(name, []) if r['app'] not in rejected] \
            + [r for r in old[name] if r['app'] in rejected]
    merged['unmatched'] = {**{a: v for a, v in result.get('unmatched', {}).items() if a not in rejected},
                           **{a: v for a, v in old['unmatched'].items() if a in rejected}}
    return merged


def publish(snapshot, target, token):
    """Push one accepted snapshot; the Worker refuses one older than it already has."""
    url = urlsplit(target)
    if url.scheme != 'https' or not url.hostname or url.username or url.password or url.path not in ('', '/'):
        raise ValueError('Publication target must be an https site origin')
    if len(token) < 24:
        raise ValueError('Missing collector credential')
    request = Request(target.rstrip('/') + '/api/collector/official', method='PUT',
                      data=json.dumps(snapshot, ensure_ascii=False).encode(),
                      headers={'Authorization': f'Bearer {token}', 'Content-Type': 'application/json',
                               'User-Agent': 'AI-Bijia-Research/1.0 (official price publication)'})
    try:
        with urlopen(request, timeout=60) as response:
            return json.loads(response.read())
    except HTTPError as error:
        detail = error.read()[:300].decode('utf-8', 'replace')
        raise RuntimeError(f'Publication failed: HTTP {error.code} {detail}') from None


def publish_saved(path):
    snapshot = json.loads(path.read_text())
    result = publish(snapshot, os.environ.get('BIJIA_URL', ''), os.environ.get('BIJIA_INGEST_TOKEN', ''))
    summary = (f"Official prices published: changed={result.get('changed')}, "
               f"collected_at={result.get('collected_at')}\n")
    print(summary)
    if os.environ.get('GITHUB_STEP_SUMMARY'):
        with open(os.environ['GITHUB_STEP_SUMMARY'], 'a') as output:
            output.write('\n' + summary)
    return 0


def write_json(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_suffix('.tmp')
    temp.write_text(json.dumps(value, ensure_ascii=False, indent=2) + '\n')
    temp.replace(path)


def failed_regions(previous):
    """Codes of the registered regions with a failed page in the previous snapshot."""
    return {f['region'] for f in previous.get('failures', []) if f.get('channel', 'ios') == 'ios'} \
        & {r['code'] for r in REGIONS}


def held(report, hold_on_anomaly):
    """Hold back publication only when asked to and an accepted run differs unexpectedly."""
    return bool(hold_on_anomaly and report.get('accepted') and report.get('diff', {}).get('anomalous'))


def set_output(name, value):
    if os.environ.get('GITHUB_OUTPUT'):
        with open(os.environ['GITHUB_OUTPUT'], 'a') as output:
            output.write(f'{name}={value}\n')


def threshold_value(text):
    value = float(text)
    if not 0 < value < 10:
        raise argparse.ArgumentTypeError('threshold must be a fraction such as 0.2')
    return value


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    # Kept so existing workflows that pass --source keep working; the web sources were removed.
    parser.add_argument('--source', choices=['supported', 'ios'], default='supported', help=argparse.SUPPRESS)
    parser.add_argument('--mode', choices=['probe', 'collect', 'publish'], default='probe',
                        help='publish pushes the saved --previous snapshot to BIJIA_URL')
    parser.add_argument('--regions', default='',
                        help='Comma-separated allowlisted codes, or "failed" for the regions that failed last time; '
                             'probe defaults us,ph; collect defaults all')
    parser.add_argument('--previous', type=Path, default=OUTPUT)
    parser.add_argument('--output-dir', type=Path, default=Path('.local/official-prices'))
    parser.add_argument('--change-threshold', type=threshold_value,
                        default=threshold_value(os.environ.get('OFFICIAL_DIFF_THRESHOLD') or diff_report.DEFAULT_THRESHOLD),
                        help='Difference report: list local price moves of at least this fraction (default 0.2, '
                             'or OFFICIAL_DIFF_THRESHOLD)')
    parser.add_argument('--hold-on-anomaly', action='store_true',
                        default=os.environ.get('OFFICIAL_HOLD_ON_ANOMALY', '').strip().lower() in TRUE,
                        help='Mark an accepted collection with anomalies as held (GitHub output held=true) so it '
                             'is not published until confirmed; off by default (or OFFICIAL_HOLD_ON_ANOMALY=true)')
    args = parser.parse_args()
    if args.mode == 'publish':
        return publish_saved(args.previous)
    try:
        previous = json.loads(args.previous.read_text()) if args.previous.exists() else {}
        unreadable = None
    except (OSError, ValueError) as error:
        previous, unreadable = {}, f'Previous snapshot unreadable: {error}'
    if args.regions.strip() == 'failed':
        codes = failed_regions(previous)
        if not codes:
            print('No failed regions in the previous snapshot; nothing to re-collect.')
            return 0
    else:
        codes = set(args.regions.split(',')) if args.regions.strip() else ({'us', 'ph'} if args.mode == 'probe' else {r['code'] for r in REGIONS})
    if codes - {r['code'] for r in REGIONS}:
        parser.error('Unknown region code')
    regions = [r for r in REGIONS if r['code'] in codes]
    scope = scope_for(regions)
    started = datetime.now(timezone.utc).replace(microsecond=0)
    report = {'mode': args.mode, 'started_at': started.isoformat(), 'accepted': False}
    differences = None
    try:
        if unreadable:
            raise ValueError(unreadable)
        fx = fx_rates()
        result = run(previous, regions, fx=fx,
                     progress=lambda app, region, status: print(f'{app}/{region}: {status}', flush=True))
        # A probe is a quick health check: a page that fails exactly as the last accepted
        # snapshot already recorded (e.g. Poe has no in-app purchase list in ph) is not new
        # breakage. Collection keeps the full gate, where such pages count as failed.
        known = repeated_gaps(result, scope, known_gaps(previous), started) if args.mode == 'probe' else set()
        report.update(assess(result, scope, started, known))
        # One broken app must not hold back the others. A probe stays strict: any app fails it.
        rejected = {g['app'] for g in report['groups'] if not g['passed']}
        if args.mode == 'collect' and 0 < len(rejected) < len(report['groups']):
            result = keep_previous(previous, result, rejected, fx)
            report.update(accepted=True, kept_apps=sorted(rejected))
        write_json(args.output_dir / 'snapshot.json', result)
        differences = diff_report.diff(previous, result, args.change_threshold)
        diff_report.write(differences, args.output_dir)
        report['diff'] = {k: differences[k] for k in ('anomalous', 'anomalies', 'counts', 'threshold', 'baseline')}
    except Exception as error:
        report['error'] = str(error)[:300]
    report['held'] = held(report, args.hold_on_anomaly)
    report['completed_at'] = datetime.now(timezone.utc).isoformat(timespec='seconds')
    write_json(args.output_dir / 'report.json', report)
    set_output('held', 'true' if report['held'] else 'false')
    summary = f"App Store prices: {args.mode}\n\n"
    summary += f"Accepted: {report['accepted']}; checked pages: {report.get('successful_sources', 0)}/{report.get('requested_sources', len(scope))}.\n\n"
    for group in report.get('groups', []):
        summary += f"- {group['app']}: {group['successful_regions']}/{group['requested_regions']} regions\n"
    if report.get('kept_apps'):
        kept = ', '.join(report['kept_apps'])
        summary += f'\nBelow the 80% gate, previous observations kept: {kept}. The other apps were updated.\n'
        if os.environ.get('GITHUB_ACTIONS') == 'true':
            print(f'::warning::App Store collection kept previous prices for: {kept}')
    if report.get('known_failures'):
        summary += ('\nAlready recorded in the last accepted snapshot with the same reason, not counted: '
                    + ', '.join(f"{k['app']}/{k['region']}" for k in report['known_failures']) + '\n')
    summary += '\nProbe never saves the durable snapshot. Collection updates each app with at least 80% freshly checked regions and keeps the previous observations of the others; it fails when no app passes. Publish mode pushes the saved snapshot to the site.\n'
    if report['held']:
        summary += ('\nHeld: the difference report lists anomalies, so this collection is not published. '
                    'Review diff.md, then run the workflow in confirm mode to publish it.\n')
    if report.get('error'):
        summary += '\nError: ' + report['error'] + '\n'
    if differences:
        summary += '\n' + diff_report.markdown(differences, limit=50)
    print(summary)
    if os.environ.get('GITHUB_STEP_SUMMARY'):
        with open(os.environ['GITHUB_STEP_SUMMARY'], 'a') as output:
            output.write(summary)
    return 0 if report['accepted'] else 1


if __name__ == '__main__':
    sys.exit(main())
