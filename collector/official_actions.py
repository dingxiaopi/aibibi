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

from .official_prices import APPS, REGIONS, OUTPUT, fx_rates, refresh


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


def assess(result, scope, started_at):
    """Count pages checked in this run: fresh prices or a fresh "not listed here" answer.

    Retained, stale or unrelated rows never count. Each app must pass on its own.
    """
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
    return {'accepted': bool(groups) and all(g['passed'] for g in groups), 'groups': groups,
            'successful_sources': len(usable), 'requested_sources': len(scope), 'failures': errors}


def run(previous, regions, **kwargs):
    return refresh(previous, regions=regions, **kwargs)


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


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    # Kept so existing workflows that pass --source keep working; the web sources were removed.
    parser.add_argument('--source', choices=['supported', 'ios'], default='supported', help=argparse.SUPPRESS)
    parser.add_argument('--mode', choices=['probe', 'collect', 'publish'], default='probe',
                        help='publish pushes the saved --previous snapshot to BIJIA_URL')
    parser.add_argument('--regions', default='', help='Comma-separated allowlisted codes; probe defaults us,ph; collect defaults all')
    parser.add_argument('--previous', type=Path, default=OUTPUT)
    parser.add_argument('--output-dir', type=Path, default=Path('.local/official-prices'))
    args = parser.parse_args()
    if args.mode == 'publish':
        return publish_saved(args.previous)
    codes = set(args.regions.split(',')) if args.regions.strip() else ({'us', 'ph'} if args.mode == 'probe' else {r['code'] for r in REGIONS})
    if codes - {r['code'] for r in REGIONS}:
        parser.error('Unknown region code')
    regions = [r for r in REGIONS if r['code'] in codes]
    scope = scope_for(regions)
    started = datetime.now(timezone.utc).replace(microsecond=0)
    report = {'mode': args.mode, 'started_at': started.isoformat(), 'accepted': False}
    try:
        previous = json.loads(args.previous.read_text()) if args.previous.exists() else {}
        result = run(previous, regions, fx=fx_rates(),
                     progress=lambda app, region, status: print(f'{app}/{region}: {status}', flush=True))
        report.update(assess(result, scope, started))
        write_json(args.output_dir / 'snapshot.json', result)
    except Exception as error:
        report['error'] = str(error)[:300]
    report['completed_at'] = datetime.now(timezone.utc).isoformat(timespec='seconds')
    write_json(args.output_dir / 'report.json', report)
    summary = f"App Store prices: {args.mode}\n\n"
    summary += f"Accepted: {report['accepted']}; checked pages: {report.get('successful_sources', 0)}/{len(scope)}.\n\n"
    for group in report.get('groups', []):
        summary += f"- {group['app']}: {group['successful_regions']}/{group['requested_regions']} regions\n"
    summary += '\nProbe never saves the durable snapshot. Collection requires at least 80% freshly checked regions for every app. Publish mode pushes the saved snapshot to the site.\n'
    if report.get('error'):
        summary += '\nError: ' + report['error'] + '\n'
    print(summary)
    if os.environ.get('GITHUB_STEP_SUMMARY'):
        with open(os.environ['GITHUB_STEP_SUMMARY'], 'a') as output:
            output.write(summary)
    return 0 if report['accepted'] else 1


if __name__ == '__main__':
    sys.exit(main())
