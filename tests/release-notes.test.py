import importlib.util
from pathlib import Path
import tempfile
import unittest

ROOT = Path(__file__).resolve().parent.parent
spec = importlib.util.spec_from_file_location("release_notes", ROOT / "scripts/release_notes.py")
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class ReleaseNotesTests(unittest.TestCase):
    def test_both_languages_are_extracted_for_the_same_version_with_ukrainian_first(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            for filename, text in (("CHANGELOG.md", "English change"), ("CHANGELOG.uk.md", "Українська зміна")):
                (root / filename).write_text(
                    f"# Changelog\n\n## Unreleased\n\nNot released\n\n## 1.2.3 — 2026-11-23\n\n- {text}\n\n## 1.2.2 — 2026-11-22\n\nOld change\n",
                    encoding="utf-8",
                )
            self.assertEqual(module.render_release_notes("1.2.3", root),
                             "## Українська\n\n- Українська зміна\n\n## English\n\n- English change\n")

    def test_missing_translation_prevents_publishing_partial_notes(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / "CHANGELOG.md").write_text("## 1.2.3 — 2026-11-23\n\n- English\n")
            (root / "CHANGELOG.uk.md").write_text("## 1.2.2 — 2026-11-22\n\n- Українська\n")
            with self.assertRaisesRegex(ValueError, "CHANGELOG.uk.md"):
                module.render_release_notes("1.2.3", root)

    def test_empty_entry_and_invalid_version_are_rejected(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / "CHANGELOG.uk.md").write_text("## 1.2.3 — 2026-11-23\n\n")
            with self.assertRaisesRegex(ValueError, "Missing changelog"):
                module.render_release_notes("1.2.3", root)
            with self.assertRaisesRegex(ValueError, "Invalid release version"):
                module.render_release_notes("1x2x3", root)


    def test_unpublished_intermediate_versions_are_included_in_both_languages(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            for filename in ("CHANGELOG.md", "CHANGELOG.uk.md"):
                (root / filename).write_text(
                    "## Unreleased\n\nFuture\n\n## 0.9.0 — tomorrow\n\n- Future\n\n"
                    "## 0.8.1 — 2026-11-29\n\n- Automatic refresh\n\n"
                    "## 0.8.0 — 2026-11-28\n\n- Guided setup\n\n"
                    "## 0.7.3 — 2026-11-26\n\n- Old fixes\n", encoding="utf-8")
            notes = module.render_release_notes("0.8.1", root, "0.7.3")
            self.assertEqual(notes.count("### 0.8.1"), 2)
            self.assertEqual(notes.count("### 0.8.0"), 2)
            self.assertNotIn("Old fixes", notes)
            self.assertNotIn("Future", notes)
            self.assertLess(notes.index("### 0.8.1"), notes.index("### 0.8.0"))

    def test_missing_intermediate_translation_or_previous_entry_blocks_publication(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            complete = "## 0.8.1 — date\n\n- New\n\n## 0.8.0 — date\n\n- Setup\n\n## 0.7.3 — date\n\n- Old\n"
            (root / "CHANGELOG.uk.md").write_text(complete, encoding="utf-8")
            (root / "CHANGELOG.md").write_text(complete.replace("## 0.8.0 — date\n\n- Setup\n\n", ""), encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "Mismatched changelog"):
                module.render_release_notes("0.8.1", root, "0.7.3")
            with self.assertRaisesRegex(ValueError, "Missing previous release"):
                module.render_release_notes("0.8.1", root, "0.7.2")
            with self.assertRaisesRegex(ValueError, "must be older"):
                module.render_release_notes("0.8.1", root, "0.8.1")

    def test_previous_release_is_selected_numerically_and_excludes_current_or_future_tags(self):
        self.assertEqual(module.previous_published_version("0.8.1", ["v0.7.3", "v0.8.1", "v0.9.0", "other"]), "0.7.3")
        self.assertEqual(module.previous_published_version("0.10.0", ["v0.8.1", "v0.9.9", "v0.10.0-beta"]), "0.9.9")
        self.assertIsNone(module.previous_published_version("0.1.0", []))

    def test_real_release_includes_080_and_081_after_the_last_published_073(self):
        notes = module.render_release_notes("0.8.1", ROOT, "0.7.3")
        for version in ("0.8.1", "0.8.0"):
            self.assertEqual(notes.count("### " + version), 2)
        self.assertNotIn("### 0.7.3", notes)
        self.assertIn("60", notes)
        self.assertIn("нової адреси", notes)


if __name__ == "__main__":
    unittest.main()
