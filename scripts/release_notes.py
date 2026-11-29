"""Build bilingual release notes, including versions skipped since publication."""

import argparse
from pathlib import Path
import re


def version_number(version):
    if not re.fullmatch(r"\d+\.\d+\.\d+", version):
        raise ValueError("Invalid release version")
    return tuple(map(int, version.split(".")))


def previous_published_version(version, tags):
    """Select the preceding stable release, excluding the current tag on reruns."""
    target = version_number(version)
    previous = []
    for tag in tags:
        candidate = tag.strip().removeprefix("v")
        if re.fullmatch(r"\d+\.\d+\.\d+", candidate) and version_number(candidate) < target:
            previous.append(candidate)
    return max(previous, key=version_number) if previous else None


def changelog_entries(filename):
    entries = {}
    text = filename.read_text(encoding="utf-8")
    for match in re.finditer(r"^## (\d+\.\d+\.\d+) — ([^\n]+)\n(.*?)(?=^## |\Z)", text, re.M | re.S):
        version, date, body = match.groups()
        if version in entries:
            raise ValueError(f"Duplicate changelog entry for {version} in {filename.name}")
        entries[version] = (date, body.strip())
    return entries


def render_release_notes(version, root, previous_version=None):
    target = version_number(version)
    previous = version_number(previous_version) if previous_version is not None else None
    if previous is not None and previous >= target:
        raise ValueError("Previous release version must be older than the target")
    sections = []
    expected_versions = None
    for filename, heading in (("CHANGELOG.uk.md", "Українська"), ("CHANGELOG.md", "English")):
        entries = changelog_entries(Path(root) / filename)
        if previous_version is not None and previous_version not in entries:
            raise ValueError(f"Missing previous release {previous_version} in {filename}")
        versions = sorted((item for item in entries if item == version or
            previous is not None and previous < version_number(item) <= target), key=version_number, reverse=True)
        if version not in entries or any(not entries[item][1] for item in versions):
            raise ValueError(f"Missing changelog entry for {version} or an intermediate version in {filename}")
        if expected_versions is not None and versions != expected_versions:
            raise ValueError(f"Mismatched changelog versions in {filename}")
        expected_versions = versions
        if previous is None:
            body = entries[version][1]
        else:
            body = "\n\n".join(f"### {item} — {entries[item][0]}\n\n{entries[item][1]}" for item in versions)
        sections.append(f"## {heading}\n\n{body}")
    return "\n\n".join(sections) + "\n"


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("version")
    parser.add_argument("--previous-version")
    parser.add_argument("--root", type=Path, default=Path(__file__).resolve().parent.parent)
    parser.add_argument("--output", type=Path)
    arguments = parser.parse_args()
    result = render_release_notes(arguments.version, arguments.root, arguments.previous_version)
    if arguments.output:
        arguments.output.write_text(result, encoding="utf-8")
    else:
        print(result, end="")
