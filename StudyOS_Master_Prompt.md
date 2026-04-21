# StudyOS — Master Build Prompt

> Competitive AI-powered co-study platform for CS university students.
> Paste this into Cursor (as `.cursorrules`), Claude Code, or any AI coding assistant before writing a single file.

---

## Product Overview

StudyOS is a web app where CS students can:

1. Create or join topic-based Study Rooms with real-time chat
2. Generate AI quizzes from pasted notes or uploaded PDFs
3. Challenge roommates to 1v1 Duels — competitive real-time quiz battles
4. Track scores on a global leaderboard
5. View their personal profile with win/loss record and activity streak

---

## Tech Stack

### Frontend
- Next.js 14 (App Router, TypeScript)
- Tailwind CSS + shadcn/ui component library
- Socket.io-client for real-time features
- NextAuth.js v5 for authentication

### Backend
- Node.js + Express (single server, TypeScript)
- Socket.io attached to the Express HTTP server
- OpenAI SDK (gpt-4o-mini) for quiz generation
- Supabase JS client for database access

### Database
- Supabase (PostgreSQL)
- No ORM — use the Supabase JS client directly

### Hosting Targets
- Frontend → Vercel
- Backend → Railway
- Database → Supabase free tier

---

## Database Schema

Run this SQL exactly in Supabase:

```sql
create table users (
  id uuid primary key default gen_random_uuid(),
  github_id text unique not null,
  username text not null,
  avatar_url text,
  score integer default 0,
  streak integer default 0,
  last_active date,
  created_at timestamptz default now()
);

create table rooms (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  topic text not null,
  created_by uuid references users(id),
  created_at timestamptz default now()
);

create table room_members (
  room_id uuid references rooms(id) on delete cascade,
  user_id uuid references users(id) on delete cascade,
  joined_at timestamptz default now(),
  primary key (room_id, user_id)
);

create table messages (
  id uuid primary key default gen_random_uuid(),
  room_id uuid references rooms(id) on delete cascade,
  user_id uuid references users(id),
  content text not null,
  type text default 'text', -- 'text' | 'system'
  created_at timestamptz default now()
);

create table quizzes (
  id uuid primary key default gen_random_uuid(),
  room_id uuid references rooms(id) on delete cascade,
  created_by uuid references users(id),
  questions jsonb not null,
  source_text text,
  created_at timestamptz default now()
);

create table duels (
  id uuid primary key default gen_random_uuid(),
  room_id uuid references rooms(id),
  challenger_id uuid references users(id),
  opponent_id uuid references users(id),
  quiz_id uuid references quizzes(id),
  winner_id uuid references users(id),
  score_challenger integer default 0,
  score_opponent integer default 0,
  status text default 'pending', -- 'pending' | 'active' | 'completed' | 'declined'
  created_at timestamptz default now()
);
```

---

## Data Shapes

### Question object (stored in `quizzes.questions` JSONB array)

```ts
type Question = {
  id: string;           // uuid
  text: string;         // the question
  options: string[];    // exactly 4 options
  correct: number;      // index of correct option (0–3)
  explanation: string;  // shown after answer
  topic: string;        // e.g. "Binary Trees"
};
```

### Socket.io event payloads

Define these types in a shared `types/socket.ts` file used by both frontend and backend:

```ts
// Client → Server
interface ClientEvents {
  join_room: (roomId: string) => void;
  send_message: (payload: { roomId: string; content: string }) => void;
  send_challenge: (payload: { roomId: string; opponentId: string }) => void;
  respond_challenge: (payload: { duelId: string; accept: boolean }) => void;
  player_buzz: (payload: { duelId: string; userId: string }) => void;
  submit_answer: (payload: { duelId: string; userId: string; answerIndex: number }) => void;
  leave_room: (roomId: string) => void;
}

// Server → Client
interface ServerEvents {
  new_message: (message: MessageRow) => void;
  challenge_received: (payload: { duelId: string; challengerId: string; challengerName: string }) => void;
  duel_started: (payload: { duelId: string; question: Question; questionNumber: number; total: number }) => void;
  buzz_locked: (payload: { duelId: string; buzzerId: string; buzzerName: string }) => void;
  answer_result: (payload: { duelId: string; correct: boolean; correctIndex: number; explanation: string; scores: { challenger: number; opponent: number } }) => void;
  duel_ended: (payload: { duelId: string; winnerId: string; finalScores: { challenger: number; opponent: number } }) => void;
  room_presence: (payload: { roomId: string; onlineUserIds: string[] }) => void;
  error: (message: string) => void;
}
```

---

## Backend Structure

```
/backend
  /src
    index.ts
    /routes
      auth.ts
      rooms.ts
      quizzes.ts
      leaderboard.ts
      profile.ts
    /socket
      handlers.ts
      duelManager.ts
    /services
      openai.ts
      supabase.ts
    /types
      socket.ts
```

### Duel State Machine — `duelManager.ts`

```ts
type DuelState = {
  duelId: string;
  challengerId: string;
  opponentId: string;
  questions: Question[];
  currentIndex: number;
  scores: { [userId: string]: number };
  buzzLocked: boolean;
  buzzerId: string | null;
  answerTimer: NodeJS.Timeout | null;
};

const activeDuels = new Map<string, DuelState>();
```

**Rules:**

- A duel is always exactly 5 questions drawn from the room's most recent quiz
- When `player_buzz` is received: if `buzzLocked === true`, ignore it. Otherwise set `buzzLocked = true`, set `buzzerId`, emit `buzz_locked` to both players, start a 4-second answer timer
- When `submit_answer` is received: clear the timer, check correctness, update scores, emit `answer_result`
- If the 4-second timer expires without an answer: buzzer gets 0 points, emit `answer_result` with `correct: false`, advance to next question
- After 5 questions: emit `duel_ended`, update `duels` table with winner and scores, add +1 to winner's `users.score`, delete state from `activeDuels`

---

## AI Quiz Generation

**Endpoint:** `POST /api/quizzes/generate`

**Request body:**
```json
{
  "roomId": "uuid",
  "text": "pasted notes or extracted PDF text",
  "topic": "e.g. Dynamic Programming"
}
```

**OpenAI system prompt (use this exactly):**

```
You are a quiz generator for computer science university students.
Given study notes or lecture content, generate exactly 10 multiple choice questions.
Return ONLY a valid JSON array. No markdown, no explanation, no wrapping text.
Each object must have: id (uuid v4), text (question string), options (array of exactly 4 strings), correct (integer 0–3 for the correct option index), explanation (1–2 sentence explanation of the correct answer), topic (short topic label).
Make questions challenging but fair — appropriate for a third-year CS student.
Focus on conceptual understanding and edge cases, not pure memorisation.
```

**User message:**
```
Generate 10 MCQ questions from the following notes:

{text}
```

- Parse the response as JSON
- If parsing fails, retry once
- If it fails again, return `500` with `{ "error": "Quiz generation failed" }`
- Store the generated questions in the `quizzes` table

---

## Frontend Structure

```
/frontend
  /app
    /auth
    /dashboard
    /rooms/[id]
    /leaderboard
    /profile/[id]
  /components
    /room
      ChatPanel.tsx
      MembersList.tsx
      QuizPanel.tsx
      DuelModal.tsx
    /duel
      DuelArena.tsx
      BuzzButton.tsx
      QuestionCard.tsx
      ScoreTracker.tsx
    /ui
  /lib
    socket.ts
    supabase.ts
  /types
    socket.ts
```

### Page Behaviours

**`/dashboard`**
- List all rooms the user is a member of
- Button to create a new room (name + topic fields)
- Button to browse/join public rooms
- Show user's current score and streak in the header

**`/rooms/[id]`**
- Left panel: real-time chat (Socket.io). Messages load from DB on mount, then stream via socket
- Right panel top: list of online members. Each member has a "⚔ Challenge" button — disabled if a duel is already active in this room or if the target is yourself
- Right panel bottom: Quiz panel showing the most recent quiz for this room. "Generate New Quiz" opens a textarea for pasting notes + a submit button
- When a challenge is received, show a modal with Accept / Decline buttons. Auto-decline after 30 seconds
- When a duel is accepted, mount `<DuelArena />` as a full-screen overlay

**`DuelArena` component**
- Shows: question text, 4 option buttons, a large BUZZ button
- Flow: both players see the question → either player clicks BUZZ → BUZZ button locks for the non-buzzer, answer options unlock for the buzzer → buzzer selects answer → result shown to both → next question or end screen
- Score tracker at the top: "You 2 — 1 Opponent"
- Question counter: "Question 3 / 5"
- On duel end: show winner banner, final scores, "Return to Room" button

**`/leaderboard`**
- Table: Rank | Avatar | Username | Score | Streak
- Highlight the logged-in user's row
- Server-side rendered (Next.js server component)

**`/profile/[id]`**
- Avatar, username, member since
- Stats: Total duels, Wins, Win rate %
- Streak grid: last 28 days, green square if active that day (GitHub contributions style)
- Recent duels list: opponent name, result, score, date

---

## Auth Flow

Use NextAuth.js v5 with the GitHub provider.

On first sign-in (GitHub OAuth callback):
1. Check if `users` table has a row with matching `github_id`
2. If not, insert a new user row using the GitHub profile data
3. Store the internal `users.id` (UUID) in the NextAuth session as `session.user.dbId`

The backend Express server validates requests using the NextAuth session cookie. Pass the session token in the `Authorization` header for API calls from the frontend.

For Socket.io authentication, send the NextAuth session token in the `auth` object during socket handshake:

```ts
const socket = io(BACKEND_URL, {
  auth: { token: session.sessionToken }
});
```

Verify it server-side in the Socket.io middleware before allowing any events.

---

## Environment Variables

### Frontend — `/frontend/.env.local`

```env
NEXTAUTH_URL=http://localhost:3000
NEXTAUTH_SECRET=your_secret
GITHUB_CLIENT_ID=your_github_client_id
GITHUB_CLIENT_SECRET=your_github_client_secret
NEXT_PUBLIC_SUPABASE_URL=your_supabase_url
NEXT_PUBLIC_SUPABASE_ANON_KEY=your_supabase_anon_key
NEXT_PUBLIC_BACKEND_URL=http://localhost:4000
```

### Backend — `/backend/.env`

```env
PORT=4000
SUPABASE_URL=your_supabase_url
SUPABASE_SERVICE_ROLE_KEY=your_supabase_service_role_key
OPENAI_API_KEY=your_openai_key
NEXTAUTH_SECRET=your_secret
FRONTEND_URL=http://localhost:3000
```

> `NEXTAUTH_SECRET` must be the same value in both frontend and backend — the backend uses it to verify session tokens.

---

## Style Rules

- **Theme:** Dark by default
- **Background:** `#0a0a0f`
- **Surface cards:** `#13131a`
- **Borders:** `#1e1e2e`
- **Accent:** Electric indigo `#6366f1`
- **Danger / Buzz:** Rose `#f43f5e`
- **Correct answer:** Green `#22c55e`
- **Fonts:** `font-mono` (JetBrains Mono via `next/font`) for all quiz question text and code snippets. System sans-serif stack for everything else
- **BuzzButton:** Minimum `120px × 60px`, high contrast, pulsing ring animation when ready to buzz
- **Loading states:** Use shadcn `Skeleton` components — never show blank screens

---

## Out of Scope

Do not build any of the following in this version:

- Voice or video calling
- File storage or PDF parsing (accept pasted text only for quiz generation)
- Group quizzes (quizzes are solo practice; only Duels are competitive)
- Push notifications or email reminders
- Mobile app
- Payment or subscription tiers
- Admin dashboard
- Social features beyond what is listed (no follows, no DMs outside rooms, no reactions)

---

## Development Order

Build in this exact order. Do not move to the next step until the current one works end-to-end.

1. Supabase schema setup + seed a test user
2. Backend Express server boots, connects to Supabase, health check endpoint returns 200
3. NextAuth GitHub OAuth works, user row created in DB on first login
4. Socket.io connects from frontend, auth middleware validates session token
5. Create room + join room API endpoints + dashboard UI
6. Real-time chat works in a room (send message → appears for all connected members instantly)
7. AI quiz generation endpoint works (paste text → returns 10 MCQs → stored in DB)
8. Quiz panel renders in the room page, questions are displayed
9. Challenge flow: send challenge → opponent sees modal → accept / decline
10. Duel arena: 5 questions, buzz mechanic, scoring, duel ends and updates DB
11. Leaderboard page
12. Profile page with streak grid
13. Polish: loading states, error handling, empty states, responsive layout
