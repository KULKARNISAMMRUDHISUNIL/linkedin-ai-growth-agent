from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any, Dict, List, Optional

from PIL import Image, ImageStat
from sqlalchemy.orm import Session

from app.core.config import UPLOAD_DIR, get_settings
from app.models.entities import (
    AIInteractionHistory,
    ContentIdea,
    HistoricalComment,
    HistoricalPost,
    KnowledgeBaseEntry,
    NetworkRelationship,
    WritingPersonality,
)
from app.services.embedding_service import top_k_similar


def _strip_cliches(text: str, avoided: List[str]) -> str:
    cleaned = text
    for phrase in avoided:
        if not phrase:
            continue
        pattern = re.compile(re.escape(phrase), re.IGNORECASE)
        cleaned = pattern.sub("", cleaned)
    cleaned = re.sub(r"[ \t]{2,}", " ", cleaned)
    cleaned = re.sub(r"\n{3,}", "\n\n", cleaned)
    return cleaned.strip()


def _resolve_upload_paths(media_urls: List[str]) -> List[Path]:
    paths: List[Path] = []
    for url in media_urls:
        name = Path(url).name
        candidate = UPLOAD_DIR / name
        if candidate.exists() and candidate.is_file():
            paths.append(candidate)
    return paths


def analyze_uploaded_images(
    db: Session,
    user_id: int,
    media_urls: List[str],
    user_topic: str = "",
) -> Dict[str, Any]:
    """Analyze uploaded photos with Gemini Vision (when available) or strict local image inspection.

    Never invents event names, awards, people, dates, or technical results.
    """
    paths = _resolve_upload_paths(media_urls)
    if not paths:
        return {
            "images_analyzed": 0,
            "visual_observations": [],
            "storytelling_angles": [],
            "clarifying_questions": [],
            "engine": "none",
        }

    local_summaries: List[Dict[str, Any]] = []
    for p in paths:
        with Image.open(p) as img:
            w, h = img.size
            fmt = img.format or "IMAGE"
            rgb = img.convert("RGB").resize((64, 64))
            stat = ImageStat.Stat(rgb)
            brightness = round(sum(stat.mean) / 3.0, 1)
            orientation = "landscape" if w > h * 1.1 else ("portrait" if h > w * 1.1 else "square")
            local_summaries.append(
                {
                    "filename": p.name,
                    "dimensions": f"{w}x{h}",
                    "format": fmt,
                    "orientation": orientation,
                    "lighting": "bright/well-lit" if brightness > 125 else "indoor/moody",
                }
            )

    settings = get_settings()
    if settings.gemini_api_key:
        try:
            from google import genai
            from google.genai import types

            client = genai.Client(api_key=settings.gemini_api_key)
            parts: List[Any] = [
                (
                    "You are analyzing photo(s) uploaded for a LinkedIn post. "
                    "STRICT GROUNDING RULE: Describe ONLY what is visually observable (setting, objects, screen/hardware/whiteboard/group composition, mood). "
                    "NEVER invent event names, dates, organization names, award titles, people's names, or technical benchmarks that are not explicitly legible in the image or stated by the user. "
                    f"User's topic note: '{user_topic or 'Not provided yet'}'.\n"
                    "Return strict JSON with keys: visual_observations (list of strings), "
                    "detected_setting (string), storytelling_angles (list of 3 short strings), "
                    "clarifying_questions (list of 2-3 concise questions asking for any missing event/project/people context)."
                )
            ]
            for p in paths[:4]:
                mime = "image/png" if p.suffix.lower() == ".png" else "image/jpeg"
                parts.append(types.Part.from_bytes(data=p.read_bytes(), mime_type=mime))

            resp = client.models.generate_content(model=settings.gemini_model, contents=parts)
            raw = (resp.text or "").strip()
            match = re.search(r"\{.*\}", raw, re.DOTALL)
            if match:
                parsed = json.loads(match.group(0))
                db.add(
                    AIInteractionHistory(
                        user_id=user_id,
                        interaction_type="vision_analysis",
                        prompt_summary=f"Analyzed {len(paths)} photo(s) for topic '{user_topic}'",
                        response_summary=json.dumps(parsed)[:400],
                        model_used=settings.gemini_model,
                        tokens_estimate=350,
                    )
                )
                db.commit()
                return {
                    "images_analyzed": len(paths),
                    "metadata": local_summaries,
                    "detected_setting": parsed.get("detected_setting", "Visual scene captured"),
                    "visual_observations": parsed.get("visual_observations", []),
                    "storytelling_angles": parsed.get("storytelling_angles", []),
                    "clarifying_questions": parsed.get("clarifying_questions", []),
                    "engine": settings.gemini_model,
                }
        except Exception:
            pass

    # Strict non-hallucinating local fallback when GEMINI_API_KEY is not configured
    observations = [
        f"Uploaded {len(paths)} photo(s): "
        + ", ".join(f"{s['orientation']} {s['format']} ({s['dimensions']}, {s['lighting']})" for s in local_summaries)
        + "."
    ]
    questions = []
    if not user_topic.strip():
        questions.append("What is happening in this photo (event, project demo, team moment, or certificate)?")
    questions.extend(
        [
            "What was your specific role or key takeaway from this moment?",
            "Are there collaborators, organizers, or tools you want mentioned accurately?",
        ]
    )
    return {
        "images_analyzed": len(paths),
        "metadata": local_summaries,
        "detected_setting": "Local image inspection (configure GEMINI_API_KEY for full multimodal vision)",
        "visual_observations": observations,
        "storytelling_angles": [
            "Behind-the-scenes reflection on what led up to this moment",
            "One concrete technical or personal lesson captured here",
            "Gratitude + honest takeaway for builders following a similar path",
        ],
        "clarifying_questions": questions[:3],
        "engine": "local-image-inspector",
    }


def _retrieve_context(db: Session, user_id: int, topic: str) -> Dict[str, Any]:
    personality = db.query(WritingPersonality).filter(WritingPersonality.user_id == user_id).first()
    posts = db.query(HistoricalPost).filter(HistoricalPost.user_id == user_id).all()
    kb_entries = db.query(KnowledgeBaseEntry).filter(KnowledgeBaseEntry.user_id == user_id).all()

    similar_posts = top_k_similar(
        topic,
        [(p, p.embedding_json, f"{p.topic} {p.content}") for p in posts],
        k=3,
    )
    relevant_kb = top_k_similar(
        topic,
        [(k, None, f"{k.entry_type} {k.title} {k.organization} {k.description} {' '.join(k.tags or [])}") for k in kb_entries],
        k=3,
    )
    return {
        "personality": personality,
        "similar_posts": similar_posts,
        "relevant_kb": relevant_kb,
    }


def _derive_hashtags(topic: str, personality: Optional[WritingPersonality]) -> List[str]:
    text = topic.lower()
    mapping = [
        (("ai", "llm", "agent", "gemini", "ml", "rag"), "#ArtificialIntelligence"),
        (("react", "web", "frontend", "typescript", "vite"), "#WebDevelopment"),
        (("python", "fastapi", "backend", "api", "system"), "#SoftwareEngineering"),
        (("robot", "embedded", "hardware", "ros", "iot"), "#Robotics"),
        (("ux", "ui", "design", "product"), "#ProductDesign"),
        (("hackathon", "competition", "award", "win"), "#BuildInPublic"),
        (("intern", "career", "learn"), "#EngineeringJourney"),
    ]
    tags: List[str] = []
    for keywords, tag in mapping:
        if any(k in text for k in keywords) and tag not in tags:
            tags.append(tag)
    for interest in (personality.topics_of_interest if personality else []) or []:
        clean = "#" + re.sub(r"[^A-Za-z0-9]", "", interest.title())
        if len(clean) > 2 and clean not in tags:
            tags.append(clean)
        if len(tags) >= 4:
            break
    if not tags:
        tags = ["#SoftwareEngineering", "#LearningInPublic", "#Tech"]
    return tags[:4]


def _build_local_approaches(
    topic: str,
    context_notes: str,
    personality: Optional[WritingPersonality],
    kb_items: List[KnowledgeBaseEntry],
    vision_summary: Optional[Dict[str, Any]],
) -> List[Dict[str, Any]]:
    tags = _derive_hashtags(topic, personality)
    tag_line = " ".join(tags)
    kb_ref = ""
    if kb_items:
        kb_ref = f"Connecting this back to my work on {kb_items[0].title}" + (
            f" ({kb_items[0].outcomes})" if kb_items[0].outcomes else ""
        ) + ", "

    user_detail = context_notes.strip()
    detail_block = (
        user_detail
        if user_detail
        else f"Spending focused time on {topic.strip()} forced me to look past surface-level tutorials and test how things hold up under real constraints."
    )

    photo_note = ""
    if vision_summary and vision_summary.get("images_analyzed", 0) > 0:
        obs = vision_summary.get("visual_observations") or []
        if obs and "Local image inspection" not in (vision_summary.get("detected_setting") or ""):
            photo_note = f"\n\nSnapshots from the moment: {obs[0]}"

    avoided = (personality.avoided_expressions if personality else None) or []

    approaches = [
        {
            "approach": "professional",
            "label": "Professional & Insightful",
            "hook": f"Most conversations around {topic} skip the part where things actually break in practice.",
            "body": (
                f"{detail_block}\n\n"
                f"{kb_ref}what stood out most was how much clarity comes from shipping small, verifiable iterations instead of over-engineering upfront.{photo_note}\n\n"
                "Three things I am taking forward:\n"
                "1. Ground every decision in measurable feedback rather than assumptions.\n"
                "2. Keep the feedback loop short enough to spot friction early.\n"
                "3. Document the trade-offs while the context is still fresh."
            ),
            "cta": "If you have worked on something similar recently, what trade-off surprised you the most?",
            "hashtags": tags,
        },
        {
            "approach": "storytelling",
            "label": "Personal Storytelling",
            "hook": f"A quick note from working through {topic} this week — it did not go smoothly at first.",
            "body": (
                f"{detail_block}\n\n"
                f"{kb_ref}the turning point wasn't a sudden breakthrough; it was stepping back, questioning my initial assumption, and simplifying the path forward.{photo_note}\n\n"
                "That shift saved hours and reminded me why hands-on iteration always beats reading ten more threads."
            ),
            "cta": "Have you had a moment like that lately where simplifying unlocked everything?",
            "hashtags": tags,
        },
        {
            "approach": "creative",
            "label": "Creative & Engaging",
            "hook": f"Unpopular opinion after diving deep into {topic}: the boring fundamentals still win.",
            "body": (
                f"{detail_block}\n\n"
                f"{kb_ref}everyone chases the flashy layer, yet the real leverage came from getting the unglamorous details right first.{photo_note}\n\n"
                "Small, repeatable habits compound faster than one-off sprints."
            ),
            "cta": "What is one 'boring' habit in your workflow that quietly pays off every week?",
            "hashtags": tags,
        },
    ]

    for item in approaches:
        raw_full = f"{item['hook']}\n\n{item['body']}\n\n{item['cta']}\n\n{tag_line}"
        item["full_content"] = _strip_cliches(raw_full, avoided)
    return approaches


def generate_post_approaches(
    db: Session,
    user_id: int,
    topic: str,
    context_notes: str = "",
    media_urls: Optional[List[str]] = None,
    vision_summary: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    ctx = _retrieve_context(db, user_id, topic)
    personality: Optional[WritingPersonality] = ctx["personality"]
    similar_posts: List[HistoricalPost] = ctx["similar_posts"]
    relevant_kb: List[KnowledgeBaseEntry] = ctx["relevant_kb"]

    follow_up_questions: List[str] = []
    if len(topic.split()) < 5 and not context_notes.strip():
        follow_up_questions = [
            "What is one concrete detail, challenge, or outcome from this experience?",
            "Who else was involved or what tool/concept stood out most?",
        ]

    settings = get_settings()
    avoided = (personality.avoided_expressions if personality else None) or []

    if settings.gemini_api_key:
        try:
            from google import genai

            client = genai.Client(api_key=settings.gemini_api_key)
            style_block = (
                f"Tone: {personality.preferred_tone}\n"
                f"Writing personality: {personality.writing_personality}\n"
                f"Typical target length: ~{personality.avg_post_length} words\n"
                f"Emoji rule: {personality.emoji_usage}\n"
                f"Hashtag rule: {personality.hashtag_style}\n"
                f"Preferred expressions: {', '.join(personality.common_expressions or [])}\n"
                f"NEVER use these clichés: {', '.join(avoided)}\n"
                if personality
                else "Write in a natural, grounded, anti-cliché first-person engineering voice."
            )
            examples_block = "\n---\n".join(p.content[:450] for p in similar_posts) or "No past posts yet."
            kb_block = "\n".join(
                f"- [{k.entry_type}] {k.title} ({k.organization}): {k.description} | Outcomes: {k.outcomes}"
                for k in relevant_kb
            ) or "No matching Knowledge Base entries."
            vision_block = json.dumps(vision_summary or {}, ensure_ascii=False)

            prompt = (
                "You are a ghostwriter matching the user's exact LinkedIn voice. "
                "CRITICAL RULES:\n"
                "1. Never sound like generic AI LinkedIn fluff. No banned clichés.\n"
                "2. Never invent event names, dates, awards, people, or metrics not provided in Topic, Context Notes, KB, or Vision Observations.\n"
                "3. Return strict JSON with keys: follow_up_questions (list of 0-2 strings only if critical context is missing), "
                "approaches (list of 3 objects for 'professional', 'storytelling', 'creative', each having keys: "
                "approach, label, hook, body, cta, hashtags (list of 2-4 hashtags), full_content).\n\n"
                f"STYLE PROFILE:\n{style_block}\n\n"
                f"PAST POST EXAMPLES IN USER VOICE:\n{examples_block}\n\n"
                f"VERIFIED KNOWLEDGE BASE:\n{kb_block}\n\n"
                f"PHOTO ANALYSIS (strictly visual facts):\n{vision_block}\n\n"
                f"TOPIC: {topic}\n"
                f"USER CONTEXT NOTES: {context_notes or 'None provided yet'}"
            )
            resp = client.models.generate_content(model=settings.gemini_model, contents=prompt)
            raw = (resp.text or "").strip()
            match = re.search(r"\{.*\}", raw, re.DOTALL)
            if match:
                parsed = json.loads(match.group(0))
                approaches = parsed.get("approaches") or []
                if len(approaches) == 3:
                    for item in approaches:
                        item["full_content"] = _strip_cliches(item.get("full_content", ""), avoided)
                    db.add(
                        AIInteractionHistory(
                            user_id=user_id,
                            interaction_type="post_generation",
                            prompt_summary=f"Topic: {topic[:160]}",
                            response_summary=approaches[0].get("hook", "")[:240],
                            model_used=settings.gemini_model,
                            tokens_estimate=len(prompt) // 4,
                        )
                    )
                    db.commit()
                    return {
                        "follow_up_questions": parsed.get("follow_up_questions", follow_up_questions),
                        "approaches": approaches,
                        "kb_grounded": [{"id": k.id, "title": k.title, "entry_type": k.entry_type} for k in relevant_kb],
                        "style_matched": bool(personality),
                        "engine": settings.gemini_model,
                    }
        except Exception:
            pass

    approaches = _build_local_approaches(
        topic=topic,
        context_notes=context_notes,
        personality=personality,
        kb_items=relevant_kb,
        vision_summary=vision_summary,
    )
    db.add(
        AIInteractionHistory(
            user_id=user_id,
            interaction_type="post_generation",
            prompt_summary=f"Topic: {topic[:160]}",
            response_summary=approaches[0]["hook"][:240],
            model_used="local-style-engine",
            tokens_estimate=200,
        )
    )
    db.commit()
    return {
        "follow_up_questions": follow_up_questions,
        "approaches": approaches,
        "kb_grounded": [{"id": k.id, "title": k.title, "entry_type": k.entry_type} for k in relevant_kb],
        "style_matched": bool(personality),
        "engine": "local-style-engine",
    }


def refine_post_content(
    db: Session,
    user_id: int,
    content: str,
    action: str,
    target_tone: str = "",
    instruction: str = "",
) -> Dict[str, Any]:
    personality = db.query(WritingPersonality).filter(WritingPersonality.user_id == user_id).first()
    avoided = (personality.avoided_expressions if personality else None) or []
    settings = get_settings()

    if settings.gemini_api_key:
        try:
            from google import genai

            client = genai.Client(api_key=settings.gemini_api_key)
            prompt = (
                f"Rewrite this LinkedIn draft according to action='{action}', target_tone='{target_tone}', "
                f"instruction='{instruction}'. Keep the user's authentic voice ({personality.preferred_tone if personality else 'natural'}) "
                f"and NEVER use: {', '.join(avoided)}. Return ONLY the revised post text.\n\nDRAFT:\n{content}"
            )
            resp = client.models.generate_content(model=settings.gemini_model, contents=prompt)
            revised = _strip_cliches((resp.text or "").strip(), avoided)
            if revised:
                return {"content": revised, "engine": settings.gemini_model}
        except Exception:
            pass

    # Deterministic local refinement fallback
    lines = [ln.strip() for ln in content.strip().splitlines() if ln.strip()]
    tags = [ln for ln in lines if ln.startswith("#") or all(tok.startswith("#") for tok in ln.split())]
    body_lines = [ln for ln in lines if ln not in tags]

    if action == "shorten":
        kept = body_lines[: max(3, len(body_lines) // 2)]
        revised = "\n\n".join(kept) + ("\n\n" + " ".join(tags) if tags else "")
    elif action == "expand":
        addition = "Looking closer at the trade-offs, the key was testing small assumptions early rather than polishing the surface."
        revised = "\n\n".join(body_lines + [addition]) + ("\n\n" + " ".join(tags) if tags else "")
    elif action == "tone_shift":
        prefix = {
            "technical": "Breaking down the implementation details:",
            "reflective": "Looking back honestly on what changed my perspective:",
            "enthusiastic": "One thing that genuinely energized me while building this:",
            "crisp": "The short version:",
        }.get(target_tone.lower(), "Here is the core takeaway:")
        revised = f"{prefix}\n\n" + "\n\n".join(body_lines) + ("\n\n" + " ".join(tags) if tags else "")
    else:
        # regenerate / custom instruction
        if len(body_lines) > 2:
            body_lines[0], body_lines[1] = body_lines[1], body_lines[0]
        revised = "\n\n".join(body_lines) + ("\n\n" + " ".join(tags) if tags else "")

    return {"content": _strip_cliches(revised, avoided), "engine": "local-style-engine"}


def generate_contextual_comment(
    db: Session,
    user_id: int,
    person_name: str,
    post_content: str,
    category: str,
    existing_comments: Optional[List[str]] = None,
) -> str:
    personality = db.query(WritingPersonality).filter(WritingPersonality.user_id == user_id).first()
    past_comments = db.query(HistoricalComment).filter(HistoricalComment.user_id == user_id).all()
    similar_comments = top_k_similar(
        post_content,
        [(c, c.embedding_json, c.comment_text) for c in past_comments],
        k=3,
    )
    settings = get_settings()
    avoided = (personality.avoided_expressions if personality else None) or []

    if settings.gemini_api_key:
        try:
            from google import genai

            client = genai.Client(api_key=settings.gemini_api_key)
            examples = "\n".join(f"- {c.comment_text}" for c in similar_comments) or "- Specific, thoughtful, concise"
            prompt = (
                f"Write a natural LinkedIn comment as the user in response to {person_name}'s post.\n"
                f"Category: {category}.\n"
                f"User commenting style: {json.dumps(personality.commenting_personality if personality else {})}\n"
                f"Sample past comments by user:\n{examples}\n"
                "Rules: Reference one concrete idea in the post. Add a meaningful thought or sharp question. "
                "Do NOT write generic praise ('Great post!'), avoid repetitive thank-yous, max 1 emoji (or 0), "
                f"and NEVER duplicate these existing comments: {existing_comments or []}.\n\n"
                f"POST:\n{post_content[:1200]}"
            )
            resp = client.models.generate_content(model=settings.gemini_model, contents=prompt)
            text = _strip_cliches((resp.text or "").strip().strip('"'), avoided)
            if text:
                return text
        except Exception:
            pass

    first_name = person_name.split()[0] if person_name else "there"
    snippet_words = [w for w in re.findall(r"[A-Za-z0-9-]+", post_content) if len(w) > 4][:4]
    topic_hint = " ".join(snippet_words[:3]).lower() if snippet_words else "this workflow"

    if category == "mention":
        return (
            f"Appreciate the shoutout, {first_name} — the part around {topic_hint} took real back-and-forth to get right, "
            "and seeing it hold up in practice made the debugging worth it."
        )
    if category == "frequent_connection":
        return (
            f"Spot-on point about {topic_hint}, {first_name}. In my recent builds, tightening that exact feedback loop "
            "made a bigger difference than tweaking the model itself. Curious how you're measuring it over time?"
        )
    return (
        f"Interesting breakdown on {topic_hint}. The trade-off between reliability and iteration speed is where most teams "
        "feel the friction first — curious what constraint forced this design choice."
    )


def generate_content_ideas(db: Session, user_id: int) -> List[ContentIdea]:
    personality = db.query(WritingPersonality).filter(WritingPersonality.user_id == user_id).first()
    kb = db.query(KnowledgeBaseEntry).filter(KnowledgeBaseEntry.user_id == user_id).all()
    posts = db.query(HistoricalPost).filter(HistoricalPost.user_id == user_id).order_by(HistoricalPost.posted_at.desc()).all()
    relationships = db.query(NetworkRelationship).filter(NetworkRelationship.user_id == user_id).all()

    recent_topics = {p.topic.lower() for p in posts[:6]}
    kb_summary = ", ".join(f"{k.title} ({k.entry_type})" for k in kb[:5]) or "AI projects & engineering"
    network_themes = ", ".join(
        cat for r in relationships[:4] for cat in (r.content_categories or [])
    ) or "AI agents, systems design"

    settings = get_settings()
    ideas_payload: List[Dict[str, Any]] = []

    if settings.gemini_api_key:
        try:
            from google import genai

            client = genai.Client(api_key=settings.gemini_api_key)
            prompt = (
                "Generate 6 high-signal LinkedIn post ideas personalized for this user. "
                "Cover diverse categories (technical_learning, storytelling, project_breakdown, career, event_reflection, industry_insight, poll). "
                "Include 1-2 credible reading links (official docs, engineering blogs, arxiv/ACM/web.dev/Google AI blog). "
                "Return strict JSON list of objects with keys: topic, category, why_relevant, suggested_hook, storytelling_angle, "
                "reading_links (list of {title, url, source}).\n\n"
                f"User interests: {personality.topics_of_interest if personality else []}\n"
                f"Recent posts already covered (avoid repeating): {list(recent_topics)}\n"
                f"Knowledge Base: {kb_summary}\n"
                f"Network discussions: {network_themes}"
            )
            resp = client.models.generate_content(model=settings.gemini_model, contents=prompt)
            raw = (resp.text or "").strip()
            match = re.search(r"\[.*\]", raw, re.DOTALL)
            if match:
                parsed = json.loads(match.group(0))
                if isinstance(parsed, list) and parsed:
                    ideas_payload = parsed[:6]
        except Exception:
            ideas_payload = []

    if not ideas_payload:
        kb_proj = next((k for k in kb if k.entry_type == "project"), None)
        proj_name = kb_proj.title if kb_proj else "your latest AI workflow"
        ideas_payload = [
            {
                "topic": f"Architecture trade-offs behind {proj_name}",
                "category": "project_breakdown",
                "why_relevant": "Your project breakdown posts earn higher comment depth than brief status updates, and this draws directly from your Knowledge Base.",
                "suggested_hook": f"When we started building {proj_name}, our cleanest architecture diagram failed on day two.",
                "storytelling_angle": "Walk through one concrete bottleneck, the naive fix that failed, and the simpler design that shipped.",
                "reading_links": [
                    {"title": "Building Effective Agents — Engineering Patterns", "url": "https://www.anthropic.com/research/building-effective-agents", "source": "Engineering Research"},
                    {"title": "Gemini API Documentation & Structured Outputs", "url": "https://ai.google.dev/gemini-api/docs", "source": "Google AI for Developers"},
                ],
            },
            {
                "topic": "Why retrieval quality beats prompt tweaking in personal AI assistants",
                "category": "technical_learning",
                "why_relevant": "Aligns with your AI & software focus and introduces a fresh technical angle not covered in your last 5 posts.",
                "suggested_hook": "I spent two hours tuning a prompt before realizing the retriever was feeding it the wrong three paragraphs.",
                "storytelling_angle": "Contrast prompt-first debugging with retrieval evaluation using a real example.",
                "reading_links": [
                    {"title": "Embeddings & Vector Retrieval Guide", "url": "https://ai.google.dev/gemini-api/docs/embeddings", "source": "Google AI Docs"},
                ],
            },
            {
                "topic": "What mentoring juniors during a weekend build taught me about clarity",
                "category": "storytelling",
                "why_relevant": "Balances your technical deep dives with human leadership storytelling.",
                "suggested_hook": "Explaining a bug to someone seeing the codebase for the first time exposes every shortcut you hid from yourself.",
                "storytelling_angle": "Share a 3-minute debugging conversation that revealed a systemic simplification.",
                "reading_links": [
                    {"title": "Writing Good Design Docs", "url": "https://industrialempathy.com/posts/design-docs-at-google/", "source": "Industrial Empathy"},
                ],
            },
            {
                "topic": "Human-in-the-loop vs full autonomy for social/productivity agents",
                "category": "poll",
                "why_relevant": "Poll + short framing invites practitioners in your network to debate real trust boundaries.",
                "suggested_hook": "Where do you draw the line for AI agents acting in public on your behalf?",
                "storytelling_angle": "Frame 3 concrete autonomy tiers (Suggest, Approval Queue, Low-Risk Auto) and ask where peers trust agents today.",
                "reading_links": [
                    {"title": "Human-Centered AI Design Patterns", "url": "https://pair.withgoogle.com/guidebook/", "source": "Google PAIR"},
                ],
            },
            {
                "topic": "Latency budgets in modern web + FastAPI AI apps",
                "category": "industry_insight",
                "why_relevant": "Connects your Web + Python stack with active discussions among engineers in your network.",
                "suggested_hook": "Users forgive a 1-second AI generation step; they rarely forgive a sluggish UI shell around it.",
                "storytelling_angle": "Explain how optimistic UI, streaming/async jobs, and clean caching keep AI products crisp.",
                "reading_links": [
                    {"title": "Optimize Interaction to Next Paint (INP)", "url": "https://web.dev/articles/inp", "source": "web.dev"},
                ],
            },
        ]

    created: List[ContentIdea] = []
    for item in ideas_payload:
        idea = ContentIdea(
            user_id=user_id,
            topic=item.get("topic", "Engineering Lesson"),
            category=item.get("category", "technical_learning"),
            why_relevant=item.get("why_relevant", ""),
            suggested_hook=item.get("suggested_hook", ""),
            storytelling_angle=item.get("storytelling_angle", ""),
            reading_links=item.get("reading_links", []),
            status="active",
        )
        db.add(idea)
        created.append(idea)
    db.commit()
    for c in created:
        db.refresh(c)
    return created
