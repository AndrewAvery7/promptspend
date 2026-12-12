#!/usr/bin/env python3
"""Verify the live API follows the published catalog after deployment or sync."""
import json
import os
import sys
import time
import urllib.parse
import urllib.request
from datetime import datetime
from pathlib import Path

MODELS = ('gpt-6.3-astra', 'gpt-5')
FIELDS = ('contextWindow', 'maxInput')
SITE_URL = 'https://promptspend.com/data/pricing.json'
API_URL = 'https://promptspend.dev/v1/models/'


def instant(value):
    return datetime.fromisoformat(value.replace('Z', '+00:00'))


def check(expected, site, responses):
    """Return diagnostic strings; never accept absent limits or stale headers."""
    errors = []
    try:
        if instant(site['generatedAt']) < instant(expected['generatedAt']):
            errors.append('website catalog predates expected catalog')
    except (KeyError, ValueError, TypeError, AttributeError):
        errors.append('missing or invalid catalog version')
    models = {model['id']: model for model in site.get('models', [])}
    for model_id in MODELS:
        model = models.get(model_id)
        response = responses.get(model_id)
        if not isinstance(model, dict):
            errors.append(f'{model_id}: missing from website catalog')
            continue
        if response is None:
            errors.append(f'{model_id}: API request failed')
            continue
        api, headers = response
        if headers.get('x-promptspend-generated-at') != site.get('generatedAt'):
            errors.append(f'{model_id}: API catalog version differs from website')
        if headers.get('x-promptspend-stale', '').lower() == 'true':
            errors.append(f'{model_id}: API reports stale catalog')
        if api.get('id') != model_id:
            errors.append(f'{model_id}: API returned wrong model')
        for field in FIELDS:
            if not isinstance(model.get(field), int) or isinstance(model.get(field), bool):
                errors.append(f'{model_id}: website missing {field}')
            elif type(api.get(field)) is not int or api[field] != model[field]:
                errors.append(f'{model_id}: API missing or mismatches {field}')
    return errors


def get_json(url):
    separator = '&' if '?' in url else '?'
    request = urllib.request.Request(url + separator + 'parity_check=' + str(time.time_ns()),
                                     headers={'Cache-Control': 'no-cache', 'Accept': 'application/json',
                                              'User-Agent': 'PromptSpend-API-Parity-Check/1.0'})
    with urllib.request.urlopen(request, timeout=20) as response:
        return json.load(response), {k.lower(): v for k, v in response.headers.items()}


def main():
    expected = json.loads(Path(sys.argv[1] if len(sys.argv) > 1 else 'public/data/pricing.json').read_text(encoding='utf-8'))
    attempts = int(os.environ.get('PARITY_ATTEMPTS', '40'))
    delay = int(os.environ.get('PARITY_DELAY_SECONDS', '30'))
    if attempts < 1 or delay < 0:
        raise ValueError('invalid retry settings')
    for attempt in range(1, attempts + 1):
        try:
            site, _ = get_json(SITE_URL)
            responses = {model_id: get_json(API_URL + urllib.parse.quote(model_id, safe='')) for model_id in MODELS}
            errors = check(expected, site, responses)
        except Exception as exc:
            errors = [f'public fetch or response failed: {exc}']
        if not errors:
            print(f'API matches website catalog {site["generatedAt"]} for {", ".join(MODELS)} (attempt {attempt}).')
            return 0
        print(f'Attempt {attempt}/{attempts}: ' + '; '.join(errors), flush=True)
        if attempt < attempts:
            time.sleep(delay)
    print('::error title=API catalog parity::Public API is stale, incomplete or differs from the website after bounded retries.', file=sys.stderr)
    return 1


if __name__ == '__main__':
    sys.exit(main())
