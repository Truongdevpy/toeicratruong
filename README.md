# TOEIC Ra Tr??ng AI

N?n t?ng luy?n thi TOEIC tr?c tuy?n cho Listening, Reading, Speaking v? Writing.

## Web m?u

**https://toeicratruong.top/**

Website c? c?c khu v?c thi th?, luy?n theo t?ng Part, t? v?ng, ng? ph?p, nghe ch?p ch?nh t?, Speaking, Writing, l? tr?nh h?c, c?ng ??ng, thanh to?n VIP v? trang qu?n tr?.

## Ch?c n?ng ch?nh

- **Thi th? TOEIC** theo c?u tr?c 7 Part, c? b? ??m gi?, l?u ti?n ??, n?p b?i, quy ??i ?i?m v? xem l?i c?u h?i.
- **Luy?n Listening v? Reading** theo Part 1?7, l?c theo m?c ??, d?ng b?i v? tr?ng th?i ?? l?m.
- **Nghe ch?p ch?nh t?** v?i so s?nh t?ng t?, g?i ? ch? c?i ??u, l?p audio v? ?i?u ch?nh t?c ?? ph?t.
- **T? v?ng v? Flashcards** theo ch? ??, l?u t?, ?n t?p l?p l?i ng?t qu?ng v? theo d?i ti?n ??.
- **Ng? ph?p TOEIC** v?i b?i h?c, b?i luy?n t?p v? l? tr?nh h?c theo ch? ??.
- **Placement Test** ?? ??c l??ng n?ng l?c Listening/Reading v? x?c ??nh ?i?m c?n c?i thi?n.
- **L? tr?nh h?c** l?u theo t?i kho?n, c? ti?n ??, m?c ti?u, tr?ng s? k? n?ng v? c?c ch?ng h?c.
- **AI Tutor** gi?i th?ch ??p ?n, ng? ph?p, t? v?ng, transcript v? chi?n thu?t l?m b?i.
- **AI Speaking/Writing** h? tr? nh?n x?t b?i n?i v? b?i vi?t theo d? li?u b?i n?p.
- **C?ng ??ng v? nh?m h?c** g?m b?i vi?t, t??ng t?c, nh?m h?c v? chat th?i gian th?c.
- **VIP v? VietQR** cho g?i th?nh vi?n, m? gi?m gi?, ??i so?t giao d?ch v? k?ch ho?t quy?n l?i.
- **Admin Dashboard** qu?n l? ng??i d?ng, c?u h?i, ?? thi, n?i dung, giao d?ch, AI provider v? c?c ho?t ??ng v?n h?nh.

## Ki?n tr?c

```text
Browser
  ?
React 19 + TypeScript + Vite + Tailwind CSS
  ? REST API / WebSocket
Nginx / Caddy
  ?
FastAPI + Uvicorn
  ?
SQLAlchemy
  ?
SQLite ho?c PostgreSQL

FastAPI ? Gemini / Groq / OpenRouter
FastAPI ? VietQR / webhook ng?n h?ng / SMTP ho?c Resend
FastAPI ? kho media v? n?i dung b?n v?ng ngo?i checkout
```

## C?ng ngh?

### Frontend

- React 19
- TypeScript
- Vite
- Tailwind CSS 4
- Lucide React, Morphicons, Simple Icons
- DOMPurify
- Web Speech API, MediaRecorder v? c?c API audio c?a tr?nh duy?t

### Backend

- Python 3.12
- FastAPI v? Uvicorn
- SQLAlchemy 2
- Pydantic 2
- SQLite m?c ??nh, PostgreSQL ???c h? tr? cho production
- JWT, bcrypt/Argon2 v? cryptography
- Pillow, HTTPX, python-multipart
- FFmpeg cho m?t s? t?c v? audio

### AI v? d?ch v? ngo?i

- Gemini provider pool c? xoay v?ng key v? fallback provider
- Groq v? OpenRouter l? c?c provider c? th? c?u h?nh
- Google OAuth
- SMTP ho?c Resend cho email
- VietQR v? webhook ng?n h?ng cho thanh to?n

### Production

- Docker v? Docker Compose
- Nginx ph?c v? frontend v? proxy API/media
- Caddy ho?c ingress HTTPS ? l?p ngo?i
- PostgreSQL, Valkey/Redis, Celery v? Prometheus/Grafana/Loki l? c?c th?nh ph?n t?y c?u h?nh tri?n khai

## C?u tr?c th? m?c

```text
backend/                 FastAPI API, models, services v? routers
frontend/                React application
  src/pages/             C?c m?n h?nh h?c vi?n v? Admin
  src/components/        Component d?ng chung
  src/services/          API client v? d?ch v? tr?nh duy?t
deploy/                  Nginx v? bi?n m?i tr??ng production
docs/                    T?i li?u ki?n tr?c v? v?n h?nh
prompts/                 Prompt v? ??c t? ph?t tri?n
scripts/                 Script build, ki?m tra v? ??ng g?i
data/data/web_ready/     Metadata n?i dung ???c ch?n l?c
```

## Ch?y local

### Y?u c?u

- Node.js 24 ho?c phi?n b?n t??ng th?ch v?i `frontend/package.json`
- Python 3.12+
- Git
- FFmpeg n?u c?n x? l? audio local

### Backend

```bash
cd backend
python -m venv .venv

# Windows PowerShell
.\.venv\Scripts\Activate.ps1

# macOS/Linux
# source .venv/bin/activate

pip install -r requirements.txt
copy .env.example .env       # Windows
# cp .env.example .env       # macOS/Linux
python -m uvicorn main:app --reload --host 127.0.0.1 --port 8001
```

Ch? ?i?n API key v? secret trong file `.env` local. Kh?ng commit file `.env`.

### Frontend

M? terminal th? hai:

```bash
cd frontend
npm install
npm run dev
```

Frontend Vite m?c ??nh ch?y t?i `http://localhost:5173` v? proxy c?c route `/api`, `/media`, `/data`, `/avatars` t?i backend local.

## Tri?n khai production

Production d?ng Docker Compose v? kho n?i dung g?n ngo?i checkout. T?o `.env.production` t? `deploy/production.env.example`, ??t t?i thi?u:

```env
FRONTEND_URL=https://toeicratruong.top
PUBLIC_BASE_URL=https://toeicratruong.top
ALLOWED_ORIGINS=https://toeicratruong.top
JWT_SECRET=generate-a-long-random-secret
TOEIC_CONTENT_DIR=/srv/toeic/content
```

Sau ?? ki?m tra c?u h?nh v? kh?i ??ng:

```bash
docker compose --env-file .env.production -f docker-compose.prod.yml config --quiet
docker compose --env-file .env.production -f docker-compose.prod.yml build
docker compose --env-file .env.production -f docker-compose.prod.yml up -d --wait
```

Xem [DEPLOY.md](DEPLOY.md) ?? bi?t c?ch chu?n b? Ubuntu, HTTPS, kho n?i dung, backup v? ki?m tra `/api/ready`.

## N?i dung kh?ng n?m trong source mirror

B?n repository n?y ch? gi? m? ngu?n, c?u h?nh v? t?i li?u c?n thi?t ?? xem ki?n tr?c. Audio, h?nh ?nh, video, database runtime, backup, secret v? c?c file d? li?u l?n ???c gi? ngo?i Git. Production mount kho n?i dung qua `TOEIC_CONTENT_DIR`.

Test suite, screenshot QA v? b?o c?o audit c?ng kh?ng n?m trong source mirror hi?n t?i. C?c ki?m th? ???c ch?y trong m?i tr??ng ph?t tri?n ri?ng.

## B?n quy?n v? quy?n truy c?p

Repository l? private. M? ngu?n thu?c d? ?n TOEIC Ra Tr??ng AI v? ch? d?nh cho nh?ng ng??i ???c ch? repository c?p quy?n. Kh?ng chia s? key, d? li?u ng??i d?ng, database production ho?c n?i dung media ra ngo?i ph?m vi ???c ph?p.
