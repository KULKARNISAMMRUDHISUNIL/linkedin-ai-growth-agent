from __future__ import annotations

import io
import os
import tempfile
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from PIL import Image

_test_db = (Path(tempfile.gettempdir()) / "test_linkedin_agent.db").as_posix()
os.environ["DATABASE_URL"] = f"sqlite:///{_test_db}"

from app.core.database import Base, engine  # noqa: E402
from app.main import app  # noqa: E402


@pytest.fixture(autouse=True)
def clean_db():
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    yield


def _register_headers(client: TestClient) -> dict:
    resp = client.post(
        "/api/v1/auth/register",
        json={
            "email": "user@example.com",
            "full_name": "Samruddhi Test",
            "password": "secure-password-123",
        },
    )
    assert resp.status_code == 201
    token = resp.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def test_clean_registration_zero_fake_data_and_csv_import():
    with TestClient(app) as client:
        headers = _register_headers(client)

        ov = client.get("/api/v1/overview", headers=headers)
        assert ov.status_code == 200
        body = ov.json()
        assert body["linkedin"]["connection_mode"] == "disconnected"
        assert body["kpis"]["total_posts_published"] == 0
        assert body["kpis"]["recent_impressions"] == 0
        assert body["notifications"] == []

        # Import real CSV Shares export
        csv_bytes = (
            "Date,ShareLink,ShareCommentary\n"
            "2026-12-01 10:00:00,https://www.linkedin.com/feed/update/1,Built a FastAPI worker with strict idempotency keys.\n"
            "2026-12-05 14:30:00,https://www.linkedin.com/feed/update/2,Testing retrieval quality saved hours of prompt tuning.\n"
        ).encode("utf-8")
        imp = client.post(
            "/api/v1/linkedin/import-archive",
            headers=headers,
            files={"file": ("Shares.csv", io.BytesIO(csv_bytes), "text/csv")},
        )
        assert imp.status_code == 200
        assert imp.json()["imported"]["posts"] == 2

        pers = client.get("/api/v1/personality", headers=headers)
        assert pers.status_code == 200
        assert pers.json()["samples_analyzed"] == 2


def test_content_generation_image_upload_and_refinement():
    with TestClient(app) as client:
        headers = _register_headers(client)

        buf = io.BytesIO()
        Image.new("RGB", (320, 200), color=(24, 90, 180)).save(buf, format="PNG")
        buf.seek(0)

        up = client.post(
            "/api/v1/uploads",
            headers=headers,
            files={"files": ("demo.png", buf, "image/png")},
        )
        assert up.status_code == 200
        media_urls = up.json()["media_urls"]

        gen = client.post(
            "/api/v1/posts/generate",
            headers=headers,
            json={
                "topic": "Built an edge vision pipeline for robotics",
                "context_notes": "Tested under warehouse lighting and cut inference jitter by 35%.",
                "media_urls": media_urls,
                "analyze_images": True,
            },
        )
        assert gen.status_code == 200
        gdata = gen.json()
        assert len(gdata["approaches"]) == 3
        assert gdata["vision_analysis"]["images_analyzed"] == 1

        ref = client.post(
            "/api/v1/posts/refine",
            headers=headers,
            json={"content": gdata["approaches"][0]["full_content"], "action": "shorten"},
        )
        assert ref.status_code == 200
        assert len(ref.json()["content"]) > 10


def test_publish_requires_real_oauth_and_emergency_stop_blocks_queue():
    with TestClient(app) as client:
        headers = _register_headers(client)

        # Publishing while disconnected must fail transparently (never fake success)
        pub = client.post(
            "/api/v1/posts/publish-now",
            headers=headers,
            json={"topic": "Test", "content": "Hello LinkedIn"},
        )
        assert pub.status_code == 400

        past_iso = (datetime.now(timezone.utc) - timedelta(minutes=2)).isoformat()
        sched = client.post(
            "/api/v1/calendar/schedule",
            headers=headers,
            json={
                "topic": "FastAPI async worker patterns",
                "content": "Keeping background workers idempotent prevents double posts on retries.",
                "scheduled_for_iso": past_iso,
                "timezone": "Asia/Kolkata",
                "require_final_approval": False,
                "is_approved": True,
                "idempotency_key": "unique-test-key-1",
            },
        )
        assert sched.status_code == 201

        dup = client.post(
            "/api/v1/calendar/schedule",
            headers=headers,
            json={
                "topic": "FastAPI async worker patterns",
                "content": "Duplicate attempt",
                "scheduled_for_iso": past_iso,
                "timezone": "Asia/Kolkata",
                "require_final_approval": False,
                "is_approved": True,
                "idempotency_key": "unique-test-key-1",
            },
        )
        assert dup.status_code == 201
        assert dup.json().get("duplicate_prevented") is True

        stop_resp = client.post(
            "/api/v1/settings/emergency-stop",
            headers=headers,
            json={"paused": True},
        )
        assert stop_resp.status_code == 200
        assert client.post("/api/v1/calendar/run-due", headers=headers).json()["processed"] == 0


def test_engagement_sensitivity_duplicate_guard_and_kb_analytics():
    with TestClient(app) as client:
        headers = _register_headers(client)

        sens = client.post(
            "/api/v1/engagement/queue",
            headers=headers,
            json={
                "category": "industry",
                "person_name": "Jordan Lee",
                "original_post_content": "Sharing thoughts on the recent election policy and layoffs across the sector.",
            },
        )
        assert sens.status_code == 201
        assert sens.json()["risk_level"] == "high"

        q = client.get("/api/v1/engagement/queue", headers=headers).json()["items"]
        target_id = q[0]["id"]
        bad = client.post(
            f"/api/v1/engagement/{target_id}/approve",
            headers=headers,
            json={"edited_comment": "Great post!"},
        )
        assert bad.status_code == 400

        # Manual handoff when LinkedIn comment API is restricted
        handoff = client.post(
            f"/api/v1/engagement/{target_id}/approve",
            headers=headers,
            json={"edited_comment": "Nuanced policy shifts here — curious how hiring teams are adapting."},
        )
        assert handoff.status_code == 200
        assert handoff.json()["execution_mode"] == "manual_handoff_required"

        kb_create = client.post(
            "/api/v1/kb",
            headers=headers,
            json={
                "entry_type": "certification",
                "title": "DeepLearning.AI Agentic Workflows",
                "organization": "DeepLearning.AI",
                "description": "Completed specialization on tool-using AI agents.",
                "outcomes": "Built production evaluation suite",
                "tags": ["AI", "Agents"],
            },
        )
        assert kb_create.status_code == 201
        kb_id = kb_create.json()["id"]
        assert client.delete(f"/api/v1/kb/{kb_id}", headers=headers).status_code == 200

        analytics = client.get("/api/v1/analytics", headers=headers)
        assert analytics.status_code == 200
        assert analytics.json()["summary"]["total_posts"] == 0
