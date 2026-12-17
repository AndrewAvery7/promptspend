import importlib.util
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('parity', Path(__file__).with_name('check-public-api-parity.py'))
parity = importlib.util.module_from_spec(spec)
spec.loader.exec_module(parity)


class ParityTest(unittest.TestCase):
    def setUp(self):
        self.expected = {'generatedAt': '2026-12-12T20:00:00Z'}
        self.site = {'generatedAt': '2026-12-12T20:00:00Z', 'models': [
            {'id': 'gpt-6.3-astra', 'contextWindow': 1050000, 'maxInput': 922000},
            {'id': 'gpt-5', 'contextWindow': 400000, 'maxInput': 272000},
        ]}
        self.responses = {m['id']: (m.copy(), {'x-promptspend-generated-at': self.site['generatedAt']})
                          for m in self.site['models']}

    def test_correct_and_newer_catalog_passes(self):
        self.assertEqual(parity.check(self.expected, self.site, self.responses), [])
        self.expected['generatedAt'] = '2026-12-11T20:00:00Z'
        self.assertEqual(parity.check(self.expected, self.site, self.responses), [])

    def test_old_site_fails(self):
        self.expected['generatedAt'] = '2026-12-13T20:00:00Z'
        self.assertTrue(any('predates' in e for e in parity.check(self.expected, self.site, self.responses)))

    def test_old_api_version_fails_even_when_limits_match(self):
        self.responses['gpt-5'][1]['x-promptspend-generated-at'] = '2026-12-11T20:00:00Z'
        self.assertTrue(any('version differs' in e for e in parity.check(self.expected, self.site, self.responses)))

    def test_absent_api_input_and_wrong_total_fail(self):
        del self.responses['gpt-5'][0]['maxInput']
        self.responses['gpt-6.3-astra'][0]['contextWindow'] = 922000
        errors = parity.check(self.expected, self.site, self.responses)
        self.assertTrue(any('maxInput' in e for e in errors))
        self.assertTrue(any('contextWindow' in e for e in errors))

    def test_missing_site_model_or_field_fails(self):
        self.site['models'][0].pop('maxInput')
        self.site['models'].pop()
        errors = parity.check(self.expected, self.site, self.responses)
        self.assertTrue(any('website missing maxInput' in e for e in errors))
        self.assertTrue(any('missing from website' in e for e in errors))

    def test_stale_header_and_missing_version_fail(self):
        self.responses['gpt-5'][1]['x-promptspend-stale'] = 'true'
        del self.responses['gpt-6.3-astra'][1]['x-promptspend-generated-at']
        errors = parity.check(self.expected, self.site, self.responses)
        self.assertTrue(any('reports stale' in e for e in errors))
        self.assertTrue(any('version differs' in e for e in errors))

    def test_wrong_api_model_fails(self):
        self.responses['gpt-5'][0]['id'] = 'wrong'
        self.assertTrue(any('wrong model' in e for e in parity.check(self.expected, self.site, self.responses)))

    def test_bounded_retry_recovers_after_failed_fetch(self):
        replies = [OSError('unavailable'), (self.site, {}),
                   self.responses['gpt-6.3-astra'], self.responses['gpt-5']]
        with tempfile.TemporaryDirectory() as directory:
            expected = Path(directory) / 'expected.json'
            expected.write_text(json.dumps(self.expected), encoding='utf-8')
            with patch.object(parity.sys, 'argv', ['check', str(expected)]), \
                 patch.dict(parity.os.environ, {'PARITY_ATTEMPTS': '2', 'PARITY_DELAY_SECONDS': '0'}), \
                 patch.object(parity, 'get_json', side_effect=replies) as fetch:
                self.assertEqual(parity.main(), 0)
                self.assertEqual(fetch.call_count, 4)

    def test_stale_past_ceiling_on_current_site_is_settled(self):
        from datetime import datetime, timezone
        now = datetime(2026, 12, 15, 0, 0, tzinfo=timezone.utc)  # 52 h after generatedAt
        errors = ['gpt-5: API reports stale catalog']
        self.assertTrue(parity.stale_is_settled(self.expected, self.site, errors, now=now))

    def test_stale_while_newer_catalog_deploys_keeps_waiting(self):
        from datetime import datetime, timezone
        now = datetime(2026, 12, 15, 0, 0, tzinfo=timezone.utc)
        errors = ['website catalog predates expected catalog', 'gpt-5: API reports stale catalog']
        self.assertFalse(parity.stale_is_settled(self.expected, self.site, errors, now=now))

    def test_stale_within_ceiling_keeps_waiting(self):
        from datetime import datetime, timezone
        now = datetime(2026, 12, 13, 0, 0, tzinfo=timezone.utc)  # 4 h old: origin hiccup, may clear
        errors = ['gpt-5: API reports stale catalog']
        self.assertFalse(parity.stale_is_settled(self.expected, self.site, errors, now=now))
        self.assertFalse(parity.stale_is_settled(self.expected, self.site, ['gpt-5: API missing or mismatches maxInput'],
                                                 now=datetime(2026, 12, 20, tzinfo=timezone.utc)))

    def test_settled_stale_fails_without_retrying(self):
        stale = {m: (r[0], dict(r[1], **{'x-promptspend-stale': 'true'})) for m, r in self.responses.items()}
        replies = [(self.site, {}), stale['gpt-6.3-astra'], stale['gpt-5']] * 3
        with tempfile.TemporaryDirectory() as directory:
            expected = Path(directory) / 'expected.json'
            expected.write_text(json.dumps(self.expected), encoding='utf-8')
            with patch.object(parity.sys, 'argv', ['check', str(expected)]), \
                 patch.dict(parity.os.environ, {'PARITY_ATTEMPTS': '3', 'PARITY_DELAY_SECONDS': '0'}), \
                 patch.object(parity, 'get_json', side_effect=replies) as fetch:
                self.assertEqual(parity.main(), 1)
                self.assertEqual(fetch.call_count, 3)

    def test_bounded_retry_exhaustion_fails(self):
        with tempfile.TemporaryDirectory() as directory:
            expected = Path(directory) / 'expected.json'
            expected.write_text(json.dumps(self.expected), encoding='utf-8')
            with patch.object(parity.sys, 'argv', ['check', str(expected)]), \
                 patch.dict(parity.os.environ, {'PARITY_ATTEMPTS': '2', 'PARITY_DELAY_SECONDS': '0'}), \
                 patch.object(parity, 'get_json', side_effect=OSError('offline')) as fetch:
                self.assertEqual(parity.main(), 1)
                self.assertEqual(fetch.call_count, 2)


if __name__ == '__main__':
    unittest.main()
