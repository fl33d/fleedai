from __future__ import annotations

import hashlib
import json
import re
import zipfile
from dataclasses import dataclass
from pathlib import Path
from typing import Any

MAX_ARCHIVE_ENTRIES = 50_000
MAX_CONVERSATIONS_JSON = 512 * 1024 * 1024
MAX_TOTAL_UNCOMPRESSED = 1024 * 1024 * 1024

# Candidate generation is deliberately conservative. It only creates a review item;
# it never marks the item approved or sends it to a model.
PREFERENCE_MARKERS = re.compile(
    r"\b(remember that|from now on|going forward|i prefer|i use|my project|"
    r"the project is|the repo is|call it|don't call it|do not call it|"
    r"please don't|please do not|always|never)\b",
    re.IGNORECASE,
)
SENSITIVE_MARKERS = re.compile(
    r"\b(password|passphrase|api[ _-]?key|access[ _-]?token|secret|private key|"
    r"recovery code|credit card|bank account|medical diagnosis|medication|"
    r"mental health|self-harm|suicid|sexual orientation|sex life|ethnicity|race|"
    r"religious belief|religion|political affiliation|union membership|criminal history|"
    r"immigration status|home address|date of birth|phone number|email address)\b",
    re.IGNORECASE,
)


class ImportValidationError(ValueError):
    pass


@dataclass
class ParsedMessage:
    source_message_id: str
    role: str
    content: str
    created_epoch: float | None
    ordinal: int


@dataclass
class ParsedConversation:
    export_id: str
    title: str
    created_epoch: float | None
    updated_epoch: float | None
    messages: list[ParsedMessage]


@dataclass
class ParsedExport:
    conversations: list[ParsedConversation]
    sha256: str


def sha256_bytes(value: bytes) -> str:
    return hashlib.sha256(value).hexdigest()


def _timestamp(value: Any) -> float | None:
    try:
        return float(value) if value is not None else None
    except (TypeError, ValueError):
        return None


def _content_to_text(content: Any) -> str:
    if isinstance(content, str):
        return content.strip()
    if not isinstance(content, dict):
        return ""
    parts = content.get("parts")
    if isinstance(parts, list):
        output: list[str] = []
        for part in parts:
            if isinstance(part, str):
                output.append(part)
            elif isinstance(part, dict):
                text_value = part.get("text")
                if isinstance(text_value, str):
                    output.append(text_value)
        return "\n".join(piece for piece in output if piece).strip()
    text_value = content.get("text")
    return text_value.strip() if isinstance(text_value, str) else ""


def _extract_messages(conversation: dict[str, Any]) -> list[ParsedMessage]:
    mapping = conversation.get("mapping")
    if not isinstance(mapping, dict):
        # Some future/alternate export shapes may store messages as a list.
        raw_messages = conversation.get("messages")
        if not isinstance(raw_messages, list):
            return []
        mapping = {str(index): {"message": item} for index, item in enumerate(raw_messages)}

    extracted: list[tuple[float, int, ParsedMessage]] = []
    for index, (node_id, node) in enumerate(mapping.items()):
        if not isinstance(node, dict):
            continue
        message = node.get("message")
        if not isinstance(message, dict):
            continue
        author = message.get("author") or {}
        role = author.get("role", "unknown") if isinstance(author, dict) else "unknown"
        if not isinstance(role, str):
            role = "unknown"
        role = role.casefold()
        if role not in {"user", "assistant"}:
            continue

        # Exports may contain internal reasoning and tool-directed assistant messages.
        # Keep only messages intended to be visible in the conversation transcript.
        metadata = message.get("metadata") or {}
        if role == "assistant" and isinstance(metadata, dict):
            message_type = str(metadata.get("message_type") or metadata.get("channel") or "").casefold()
            hidden_types = {"analysis", "justify", "confidence", "delegate_summary", "notification", "juicepred"}
            if message_type in hidden_types or metadata.get("is_visually_hidden_from_conversation") is True:
                continue
        recipient = message.get("recipient")
        if role == "assistant" and isinstance(recipient, str) and recipient not in {"", "all"}:
            continue

        content = _content_to_text(message.get("content"))
        if not content:
            continue
        timestamp = _timestamp(message.get("create_time"))
        source_id = str(message.get("id") or node_id or f"message-{index}")
        item = ParsedMessage(source_id, role[:32], content, timestamp, index)
        extracted.append((timestamp if timestamp is not None else float("inf"), index, item))

    extracted.sort(key=lambda row: (row[0], row[1]))
    return [row[2] for row in extracted]


def read_chatgpt_zip(path: Path) -> ParsedExport:
    try:
        with zipfile.ZipFile(path) as archive:
            infos = archive.infolist()
            if len(infos) > MAX_ARCHIVE_ENTRIES:
                raise ImportValidationError("The ZIP contains too many entries to inspect safely.")
            total_uncompressed = sum(info.file_size for info in infos)
            if total_uncompressed > MAX_TOTAL_UNCOMPRESSED:
                raise ImportValidationError("The uncompressed ZIP contents exceed the 1 GiB safety limit.")
            candidates = [info for info in infos if Path(info.filename).name == "conversations.json"]
            if not candidates:
                raise ImportValidationError("No conversations.json file was found in this ZIP.")
            info = max(candidates, key=lambda entry: entry.file_size)
            if info.file_size > MAX_CONVERSATIONS_JSON:
                raise ImportValidationError("conversations.json is larger than the 512 MiB import limit.")
            if info.compress_size and info.file_size / info.compress_size > 500:
                raise ImportValidationError("The conversations file has an unsafe compression ratio.")
            with archive.open(info, "r") as source:
                payload = json.load(source)
    except ImportValidationError:
        raise
    except (zipfile.BadZipFile, OSError, json.JSONDecodeError, RuntimeError) as error:
        raise ImportValidationError(f"The ZIP could not be read: {error}") from error

    if not isinstance(payload, list):
        raise ImportValidationError("conversations.json must contain a JSON array.")

    conversations: list[ParsedConversation] = []
    for index, raw in enumerate(payload):
        if not isinstance(raw, dict):
            continue
        export_id = str(raw.get("id") or f"conversation-{index}")
        title = str(raw.get("title") or "Untitled conversation")[:2000]
        conversations.append(
            ParsedConversation(
                export_id=export_id,
                title=title,
                created_epoch=_timestamp(raw.get("create_time")),
                updated_epoch=_timestamp(raw.get("update_time")),
                messages=_extract_messages(raw),
            )
        )

    digest = hashlib.sha256()
    with path.open("rb") as archive_file:
        for chunk in iter(lambda: archive_file.read(1024 * 1024), b""):
            digest.update(chunk)
    return ParsedExport(conversations=conversations, sha256=digest.hexdigest())


def memory_candidates(message: ParsedMessage) -> list[str]:
    if message.role != "user" or SENSITIVE_MARKERS.search(message.content):
        return []
    candidates: list[str] = []
    # Sentence/line splitting keeps a review card focused rather than retaining a whole chat turn.
    segments = re.split(r"(?<=[.!?])\s+|\n+", message.content)
    for segment in segments:
        text = " ".join(segment.split()).strip(" -\t")
        if 20 <= len(text) <= 500 and PREFERENCE_MARKERS.search(text):
            candidates.append(text)
        if len(candidates) == 3:
            break
    return candidates


def memory_fingerprint(content: str) -> str:
    normalised = " ".join(content.casefold().split())
    return hashlib.sha256(normalised.encode("utf-8")).hexdigest()


def memory_title(content: str) -> str:
    words = content.split()
    title = " ".join(words[:9])
    return title[:237] + "…" if len(title) > 240 else title
