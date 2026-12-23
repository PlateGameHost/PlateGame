# AGENTS.md — PlateGame

## Project Overview

**PlateGame** is a web application for playing the license plate spotting game: players must find the **last 3 digits of license plates in sequential order from `001` to `999`**. Players log each spotted plate (with date, optional notes, and optional photo URL) and compete in **leagues**, where every member can see all league-mates and the exact 3-digit plate each member is currently looking for.

### Game Rules & Domain Invariants
- Plate numbers are zero-padded 3-digit strings: `"001"` through `"999"`.
- Plates must be logged **in order** (`next_plate = highest_found + 1`, starting at `"001"`).
- Once plate `"999"` is logged, the player has `completed = true` and `next_plate = null`.
- Users can belong to multiple leagues and mark one as their `favourite_league` (displayed prominently on the dashboard and sorted first on the Leagues page).
- League invites use shareable links at `/join/:leagueId` (`JoinLeague.jsx`), which preview the league, preserve the destination across `/login?redirect=...` and `/create-account?redirect=...` for signed-out users, and let signed-in users join in one click.

---

## Repository Structure

```text
PlateGame/
├── backend/                     # Python Flask API + Firebase Admin SDK (Cloud Run)
│   ├── app.py                   # All Flask endpoints & Firestore data access
│   ├── requirements.txt         # Python dependencies
│   ├── Dockerfile               # Container definition (Gunicorn on $PORT=8080)
│   ├── cloudbuild.yaml          # Cloud Build -> Artifact Registry -> Cloud Run deploy
│   ├── serviceAccountKey.json   # Local Firebase Admin credentials (DO NOT COMMIT)
│   └── venv/                    # Local Python virtual environment
├── plate-game/                  # React + Vite + Tailwind CSS v4 frontend (Firebase Hosting)
│   ├── .env.development         # VITE_BACKEND_URL=http://127.0.0.1:8080
│   ├── .env.production          # Cloud Run production API URL
│   ├── firebase.json            # Firebase Hosting & Firestore config
│   ├── firestore.rules          # Denies direct client DB access (all access via backend)
│   ├── index.html
│   ├── package.json
│   └── src/
│       ├── App.jsx              # Auth state, profile bootstrap, React Router routes
│       ├── App.css              # Tailwind v4 import & `.plate-font` utility
│       ├── firebase/            # Firebase Auth wrapper & React context
│       ├── utils/
│       │   └── api.js           # Centralized backend fetch client
│       └── components/
│           ├── Navbar.jsx                  # Top navigation, profile edit modal, sign out
│           ├── Login.jsx                   # Email/Password + Google Sign-In
│           ├── CreateAccount.jsx           # Account registration + Firestore user init
│           ├── LicensePlateBadge.jsx       # Stylized 3-digit license plate UI badge
│           ├── PlateHistory.jsx            # Main dashboard: target plate, league preview, history table
│           ├── PlateAdder.jsx              # Sequential plate logging form
│           ├── Leagues.jsx                 # Create/Join/Leave leagues, invite links & standings
│           ├── LeagueProgressionChart.jsx  # Interactive SVG line graph of member progression over time
│           ├── JoinLeague.jsx              # Shareable `/join/:leagueId` invite landing page
│           └── LeagueMemberPlateDisplay.jsx# League member row/card with target plate badge
└── .github/workflows/
    └── firebase-hosting-merge.yml # Auto-deploys frontend to Firebase Hosting on push to `prod`
```

---

## Firestore Schema

Direct client Firestore reads/writes are disabled in `plate-game/firestore.rules`. All Firestore operations go through `backend/app.py` via the Firebase Admin SDK.

### `users/{uuid}` (Document)
```json
{
  "general_info": {
    "email": "player@example.com",
    "name": "Jack Fogerty",
    "username": "backbogerty"
  },
  "leagues": {
    "<league_id>": "DocumentReference(leagues/<league_id>)"
  },
  "settings": {
    "favourite_league": "<league_id>"
  }
}
```
- **Subcollection `users/{uuid}/plates/{plate_num}`**:
  Document ID is the zero-padded 3-digit string (`"001"`–`"999"`).
  ```json
  {
    "plate_num": "001",
    "date": "2026-10-25",
    "notes": "Red Honda Civic on Hwy 401",
    "img": "https://..."
  }
  ```
- **Legacy compatibility**: Earlier user documents may contain a top-level `plates` array field and/or `leagues` map entries keyed arbitrarily (e.g., `league_1: DocumentReference(leagues/league_id)`). Backend helpers (`get_user_plates_list` and `extract_league_ids`) merge/resolve both legacy formats while always writing new plates to the `plates` subcollection and new league memberships keyed by `league_id`.

### `leagues/{league_id}` (Document)
```json
{
  "league_id": "road-trip-a1b2c3",
  "league_name": "Road Trip Crew",
  "created_by": "<creator_uuid>",
  "created_at": "2026-12-21T06:00:00+00:00",
  "users": {
    "<uuid>": {
      "joined_at": "2026-12-21T06:00:00+00:00",
      "role": "owner"
    }
  }
}
```
- **Legacy compatibility**: `extract_league_member_uuids` also checks for an optional `leagues/{league_id}/users` subcollection and older top-level `<uuid>: "in league"` fields so existing documents remain readable.

---

## Backend API Endpoints (`backend/app.py`)

All endpoints return JSON (`Content-Type: application/json`) with standard HTTP status codes (`200`/`201` on success, `400`/`404` on client error, `500` on server error).

| Method | Route | Input | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/` | — | Health check (`{"success": true, "status": "ok"}`). |
| `POST` | `/add-user` | `{ uuid, general_info: { name, username, email } }` | Idempotently creates or ensures a `users/{uuid}` document without overwriting existing leagues/settings. |
| `POST`/`PUT` | `/update-user-profile` | `{ uuid, name, username }` | Updates `general_info.name` and `general_info.username`. |
| `GET` | `/get-user-profile` | `?uuid=<uuid>` | Returns user profile, `display_name`, league IDs, `settings`, sorted `plates`, `plates_found_count`, `last_plate`, `next_plate`, and `completed`. |
| `POST` | `/plate-found` | `{ uuid, plate_info: { plate_num, date, notes, img } }` | Validates sequential order (`001`–`999`) and writes to `users/{uuid}/plates/{plate_num}`. |
| `POST`/`PUT` | `/update-plate` | `{ uuid, plate_info: { plate_num, date, notes, img } }` | Updates date, notes, or photo of an existing found plate (cleaning up replaced/removed Storage photos). |
| `POST` | `/upload-plate-photo` | `multipart/form-data`: `file`, `uuid`, optional `plate_num` | Validates image type/size (<=10 MB), uploads to Firebase Storage (`gs://plate-game-f1495.firebasestorage.app`), and returns `{ success, url, path, bucket }`. |
| `POST`/`DELETE` | `/delete-last-plate` | `{ uuid }` or `?uuid=<uuid>` | Removes only the highest/most recent plate so sequential order remains intact (and cleans up its uploaded Storage photo if present). |
| `GET` | `/get-full-plate-history` | `?uuid=<uuid>` | Returns ascending-sorted array of found plates (`001` -> `999`). |
| `POST` | `/create-league` | `{ uuid, league_name }` | Creates `leagues/{league_id}`, adds creator to both `leagues` and `users`, and sets as favourite if user has none. |
| `POST`/`PUT` | `/update-league` | `{ uuid, league_id, league_name }` | Creator-only: renames an existing league. |
| `POST` | `/remove-league-member` | `{ uuid, league_id, target_uuid }` | Creator-only: removes another member from the league. |
| `POST`/`DELETE` | `/delete-league` | `{ uuid, league_id }` | Creator-only: deletes the league and cleans up all members' league references. |
| `POST` | `/join-league` | `{ uuid, league_id }` | Validates league exists and links user <-> league in both collections. |
| `POST` | `/leave-league` | `{ uuid, league_id }` | Removes user from `leagues/{league_id}` and `users/{uuid}.leagues`, clearing favourite if matched. |
| `POST` | `/set-favourite-league` | `{ uuid, league_id }` | Updates `users/{uuid}.settings.favourite_league`. |
| `GET` | `/get-user-leagues` | `?uuid=<uuid>` | Returns `{ success, favourite_league, leagues: [...] }` where each league includes ranked `members`, each member's `next_plate`, and dated `progression` history. |
| `GET` | `/get-users-friends` | `?uuid=<uuid>` | Returns `{ success, leagues: { <league_id>: <league_detail> } }`. |
| `GET` | `/get-league-info` | `?league_id=<league_id>` | Returns a single league's metadata and ranked `members` list with each member's target `next_plate` and dated `progression` history. |

---

## Local Development

### Prerequisites
- Python 3.11+ (venv located at `backend/venv`)
- Node.js 20+ and npm
- `backend/serviceAccountKey.json` for local Firestore Admin access

### Run the Backend (Port 8080)
In PowerShell:
```powershell
& ".\backend\venv\Scripts\python.exe" .\backend\app.py
```
The Flask dev server listens on `http://127.0.0.1:8080` (configurable via `PORT` env var) and allows CORS from `http://localhost:5173`, `http://127.0.0.1:5173`, and the Firebase Hosting domains.

### Run the Frontend (Port 5173)
```powershell
cd plate-game
npm install
npm run dev
```
`plate-game/.env.development` sets `VITE_BACKEND_URL=http://127.0.0.1:8080`.

---

## Verification & Quality Checks

Before committing or deploying changes:

1. **Frontend lint & production build**:
   ```powershell
   cd plate-game
   npm run lint
   npm run build
   ```
2. **Backend smoke check** (uses Flask's `test_client()` without mutating Firestore):
   ```powershell
   & ".\backend\venv\Scripts\python.exe" -c "import sys; sys.path.insert(0, 'backend'); import app; c = app.app.test_client(); assert c.get('/').status_code == 200; print('OK')"
   ```

---

## Deployment

- **Frontend**: Merging/pushing to the `prod` branch triggers `.github/workflows/firebase-hosting-merge.yml`, which builds `plate-game/` (using `.env.production`) and deploys to Firebase Hosting (`plate-game-f1495`).
- **Backend**: Built via `backend/Dockerfile` and deployed to Google Cloud Run (`plategame-api` in `northamerica-northeast2`) via `backend/cloudbuild.yaml`. On Cloud Run, Firebase Admin initializes using Application Default Credentials when `serviceAccountKey.json` is not present.

---

## Coding Conventions & Guidelines for Agents

- **Never commit secrets**: Keep `backend/serviceAccountKey.json` untracked/gitignored and never log private keys.
- **Avoid Firestore serialization bugs**: Never pass a Firestore `DocumentSnapshot`, `DocumentReference`, or raw `Timestamp` directly to `jsonify(...)`. Always convert via `.to_dict()`, `serialize_value()`, or explicit field mapping.
- **Keep Flask view function names unique**: Every `@app.route` must have a distinct Python function name.
- **Centralize frontend API calls**: Route all backend HTTP requests through `plate-game/src/utils/api.js` rather than ad-hoc `fetch()` calls.
- **Preserve sequential plate rules**: Plate numbers must always be formatted as 3-digit zero-padded strings (`001`–`999`) and enforced in order on both backend and frontend.
- **No `C:\fakepath` image values**: Never store browser `<input type="file">` string `.value` paths in Firestore; accept valid `https://` URLs (or integrate Firebase Storage uploads cleanly if adding file upload later).
- **Future hardening note**: Endpoints currently accept `uuid` in query/body params. When adding strict authentication, verify the Firebase ID token from the `Authorization: Bearer <token>` header using `firebase_admin.auth.verify_id_token()` on every mutating and user-scoped endpoint.
