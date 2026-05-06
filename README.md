# 📋 Team Task Manager

A full-stack web application where teams create projects, assign tasks, and track progress with **role-based access control** (Admin / Member).

> Stack: **Node.js + Express + Prisma + PostgreSQL + JWT** · Vanilla-JS SPA frontend · Deployed on **Railway**.

---

## 🚀 Features

- 🔐 **Authentication** — Signup / Login with JWT, bcrypt-hashed passwords
- 👥 **Role-based access** — `ADMIN` (full control, manage users) and `MEMBER` (work on projects they belong to)
- 📁 **Projects & Teams** — Create projects, add/remove members, ownership model
- ✅ **Tasks** — Create, assign, prioritize, set due dates, update status
- 📊 **Dashboard** — Counts of TODO / In Progress / Done / Overdue tasks, plus tasks assigned to you
- 🛡️ **Validations** — Input validation with [Zod](https://zod.dev) on every endpoint
- 🚦 **Security hardening** — Helmet, CORS, rate-limiting, role/membership middleware

---

## 🌐 Live demo

- **App URL:** _(add your Railway URL after deploy, e.g. `https://team-task-manager.up.railway.app`)_
- **Demo credentials** (after running `npm run db:seed`):
  - Admin: `admin@example.com` / `Admin@123`
  - Member: `member@example.com` / `Member@123`

> Note: the **first user who signs up** on a fresh database is automatically promoted to `ADMIN`.

---

## 🧱 Architecture

```
team-task-manager/
├── prisma/
│   ├── schema.prisma       # Models: User, Project, ProjectMember, Task
│   └── seed.js             # Seed admin/member + sample data
├── public/                 # Static SPA frontend (HTML/CSS/JS)
│   ├── index.html
│   ├── app.js
│   └── styles.css
├── src/
│   ├── index.js            # Express bootstrap
│   ├── db.js               # Prisma client
│   ├── auth.js             # JWT + RBAC middleware
│   └── routes/
│       ├── auth.js         # /api/auth/{signup,login,me}
│       ├── users.js        # /api/users (admin role mgmt)
│       ├── projects.js     # /api/projects (CRUD + members)
│       └── tasks.js        # /api/tasks (CRUD + dashboard summary)
├── railway.json            # Railway deploy config
├── Procfile                # Fallback start command
├── .env.example
└── package.json
```

### Data model (relationships)

- `User 1 ── n Project` (owner)
- `User n ── n Project` via `ProjectMember`
- `Project 1 ── n Task`
- `User 1 ── n Task` (creator and optional assignee)

### Role-based access rules

This app follows the **collaborative team model** (like Trello / Jira / Asana defaults) — any member of a project can create and assign tasks within that project, while admins/owners retain control over membership and destructive actions.

| Action                                          | ADMIN | Project owner | Project member | Other |
|-------------------------------------------------|:-----:|:-------------:|:--------------:|:-----:|
| Create project                                  |  ✅   |       ✅      |       ✅       |  ❌   |
| View project                                    |  ✅   |       ✅      |       ✅       |  ❌   |
| Edit / delete project                           |  ✅   |       ✅      |       ❌       |  ❌   |
| Add / remove project members                    |  ✅   |       ✅      |       ❌       |  ❌   |
| Create task in project                          |  ✅   |       ✅      |       ✅       |  ❌   |
| Assign task to existing project member          |  ✅   |       ✅      |       ✅       |  ❌   |
| Assign task to user **not yet in the project**  |  ❌ (must add member first) | ❌ (must add member first) | ❌ | ❌ |
| Edit any field of a task                        |  ✅   |       ✅      | only if creator/assignee | ❌ |
| Update only **status** of a task                |  ✅   |       ✅      |       ✅       |  ❌   |
| Delete task                                     |  ✅   |       ✅      |   creator only |  ❌   |
| Change another user's global role               |  ✅   |       ❌      |       ❌       |  ❌   |

---

## 📡 REST API

All endpoints are JSON. Authenticated routes require `Authorization: Bearer <token>`.

### Auth
| Method | Path                  | Description                      |
|--------|-----------------------|----------------------------------|
| POST   | `/api/auth/signup`    | Create account, returns token    |
| POST   | `/api/auth/login`     | Returns token + user             |
| GET    | `/api/auth/me`        | Returns current user             |

### Users
| Method | Path                       | Auth   | Description                   |
|--------|----------------------------|--------|-------------------------------|
| GET    | `/api/users`               | any    | List users (for assignment)   |
| PATCH  | `/api/users/:id/role`      | ADMIN  | Change a user's role          |

### Projects
| Method | Path                                  | Auth                    |
|--------|---------------------------------------|-------------------------|
| GET    | `/api/projects`                       | any                     |
| POST   | `/api/projects`                       | any                     |
| GET    | `/api/projects/:id`                   | member                  |
| PATCH  | `/api/projects/:id`                   | owner / admin           |
| DELETE | `/api/projects/:id`                   | owner / admin           |
| POST   | `/api/projects/:id/members`           | owner / admin           |
| DELETE | `/api/projects/:id/members/:userId`   | owner / admin           |

### Tasks
| Method | Path                              | Notes                                      |
|--------|-----------------------------------|--------------------------------------------|
| GET    | `/api/tasks`                      | Filters: `status`, `projectId`, `assigneeId`, `mine=true`, `overdue=true` |
| POST   | `/api/tasks`                      | Body: `{ projectId, title, description?, priority?, status?, dueDate?, assigneeId? }` |
| PATCH  | `/api/tasks/:id`                  |                                            |
| DELETE | `/api/tasks/:id`                  |                                            |
| GET    | `/api/tasks/dashboard/summary`    | Counts by status + overdue + assignedToMe  |

---

## 💻 Local development

### Prerequisites
- Node.js ≥ 18
- A PostgreSQL database (local Postgres, Docker, or Railway/Supabase/Neon connection string)

### Setup

```bash
git clone <your-repo-url>
cd team-task-manager
cp .env.example .env
# edit .env and set DATABASE_URL + JWT_SECRET

npm install
npx prisma db push          # creates tables
npm run db:seed             # optional: seeds admin/member + sample project
npm run dev                 # starts on http://localhost:3000
```

Open <http://localhost:3000> and log in.

---

## ☁️ Deploy to Railway

1. Push this repo to GitHub.
2. Go to <https://railway.app> → **New Project → Deploy from GitHub repo** → pick this repo.
3. Click **+ New → Database → PostgreSQL**. Railway auto-creates `DATABASE_URL` and exposes it to the service.
4. In the service **Variables** tab add:
   - `JWT_SECRET` = a long random string (e.g. `openssl rand -hex 48`)
   - `NODE_ENV` = `production`
5. Railway uses `railway.json`, which runs:
   ```
   npx prisma db push --accept-data-loss && npm start
   ```
   The first deploy creates the schema; subsequent deploys are no-ops (schema already in sync).
6. In the **Settings → Networking** tab, click **Generate domain** to get your public URL.
7. Sign up your first user — that user automatically becomes the **ADMIN**.
8. (Optional) Run the seed once via Railway shell:
   ```
   npm run db:seed
   ```

> Tip: For long-term production, switch from `prisma db push` to migrations:
> ```
> npx prisma migrate dev --name init   # locally, commit the migration files
> ```
> then change Railway's start command to `npx prisma migrate deploy && npm start`.

---

## 🎬 Demo video

_(Replace with your 2–5 minute Loom / YouTube link.)_

---

## 📤 Submission checklist

- [x] Live URL on Railway
- [x] Public GitHub repo
- [x] README (this file)
- [ ] 2–5 minute demo video walkthrough

---

## 📜 License

MIT
