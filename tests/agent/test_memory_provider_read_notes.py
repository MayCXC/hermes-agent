"""Tests for MemoryProvider.read_memory_notes and read_profile_memory_notes."""

from __future__ import annotations

from pathlib import Path

import hermes_yaml as yaml

from agent.memory_provider import MemoryProvider, read_profile_memory_notes


def _install_provider(home: Path, name: str, body: str) -> Path:
    plugin_dir = home / "plugins" / name
    plugin_dir.mkdir(parents=True, exist_ok=True)
    (plugin_dir / "__init__.py").write_text(body, encoding="utf-8")
    return plugin_dir


def test_read_profile_memory_notes_empty_home_stays_strictly_read_only(tmp_path):
    home = tmp_path / "empty-home"
    home.mkdir()

    result = read_profile_memory_notes(home)

    assert result == {
        "provider": "",
        "memory": [],
        "user": [],
        "memory_count": 0,
        "user_count": 0,
        "sections": [],
    }
    assert list(home.iterdir()) == [], "read-only audit must not scaffold files in HERMES_HOME"


def test_read_profile_memory_notes_builtin_only(tmp_path):
    home = tmp_path / "builtin-home"
    memories = home / "memories"
    memories.mkdir(parents=True)
    (memories / "MEMORY.md").write_text("Prefers rebase\n§\n\n§\nCheck CI first\n", encoding="utf-8")
    (memories / "USER.md").write_text("Timezone: UTC\n", encoding="utf-8")

    result = read_profile_memory_notes(home)

    assert result["provider"] == ""
    assert result["memory"] == ["Prefers rebase", "Check CI first"]
    assert result["user"] == ["Timezone: UTC"]
    assert result["memory_count"] == 2
    assert result["user_count"] == 1
    assert result["sections"] == [
        {
            "id": "memory",
            "label": "Agent notes",
            "source": "builtin",
            "entries": ["Prefers rebase", "Check CI first"],
            "count": 2,
        },
        {
            "id": "user",
            "label": "User profile",
            "source": "builtin",
            "entries": ["Timezone: UTC"],
            "count": 1,
        },
    ]


def test_read_profile_memory_notes_external_only_hides_disabled_builtin(tmp_path):
    home = tmp_path / "ext-only"
    memories = home / "memories"
    memories.mkdir(parents=True)
    # Stale built-in files remain on disk, but built-in memory is disabled in config.yaml.
    (memories / "MEMORY.md").write_text("Stale builtin fact\n", encoding="utf-8")
    (memories / "USER.md").write_text("Stale user fact\n", encoding="utf-8")
    (home / "config.yaml").write_text(
        yaml.safe_dump({
            "memory": {
                "provider": "notesprov",
                "memory_enabled": False,
                "user_profile_enabled": False,
            }
        }),
        encoding="utf-8",
    )
    _install_provider(
        home,
        "notesprov",
        """
from pathlib import Path
from agent.memory_provider import MemoryProvider

class NotesProv(MemoryProvider):
    @property
    def name(self):
        return "notesprov"
    def is_available(self):
        return True
    def initialize(self, session_id, **kwargs):
        raise AssertionError("read_memory_notes must run uninitialized")
    def get_tool_schemas(self):
        return []
    def read_memory_notes(self, hermes_home):
        return [
            {
                "id": "digest",
                "label": "External Digest",
                "description": f"From {Path(hermes_home).name}",
                "entries": ["  Line one  ", "", "Line two"],
            },
            {"id": "empty-sec", "label": "Empty", "entries": ["   "]},
            "not-a-dict",
        ]

def register(ctx):
    ctx.register_memory_provider(NotesProv())
""",
    )

    result = read_profile_memory_notes(home)

    assert result["provider"] == "notesprov"
    assert result["memory"] == []
    assert result["user"] == []
    assert result["memory_count"] == 0
    assert result["user_count"] == 0
    assert result["sections"] == [
        {
            "id": "digest",
            "label": "External Digest",
            "source": "notesprov",
            "description": "From ext-only",
            "entries": ["Line one", "Line two"],
            "count": 2,
        }
    ]


def test_read_profile_memory_notes_hybrid_mode_and_duplicate_section_ids(tmp_path):
    home = tmp_path / "hybrid"
    memories = home / "memories"
    memories.mkdir(parents=True)
    (memories / "MEMORY.md").write_text("Builtin note\n", encoding="utf-8")
    (home / "config.yaml").write_text(
        yaml.safe_dump({"memory": {"provider": "hybridprov"}}),
        encoding="utf-8",
    )
    _install_provider(
        home,
        "hybridprov",
        """
from agent.memory_provider import MemoryProvider

class HybridProv(MemoryProvider):
    @property
    def name(self):
        return "hybridprov"
    def is_available(self):
        return True
    def initialize(self, session_id, **kwargs):
        pass
    def get_tool_schemas(self):
        return []
    def read_memory_notes(self, hermes_home):
        # Intentionally collide with built-in "memory" id to verify disambiguation.
        return [{"id": "memory", "label": "Hybrid Extra", "entries": ["Extra entry"]}]

def register(ctx):
    ctx.register_memory_provider(HybridProv())
""",
    )

    result = read_profile_memory_notes(home)

    assert result["provider"] == "hybridprov"
    assert result["memory"] == ["Builtin note"]
    assert [sec["id"] for sec in result["sections"]] == ["memory", "memory-2"]
    assert result["sections"][1]["source"] == "hybridprov"
    assert result["sections"][1]["entries"] == ["Extra entry"]


def test_read_profile_memory_notes_base_default_and_failing_provider_fail_soft(tmp_path):
    class BaseOnly(MemoryProvider):
        @property
        def name(self):
            return "baseonly"
        def is_available(self):
            return True
        def initialize(self, session_id, **kwargs):
            pass
        def get_tool_schemas(self):
            return []

    assert BaseOnly().read_memory_notes(str(tmp_path)) == []

    home = tmp_path / "broken"
    memories = home / "memories"
    memories.mkdir(parents=True)
    (memories / "MEMORY.md").write_text("Survives broken provider\n", encoding="utf-8")
    (home / "config.yaml").write_text(
        yaml.safe_dump({"memory": {"provider": "boomprov"}}),
        encoding="utf-8",
    )
    _install_provider(
        home,
        "boomprov",
        """
from agent.memory_provider import MemoryProvider

class BoomProv(MemoryProvider):
    @property
    def name(self):
        return "boomprov"
    def is_available(self):
        return True
    def initialize(self, session_id, **kwargs):
        pass
    def get_tool_schemas(self):
        return []
    def read_memory_notes(self, hermes_home):
        raise RuntimeError("boom")

def register(ctx):
    ctx.register_memory_provider(BoomProv())
""",
    )

    result = read_profile_memory_notes(home)

    assert result["provider"] == "boomprov"
    assert result["memory"] == ["Survives broken provider"]
    assert [sec["id"] for sec in result["sections"]] == ["memory"]
