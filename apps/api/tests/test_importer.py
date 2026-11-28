import json
import zipfile

from app.importer import ImportValidationError, memory_candidates, read_chatgpt_zip
from app.importer import ParsedMessage


def make_zip(path, payload):
    with zipfile.ZipFile(path, "w", compression=zipfile.ZIP_DEFLATED) as archive:
        archive.writestr("conversations.json", json.dumps(payload))


def test_reads_chatgpt_mapping_and_extracts_text(tmp_path):
    payload = [
        {
            "id": "conversation-1",
            "title": "Project preferences",
            "create_time": 100,
            "mapping": {
                "root": {"message": None},
                "m1": {"message": {"id": "m1", "author": {"role": "user"}, "create_time": 101, "content": {"parts": ["from now on keep this project local-first"]}}},
                "m2": {"message": {"id": "m2", "author": {"role": "assistant"}, "create_time": 102, "content": {"parts": ["Understood."]}}},
            },
        }
    ]
    path = tmp_path / "export.zip"
    make_zip(path, payload)
    parsed = read_chatgpt_zip(path)
    assert parsed.sha256
    assert len(parsed.conversations) == 1
    assert [message.role for message in parsed.conversations[0].messages] == ["user", "assistant"]
    assert parsed.conversations[0].messages[0].content == "from now on keep this project local-first"


def test_rejects_zip_without_conversations(tmp_path):
    path = tmp_path / "wrong.zip"
    with zipfile.ZipFile(path, "w") as archive:
        archive.writestr("readme.txt", "not an export")
    try:
        read_chatgpt_zip(path)
        assert False, "Expected ImportValidationError"
    except ImportValidationError as error:
        assert "conversations.json" in str(error)


def test_memory_candidates_skip_credentials_and_only_user_role():
    safe = ParsedMessage("m1", "user", "From now on, use lowercase in my drafts.", None, 0)
    secret = ParsedMessage("m2", "user", "Remember that my API key is abc123 and keep it safe.", None, 0)
    assistant = ParsedMessage("m3", "assistant", "I prefer concise answers.", None, 0)
    assert memory_candidates(safe) == ["From now on, use lowercase in my drafts."]
    assert memory_candidates(secret) == []
    assert memory_candidates(assistant) == []


def test_skips_hidden_assistant_analysis_and_tool_messages(tmp_path):
    payload = [
        {
            "id": "conversation-hidden",
            "title": "Visible transcript only",
            "mapping": {
                "m1": {"message": {"id": "m1", "author": {"role": "assistant"}, "metadata": {"message_type": "analysis"}, "content": {"parts": ["internal reasoning should not be indexed"]}}},
                "m2": {"message": {"id": "m2", "author": {"role": "assistant"}, "recipient": "to=python", "content": {"parts": ["print('internal tool call')"]}}},
                "m3": {"message": {"id": "m3", "author": {"role": "assistant"}, "metadata": {"message_type": "final"}, "content": {"parts": ["This is the visible answer."]}}},
                "m4": {"message": {"id": "m4", "author": {"role": "user"}, "content": {"parts": ["This is the user prompt."]}}},
            },
        }
    ]
    path = tmp_path / "visible-only.zip"
    make_zip(path, payload)
    parsed = read_chatgpt_zip(path)
    messages = parsed.conversations[0].messages
    assert [message.content for message in messages] == [
        "This is the visible answer.",
        "This is the user prompt.",
    ]
