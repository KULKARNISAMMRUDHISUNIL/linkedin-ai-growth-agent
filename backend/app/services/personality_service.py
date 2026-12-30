from __future__ import annotations

import json
import re
from collections import Counter
from datetime import datetime, timezone
from typing import Any, Dict, List

from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models.entities import (
    AIInteractionHistory,
    HistoricalComment,
    HistoricalPost,
    NetworkRelationship,
    WritingPersonality,
)
from app.services.embedding_service import DEFAULT_CLICHES, embed_text

EMOJI_PATTERN = re.compile(
    "["
    "\U0001F300-\U0001FAFF"
    "\U00002700-\U000027BF"
    "\U00002600-\U000026FF"
    "]+",
    flags=re.UNICODE,
)

STOPWORDS = {
    "the", "and", "for", "that", "this", "with", "from", "have", "what", "when",
    "where", "which", "about", "into", "your", "their", "they", "them", "been",
    "were", "more", "some", "than", "then", "also", "just", "over", "after",
    "because", "while", "really", "very", "much", "make", "made", "still",
    "how", "why", "who", "you", "our", "out", "can", "not", "but", "are",
    "was", "had", "has", "will", "would", "could", "should", "one", "two",
}


def _extract_hooks(posts: List[HistoricalPost]) -> List[str]:
    hooks = []
    for p in posts[:10]:
        first_line = (p.content or "").strip().splitlines()[0].strip() if p.content else ""
        if first_line and len(first_line) <= 160:
            hooks.append(first_line)
    return hooks[:5]


def _detect_tone(posts: List[HistoricalPost]) -> str:
    joined = " ".join(p.content.lower() for p in posts)
    scores = {
        "technical": sum(joined.count(w) for w in ["architecture", "latency", "model", "api", "code", "system", "pipeline", "debug", "benchmark"]),
        "reflective": sum(joined.count(w) for w in ["learned", "mistake", "realized", "honestly", "looking back", "lesson", "taught me"]),
        "enthusiastic": sum(joined.count(w) for w in ["excited", "built", "shipped", "hackathon", "demo", "incredible", "loved"]),
        "friendly": sum(joined.count(w) for w in ["curious", "what do you", "thanks", "folks", "team", "grateful"]),
        "professional": sum(joined.count(w) for w in ["execution", "roadmap", "trade-off", "reliability", "production", "metrics"]),
    }
    ordered = [k for k, v in sorted(scores.items(), key=lambda kv: kv[1], reverse=True) if v > 0]
    if not ordered:
        return "Grounded, clear, and conversational"
    return ", ".join(ordered[:3]).capitalize()


def _extract_keywords(texts: List[str], top_n: int = 12) -> List[str]:
    counter: Counter[str] = Counter()
    for text in texts:
        for word in re.findall(r"[A-Za-z][A-Za-z0-9+#-]{2,}", text):
            lw = word.lower()
            if lw not in STOPWORDS and not lw.startswith("http"):
                counter[word if word.isupper() else lw] += 1
    return [w for w, _ in counter.most_common(top_n)]


def _analyze_stylometry(
    posts: List[HistoricalPost],
    comments: List[HistoricalComment],
    relationships: List[NetworkRelationship],
) -> Dict[str, Any]:
    post_texts = [p.content for p in posts if p.content]
    comment_texts = [c.comment_text for c in comments if c.comment_text]

    word_counts = [len(t.split()) for t in post_texts] or [140]
    avg_post_len = round(sum(word_counts) / len(word_counts))

    para_lengths: List[int] = []
    emoji_counts: List[int] = []
    hashtag_counts: List[int] = []
    question_posts = 0

    for text in post_texts:
        paras = [para.strip() for para in text.split("\n\n") if para.strip()]
        for para in paras:
            para_lengths.append(len(para.split()))
        emojis = EMOJI_PATTERN.findall(text)
        emoji_counts.append(sum(len(e) for e in emojis))
        tags = re.findall(r"#\w+", text)
        hashtag_counts.append(len(tags))
        if "?" in text:
            question_posts += 1

    avg_para_len = round(sum(para_lengths) / max(len(para_lengths), 1))
    avg_emojis = sum(emoji_counts) / max(len(emoji_counts), 1)
    avg_tags = sum(hashtag_counts) / max(len(hashtag_counts), 1)

    if avg_emojis < 0.4:
        emoji_usage = "none or rare (0-1 emoji max)"
    elif avg_emojis <= 2.2:
        emoji_usage = f"minimal & functional (~{avg_emojis:.1f} per post)"
    else:
        emoji_usage = f"expressive (~{avg_emojis:.1f} per post)"

    hashtag_style = (
        f"{round(avg_tags)} focused topic hashtags placed at the footer"
        if avg_tags >= 1
        else "minimal or no hashtags"
    )

    topics_counter = Counter(p.topic for p in posts if p.topic)
    for rel in relationships:
        for cat in rel.content_categories or []:
            topics_counter[cat] += 1
    topics = [t for t, _ in topics_counter.most_common(8)] or [
        "Artificial Intelligence",
        "Software Engineering",
        "Product Building",
    ]

    # Commenting style breakdown
    by_ctx: Dict[str, List[str]] = {}
    for c in comments:
        by_ctx.setdefault(c.context_type, []).append(c.comment_text)

    avg_comment_words = round(
        sum(len(c.split()) for c in comment_texts) / max(len(comment_texts), 1)
    )

    commenting_personality = {
        "avg_comment_words": avg_comment_words,
        "formality_level": "Warm professional — direct, specific, zero fluff",
        "appreciation_style": (by_ctx.get("appreciation") or ["Calls out one concrete detail rather than saying 'Great post!'"])[0],
        "congratulation_style": (by_ctx.get("congratulation") or ["Congratulates specifically on the milestone and effort behind it"])[0],
        "technical_discussion_style": (by_ctx.get("technical") or ["Shares a practical observation or edge-case question"])[0],
        "disagreement_style": (by_ctx.get("disagreement") or ["Validates the premise first, then offers a nuanced trade-off"])[0],
        "conversation_starter_style": (by_ctx.get("conversation") or ["Asks a sharp, open-ended follow-up question"])[0],
    }

    preferred_tone = _detect_tone(posts)
    vocab = _extract_keywords(post_texts + comment_texts, top_n=12)
    hooks = _extract_hooks(posts)

    return {
        "preferred_tone": preferred_tone,
        "vocabulary_preferences": vocab,
        "common_expressions": _extract_common_phrases(post_texts + comment_texts),
        "typical_post_structure": {
            "hook_style": "Single sharp observation or concrete scene-setter (1-2 lines)",
            "body_rhythm": f"Short scannable paragraphs averaging ~{avg_para_len} words with concrete details",
            "closing_style": "Key takeaway or honest reflection",
            "cta_preference": (
                "Ends with a genuine open question to invite builders' perspectives"
                if question_posts >= max(1, len(post_texts) // 3)
                else "Subtle takeaway without pushy engagement bait"
            ),
        },
        "commenting_personality": commenting_personality,
        "topics_of_interest": topics,
        "avoided_expressions": DEFAULT_CLICHES,
        "opening_hooks": hooks,
        "emoji_usage": emoji_usage,
        "avg_post_length": avg_post_len,
        "avg_paragraph_length": avg_para_len,
        "hashtag_style": hashtag_style,
        "samples_analyzed": len(posts) + len(comments),
    }


def _extract_common_phrases(texts: List[str]) -> List[str]:
    bigrams: Counter[str] = Counter()
    for text in texts:
        words = [w.lower() for w in re.findall(r"[A-Za-z']{2,}", text)]
        for i in range(len(words) - 1):
            a, b = words[i], words[i + 1]
            if a in STOPWORDS and b in STOPWORDS:
                continue
            phrase = f"{a} {b}"
            bigrams[phrase] += 1
    return [p for p, cnt in bigrams.most_common(12) if cnt >= 2][:8] or [
        "what actually worked",
        "the biggest lesson",
        "curious how",
        "in practice",
    ]


def analyze_and_update_personality(db: Session, user_id: int) -> WritingPersonality:
    posts = (
        db.query(HistoricalPost)
        .filter(HistoricalPost.user_id == user_id)
        .order_by(HistoricalPost.posted_at.desc())
        .all()
    )
    comments = (
        db.query(HistoricalComment)
        .filter(HistoricalComment.user_id == user_id)
        .order_by(HistoricalComment.commented_at.desc())
        .all()
    )
    relationships = (
        db.query(NetworkRelationship)
        .filter(NetworkRelationship.user_id == user_id)
        .all()
    )

    stats = _analyze_stylometry(posts, comments, relationships)
    settings = get_settings()

    # Optional Gemini enrichment when API key is configured
    writing_personality_text = (
        f"Writes in a {stats['preferred_tone'].lower()} voice with ~{stats['avg_post_length']} words per post. "
        f"Uses short ~{stats['avg_paragraph_length']}-word paragraphs, concrete builder stories, "
        f"and {stats['emoji_usage']}. Avoids generic LinkedIn hype and focuses on {', '.join(stats['topics_of_interest'][:4])}."
    )
    style_summary = (
        f"Authentic first-person voice grounded in real engineering and project outcomes. "
        f"Opens with direct hooks, shares specific trade-offs or lessons learned, and engages peers thoughtfully."
    )
    model_used = "local-stylometry"

    if settings.gemini_api_key and (posts or comments):
        try:
            from google import genai

            client = genai.Client(api_key=settings.gemini_api_key)
            sample_posts = "\n---\n".join(p.content[:500] for p in posts[:6])
            sample_comments = "\n---\n".join(
                f"[{c.context_type}] {c.comment_text}" for c in comments[:8]
            )
            prompt = (
                "Analyze this user's authentic LinkedIn posts and comments. Return strict JSON with keys: "
                "writing_personality (2-3 sentences), style_summary (2 sentences), "
                "common_expressions (list of 5 short phrases), vocabulary_preferences (list of 8 words). "
                "Do not invent traits not present in the samples.\n\n"
                f"POSTS:\n{sample_posts}\n\nCOMMENTS:\n{sample_comments}"
            )
            resp = client.models.generate_content(model=settings.gemini_model, contents=prompt)
            raw = (resp.text or "").strip()
            match = re.search(r"\{.*\}", raw, re.DOTALL)
            if match:
                parsed = json.loads(match.group(0))
                writing_personality_text = parsed.get("writing_personality") or writing_personality_text
                style_summary = parsed.get("style_summary") or style_summary
                if isinstance(parsed.get("common_expressions"), list) and parsed["common_expressions"]:
                    stats["common_expressions"] = parsed["common_expressions"][:8]
                if isinstance(parsed.get("vocabulary_preferences"), list) and parsed["vocabulary_preferences"]:
                    stats["vocabulary_preferences"] = parsed["vocabulary_preferences"][:12]
                model_used = settings.gemini_model
                db.add(
                    AIInteractionHistory(
                        user_id=user_id,
                        interaction_type="personality_analysis",
                        prompt_summary=f"Analyzed {len(posts)} posts & {len(comments)} comments",
                        response_summary=writing_personality_text[:400],
                        model_used=model_used,
                        tokens_estimate=len(prompt) // 4,
                    )
                )
        except Exception:
            pass

    profile = (
        db.query(WritingPersonality)
        .filter(WritingPersonality.user_id == user_id)
        .first()
    )
    if not profile:
        profile = WritingPersonality(user_id=user_id)
        db.add(profile)

    # Preserve any user-customized avoided words
    existing_avoided = list(profile.avoided_expressions or [])
    merged_avoided = list(dict.fromkeys(existing_avoided + stats["avoided_expressions"]))

    profile.writing_personality = writing_personality_text
    profile.preferred_tone = stats["preferred_tone"]
    profile.vocabulary_preferences = stats["vocabulary_preferences"]
    profile.common_expressions = stats["common_expressions"]
    profile.typical_post_structure = stats["typical_post_structure"]
    profile.commenting_personality = stats["commenting_personality"]
    profile.topics_of_interest = stats["topics_of_interest"]
    profile.avoided_expressions = merged_avoided
    profile.opening_hooks = stats["opening_hooks"]
    profile.emoji_usage = stats["emoji_usage"]
    profile.avg_post_length = stats["avg_post_length"]
    profile.avg_paragraph_length = stats["avg_paragraph_length"]
    profile.hashtag_style = stats["hashtag_style"]
    profile.style_summary = style_summary
    profile.samples_analyzed = stats["samples_analyzed"]
    profile.last_trained_at = datetime.now(timezone.utc)

    db.commit()
    db.refresh(profile)
    return profile


def learn_from_approved_post(
    db: Session,
    user_id: int,
    content: str,
    topic: str,
    content_format: str = "text",
    source: str = "published",
    linkedin_post_urn: str = "",
) -> WritingPersonality:
    post = HistoricalPost(
        user_id=user_id,
        linkedin_post_urn=linkedin_post_urn,
        content=content,
        topic=topic or "General",
        content_format=content_format,
        posted_at=datetime.now(timezone.utc),
        source=source,
        embedding_json=embed_text(content),
    )
    db.add(post)
    db.flush()
    return analyze_and_update_personality(db, user_id)


def learn_from_approved_comment(
    db: Session,
    user_id: int,
    comment_text: str,
    target_author: str,
    target_post_excerpt: str,
    context_type: str = "technical",
    source: str = "approved",
) -> WritingPersonality:
    comment = HistoricalComment(
        user_id=user_id,
        target_author=target_author,
        target_post_excerpt=target_post_excerpt[:400],
        comment_text=comment_text,
        context_type=context_type,
        commented_at=datetime.now(timezone.utc),
        source=source,
        embedding_json=embed_text(comment_text),
    )
    db.add(comment)
    db.flush()
    return analyze_and_update_personality(db, user_id)
