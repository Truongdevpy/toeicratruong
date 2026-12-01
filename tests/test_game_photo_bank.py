import importlib.util
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def load_builder():
    spec = importlib.util.spec_from_file_location('game_photos', ROOT / 'scripts/build_game_photo_bank.py')
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_photo_source_lookup_prefers_active_files_and_recovers_archived_masters(tmp_path, monkeypatch):
    module = load_builder()
    monkeypatch.setattr(module, 'DATA', tmp_path)
    active = tmp_path / 'web_ready/mock_tests'
    old = tmp_path / 'web_ready/backups/duplicates_cleanup_20261120/archived_duplicate_mock_tests'
    recent = tmp_path / 'web_ready/backups/duplicates_cleanup_20261121/archived_duplicate_mock_tests'
    for directory in (active, old, recent):
        directory.mkdir(parents=True)
        (directory / 'a__master.json').write_text('{}', encoding='utf-8')
    for directory in (old, recent):
        (directory / 'b__master.json').write_text('{}', encoding='utf-8')

    assert module.photo_sources() == {
        'a__master.json': active / 'a__master.json',
        'b__master.json': recent / 'b__master.json',
    }


def test_game_photos_choices_and_answers_stay_bound_to_source():
    module = load_builder()
    bank = json.loads((ROOT / 'frontend/src/data/gamePhotoBank.json').read_text(encoding='utf-8'))
    assert len(bank) >= 200
    assert bank == module.build_bank()
    sources = module.photo_sources()
    for item in bank:
        source = json.loads(sources[item['source']].read_text(encoding='utf-8-sig'))
        question = next(q for q in source['questions'] if q['id'] == item['id'])
        assert item['image_url'] == (question.get('local_image') or question['image_url'])
        assert item['options'] == [question['options'][letter] for letter in 'ABCD']
        assert item['sentence'] == question['options'][question['correct_answer']]
