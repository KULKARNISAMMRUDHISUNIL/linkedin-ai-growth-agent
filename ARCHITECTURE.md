# LinkedIn AI Growth Agent — System Architecture

## Overview
**LinkedIn AI Growth Agent** is a full-stack, production-oriented personal LinkedIn assistant built with **React + TypeScript + Vite + Tailwind CSS** on the frontend and **Python FastAPI + SQLAlchemy + APScheduler + Gemini API** on the backend.

## Architecture Diagram

```
+-------------------------------------------------------------------------+
|                       React + TypeScript Frontend                        |
|  Overview | Create Post | Calendar | Engagement Inbox | My Network      |
|  Content Ideas | Analytics | Writing Personality | KB | Automation       |
+------------------------------------+------------------------------------+
                                     | REST JSON + Multipart + JWT Bearer
+------------------------------------v------------------------------------+
|                         FastAPI Backend (/api/v1)                        |
|  Auth & Security (JWT, PBKDF2-SHA256, Fernet Token Encryption, RateLim) |
|  AI Engine (Gemini 2.5 Flash/Pro + Vision + Embeddings + Style Matcher) |
|  LinkedIn Integration Service (OAuth 2.0 + Capability Detection Layer)  |
|  Engagement Agent (Mentions, Network, Industry + Safety Guardrails)     |
|  Analytics & Inactivity Monitor (Consistent ER formula, Trend Engine)   |
|  APScheduler Background Worker (Due Post Publisher, Retry, Reminders)   |
+------------------------------------+------------------------------------+
                                     | SQLAlchemy ORM
+------------------------------------v------------------------------------+
|           Database (PostgreSQL + pgvector OR Local SQLite)             |
|  18 Core Tables + AuditLogs | Vector Embeddings | User Isolation        |
+-------------------------------------------------------------------------+
```

## Key Architectural Decisions

1. **Dual-Ready Database Layer (PostgreSQL + pgvector & Zero-Config SQLite)**
   - Production: `DATABASE_URL=postgresql+psycopg://...` with `pgvector` extension for semantic retrieval of past posts/comments.
   - Local Out-of-the-Box: `sqlite:///./data/linkedin_agent.db` with serialized float32 embeddings and cosine similarity retrieval (`numpy` / pure Python fallback), ensuring 100% functionality with zero external daemon setup.

2. **LinkedIn Official API + Capability Detection Layer**
   - Uses official LinkedIn OAuth 2.0 (`openid`, `profile`, `email`, `w_member_social`) and versioned REST endpoints (`/rest/posts`, `/rest/images`, `/v2/userinfo`).
   - Explicitly inspects granted scopes and API tier capabilities; never scrapes, extracts session cookies, or automates browser logins.
   - Restricted endpoints (`r_member_social`, `r_member_postAnalytics`, personal feed comments) automatically fall back to **Manual Import / Prepared Comment + External Link** workflows or **Explicitly Labelled Demo/Mock Mode**.

3. **Authentic AI Voice Engine (Zero Generic AI Slop)**
   - Extracts a quantitative + qualitative `WritingPersonality` profile from historical posts and comments (sentence length, hook patterns, emoji density, paragraph cadence, banned clichés, preferred transitions).
   - Retrieves top-k semantically similar past posts/comments and relevant `KnowledgeBase` facts before generating any draft or reply.
   - Vision pipeline analyzes uploaded photos strictly for visual facts and prompts the user for missing context rather than fabricating event names, awards, or metrics.

4. **Safety & Traceability**
   - Global **Emergency Stop** immediately pauses all scheduled publishing and automated engagement across the scheduler and API endpoints.
   - OAuth access & refresh tokens are encrypted at rest using **Fernet (AES-128-CBC + HMAC-SHA256)** derived from `ENCRYPTION_KEY`.
   - Every publish, engagement approval, emergency stop, and data deletion action writes an immutable `AuditLog` record.
