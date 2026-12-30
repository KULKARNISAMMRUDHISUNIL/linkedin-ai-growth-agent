from __future__ import annotations

import csv
import io
import zipfile
from datetime import datetime, timezone
from typing import Dict

from sqlalchemy.orm import Session

from app.models.entities import HistoricalComment, HistoricalPost, NetworkRelationship
from app.services.embedding_service import embed_text
from app.services.personality_service import analyze_and_update_personality


def _parse_date(raw: str) -> datetime:
    for fmt in ("%Y-%m-%d %H:%M:%S", "%Y-%m-%d", "%d %b %Y", "%m/%d/%Y"):
        try:
            return datetime.strptime(raw.strip(), fmt).replace(tzinfo=timezone.utc)
        except Exception:
            continue
    return datetime.now(timezone.utc)


def _import_shares_csv(db: Session, user_id: int, text: str) -> int:
    reader = csv.DictReader(io.StringIO(text))
    count = 0
    for row in reader:
        content = (
            row.get("ShareCommentary")
            or row.get("Commentary")
            or row.get("Content")
            or row.get("text")
            or ""
        ).strip()
        if not content:
            continue
        date_str = row.get("Date") or row.get("CreatedDate") or row.get("PostedAt") or ""
        share_link = row.get("ShareLink") or row.get("Url") or ""
        db.add(
            HistoricalPost(
                user_id=user_id,
                linkedin_post_urn=share_link,
                content=content,
                topic=row.get("Topic") or "LinkedIn Post",
                content_format="image" if row.get("MediaUrl") else "text",
                posted_at=_parse_date(date_str) if date_str else datetime.now(timezone.utc),
                source="import",
                embedding_json=embed_text(content),
            )
        )
        count += 1
    return count


def _import_comments_csv(db: Session, user_id: int, text: str) -> int:
    reader = csv.DictReader(io.StringIO(text))
    count = 0
    for row in reader:
        comment = (row.get("Message") or row.get("Comment") or row.get("comment_text") or "").strip()
        if not comment:
            continue
        date_str = row.get("Date") or ""
        db.add(
            HistoricalComment(
                user_id=user_id,
                target_author=row.get("Author") or "LinkedIn Member",
                target_post_excerpt=row.get("Link") or "",
                comment_text=comment,
                context_type="technical",
                commented_at=_parse_date(date_str) if date_str else datetime.now(timezone.utc),
                source="import",
                embedding_json=embed_text(comment),
            )
        )
        count += 1
    return count


def _import_connections_csv(db: Session, user_id: int, text: str) -> int:
    lines = text.splitlines()
    # LinkedIn Connections.csv often starts with 3 note lines before the header
    header_idx = 0
    for idx, ln in enumerate(lines[:10]):
        if "First Name" in ln and "Last Name" in ln:
            header_idx = idx
            break
    reader = csv.DictReader(io.StringIO("\n".join(lines[header_idx:])))
    count = 0
    for row in reader:
        first = (row.get("First Name") or "").strip()
        last = (row.get("Last Name") or "").strip()
        full = f"{first} {last}".strip()
        if not full:
            continue
        db.add(
            NetworkRelationship(
                user_id=user_id,
                person_name=full,
                profile_url=(row.get("URL") or "").strip(),
                headline=(row.get("Position") or "").strip(),
                company=(row.get("Company") or "").strip(),
                relationship_strength=60.0,
                interactions_count=1,
                content_categories=[],
                notes=f"Connected on {row.get('Connected On', '')}".strip(),
            )
        )
        count += 1
    return count


def import_linkedin_archive(
    db: Session,
    user_id: int,
    filename: str,
    raw_bytes: bytes,
) -> Dict[str, int]:
    counts = {"posts": 0, "comments": 0, "connections": 0}
    lower_name = filename.lower()

    if lower_name.endswith(".zip"):
        with zipfile.ZipFile(io.BytesIO(raw_bytes)) as zf:
            for member in zf.namelist():
                base = member.lower().rsplit("/", 1)[-1]
                if not base.endswith(".csv"):
                    continue
                text = zf.read(member).decode("utf-8-sig", errors="replace")
                if base == "shares.csv":
                    counts["posts"] += _import_shares_csv(db, user_id, text)
                elif base == "comments.csv":
                    counts["comments"] += _import_comments_csv(db, user_id, text)
                elif base == "connections.csv":
                    counts["connections"] += _import_connections_csv(db, user_id, text)
    elif lower_name.endswith(".csv"):
        text = raw_bytes.decode("utf-8-sig", errors="replace")
        if "sharecommentary" in text[:400].lower() or "shares" in lower_name:
            counts["posts"] += _import_shares_csv(db, user_id, text)
        elif "message" in text[:400].lower() or "comments" in lower_name:
            counts["comments"] += _import_comments_csv(db, user_id, text)
        elif "first name" in text[:600].lower() or "connections" in lower_name:
            counts["connections"] += _import_connections_csv(db, user_id, text)
        else:
            counts["posts"] += _import_shares_csv(db, user_id, text)

    db.commit()
    if counts["posts"] > 0 or counts["comments"] > 0:
        analyze_and_update_personality(db, user_id)
    return counts
