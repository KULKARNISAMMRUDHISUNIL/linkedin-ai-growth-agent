# LinkedIn AI Growth Agent

A full-stack personal AI LinkedIn manager built with **React + TypeScript + Tailwind CSS + Recharts** and **Python FastAPI + SQLAlchemy + APScheduler + Gemini API**.

## Features Implemented
- **AI Personality & Writing Style Learning Engine**: Analyzes historical posts, comments, hooks, paragraph cadence, emojis, and network interactions; enforces avoided-cliché lists and continuously updates on approved posts/comments.
- **Personal Content Generation & Vision Engine**: Conversational topic prompt, multi-photo upload with grounded Gemini Vision / local inspection (never invents facts), 3 writing approaches (*Professional & Insightful*, *Personal Storytelling*, *Creative & Engaging*), inline refinement, and realistic LinkedIn preview.
- **Smart Engagement Agent**: Categorizes mentions, frequent connections, and industry discussions; flags sensitive topics, blocks duplicate/generic comments, enforces daily/cooldown caps, and supports Suggest / Approval / Limited Auto modes plus prepared-comment manual handoff where LinkedIn restricts APIs.
- **Content Calendar & Automatic Publishing**: Daily/weekly/monthly views, `Asia/Kolkata` timezone default, idempotent APScheduler job runner with exponential backoff retries and Global Emergency Stop.
- **Growth Analytics & Inactivity Monitor**: Consistent documented engagement rate formula `((Reactions + Comments + Reposts) / Impressions) * 100`, clear separation of `Actual` vs `Estimated/Demo` metrics, and non-spammy inactivity & decline alerts.
- **Personal Knowledge Base & Content Ideas**: Grounded career/project store + personalized topic ideas with credible reading links and 1-click post conversion.

## Quick Start (Local)

### 1. Environment Configuration
Copy `.env.example` to `.env` at the project root and optionally add `GEMINI_API_KEY` and `LINKEDIN_CLIENT_ID` / `LINKEDIN_CLIENT_SECRET`.

> Without external API keys, the app runs cleanly in **Local Style Engine + Sandbox Demo Mode** (explicitly labelled `SIMULATED` — never masquerading as real LinkedIn actions).

### 2. Backend (FastAPI)
```powershell
cd backend
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```

### 3. Frontend (React + Vite)
```powershell
cd frontend
npm run dev
```
Open `http://localhost:5173`.

### 4. Run Backend Tests
```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest -v
```
