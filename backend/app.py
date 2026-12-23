import os
import re
import secrets
import string
import traceback
import uuid as uuid_lib
from datetime import date, datetime, timezone
from urllib.parse import quote, unquote

import firebase_admin
from firebase_admin import credentials, firestore, storage
from flask import Flask, jsonify, request
from flask_cors import CORS
from google.cloud.firestore_v1 import DELETE_FIELD, DocumentReference

basedir = os.path.abspath(os.path.dirname(__file__))
cred_path = os.path.join(basedir, "serviceAccountKey.json")
DEFAULT_STORAGE_BUCKET = "plate-game-f1495.firebasestorage.app"
STORAGE_BUCKET = (
    os.environ.get("FIREBASE_STORAGE_BUCKET", DEFAULT_STORAGE_BUCKET)
    .strip()
    .removeprefix("gs://")
    .rstrip("/")
)

if not firebase_admin._apps:
    app_options = {"storageBucket": STORAGE_BUCKET}
    if os.path.exists(cred_path):
        cred = credentials.Certificate(cred_path)
        firebase_admin.initialize_app(cred, app_options)
    else:
        firebase_admin.initialize_app(options=app_options)

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 12 * 1024 * 1024  # 12 MB request cap

MAX_PHOTO_BYTES = 10 * 1024 * 1024  # 10 MB image cap
ALLOWED_IMAGE_TYPES = {
    "image/jpeg": "jpg",
    "image/jpg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
    "image/gif": "gif",
    "image/heic": "heic",
    "image/heif": "heif",
    "image/avif": "avif",
}

ALLOWED_ORIGINS = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "https://plate-game-f1495.web.app",
    "https://plate-game-f1495.firebaseapp.com",
]

CORS(app, resources={r"/*": {"origins": ALLOWED_ORIGINS}})

db = firestore.client()
users_ref = db.collection("users")
leagues_ref = db.collection("leagues")


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def format_plate_num(value):
    """Normalize a plate number to a zero-padded 3-digit string ('001'-'999')."""
    num = int(str(value).strip())
    if num < 1 or num > 999:
        raise ValueError("Plate number must be between 001 and 999.")
    return f"{num:03d}"


def serialize_value(val):
    """Convert Firestore-specific types (DocumentReference, Datetime) to JSON-safe values."""
    if isinstance(val, DocumentReference):
        return val.id
    if isinstance(val, datetime):
        return val.isoformat()
    if isinstance(val, dict):
        return {k: serialize_value(v) for k, v in val.items()}
    if isinstance(val, list):
        return [serialize_value(item) for item in val]
    return val


def normalize_date_str(raw_date):
    """Normalize Firestore Timestamp / datetime / date / string dates to YYYY-MM-DD when possible."""
    if raw_date is None:
        return ""
    if isinstance(raw_date, datetime):
        return raw_date.strftime("%Y-%m-%d")
    if isinstance(raw_date, date):
        return raw_date.strftime("%Y-%m-%d")
    s = str(raw_date).strip()
    if not s:
        return ""
    # YYYY-MM-DD or YYYY-M-D (with optional ISO time suffix)
    iso_match = re.match(r"^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:$|T|\s)", s)
    if iso_match:
        y, m, d = int(iso_match.group(1)), int(iso_match.group(2)), int(iso_match.group(3))
        if 1 <= m <= 12 and 1 <= d <= 31:
            return f"{y:04d}-{m:02d}-{d:02d}"
    # MM/DD/YYYY
    us_match = re.match(r"^(\d{1,2})/(\d{1,2})/(\d{4})$", s)
    if us_match:
        m, d, y = int(us_match.group(1)), int(us_match.group(2)), int(us_match.group(3))
        if 1 <= m <= 12 and 1 <= d <= 31:
            return f"{y:04d}-{m:02d}-{d:02d}"
    return s


def sanitize_plate_doc(raw):
    """Return a clean, JSON-serializable plate dictionary."""
    if not isinstance(raw, dict):
        return None
    plate_num_raw = raw.get("plate_num")
    if plate_num_raw is None:
        return None
    try:
        plate_num = format_plate_num(plate_num_raw)
    except (ValueError, TypeError):
        plate_num = str(plate_num_raw)

    img = raw.get("img") or ""
    if isinstance(img, str) and "fakepath" in img.lower():
        img = ""

    return {
        "plate_num": plate_num,
        "date": normalize_date_str(raw.get("date")),
        "notes": raw.get("notes") or "",
        "img": img,
    }


def get_user_plates_list(uuid, user_data=None):
    """
    Fetch a user's plate history sorted ascending ('001' -> '999').
    Reads from the primary `users/{uuid}/plates` subcollection and falls back / merges
    any legacy `plates` array entries on the user document so historical data stays intact.
    """
    user_ref = users_ref.document(uuid)
    plates_by_num = {}

    # 1. Legacy array fallback (if present on document)
    if user_data is None:
        user_snap = user_ref.get()
        user_data = user_snap.to_dict() if user_snap.exists else {}
    legacy_plates = (user_data or {}).get("plates")
    if isinstance(legacy_plates, list):
        for item in legacy_plates:
            cleaned = sanitize_plate_doc(item)
            if cleaned:
                plates_by_num[cleaned["plate_num"]] = cleaned

    # 2. Primary subcollection (takes precedence over legacy array)
    for doc in user_ref.collection("plates").stream():
        raw = doc.to_dict() or {}
        if "plate_num" not in raw:
            raw["plate_num"] = doc.id
        cleaned = sanitize_plate_doc(raw)
        if cleaned:
            plates_by_num[cleaned["plate_num"]] = cleaned

    def sort_key(p):
        try:
            return int(p["plate_num"])
        except (ValueError, TypeError):
            return 9999

    return sorted(plates_by_num.values(), key=sort_key)


def compute_plate_progress(plates):
    """Compute found count, last plate, next target plate ('001'-'999'), and completion."""
    if not plates:
        return {
            "plates_found_count": 0,
            "last_plate": None,
            "last_plate_date": None,
            "next_plate": "001",
            "completed": False,
        }

    numeric_plates = []
    for p in plates:
        try:
            numeric_plates.append((int(p["plate_num"]), p))
        except (ValueError, TypeError):
            continue

    if not numeric_plates:
        return {
            "plates_found_count": len(plates),
            "last_plate": None,
            "last_plate_date": None,
            "next_plate": "001",
            "completed": False,
        }

    highest_num, latest_plate = max(numeric_plates, key=lambda pair: pair[0])
    completed = highest_num >= 999
    next_plate = None if completed else f"{highest_num + 1:03d}"

    return {
        "plates_found_count": len(numeric_plates),
        "last_plate": latest_plate["plate_num"],
        "last_plate_date": latest_plate.get("date") or None,
        "next_plate": next_plate,
        "completed": completed,
    }


def extract_league_ids(leagues_field):
    """
    Extract unique league IDs from a user's `leagues` field.
    Handles:
      - map of { league_id: DocumentReference }
      - map of { arbitrary_key: DocumentReference('leagues/<id>') }
      - map of { league_id: string / bool / dict }
      - list of DocumentReferences or strings
    """
    league_ids = []
    seen = set()

    def add_id(lid):
        if lid and isinstance(lid, str) and lid not in seen:
            seen.add(lid)
            league_ids.append(lid)

    if isinstance(leagues_field, dict):
        for key, val in leagues_field.items():
            if isinstance(val, DocumentReference):
                add_id(val.id)
            elif isinstance(val, dict) and val.get("league_id"):
                add_id(str(val["league_id"]))
            elif isinstance(val, str) and val.startswith("leagues/"):
                add_id(val.split("/", 1)[1])
            else:
                add_id(str(key))
    elif isinstance(leagues_field, list):
        for item in leagues_field:
            if isinstance(item, DocumentReference):
                add_id(item.id)
            elif isinstance(item, str):
                add_id(item.split("/")[-1])

    return league_ids


def extract_league_member_uuids(league_doc_ref, league_data):
    """Extract unique member UUIDs from both `users` map field and optional `users` subcollection."""
    member_uuids = []
    seen = set()

    def add_uid(uid):
        if uid and isinstance(uid, str) and uid not in seen:
            seen.add(uid)
            member_uuids.append(uid)

    # 1. `users` map field (primary schema)
    users_field = (league_data or {}).get("users")
    if isinstance(users_field, dict):
        for uid in users_field.keys():
            add_uid(uid)
    elif isinstance(users_field, list):
        for item in users_field:
            if isinstance(item, DocumentReference):
                add_uid(item.id)
            elif isinstance(item, str):
                add_uid(item)

    # 2. Optional `users` subcollection
    for subdoc in league_doc_ref.collection("users").stream():
        add_uid(subdoc.id)

    # 3. Legacy top-level `<uuid>: "in league"` entries written by older `/join-league`
    reserved_keys = {"league_name", "league_id", "users", "created_by", "created_at"}
    for key, val in (league_data or {}).items():
        if key not in reserved_keys and val == "in league":
            add_uid(key)

    return member_uuids


def build_member_summary(uid):
    """Fetch a user's display info and current plate hunting progress for league boards."""
    snap = users_ref.document(uid).get()
    if not snap.exists:
        return None

    data = snap.to_dict() or {}
    general = data.get("general_info") or {}
    plates = get_user_plates_list(uid, user_data=data)
    progress = compute_plate_progress(plates)

    name = (general.get("name") or "").strip()
    username = (general.get("username") or "").strip()
    email = (general.get("email") or "").strip()
    display_name = name or username or (email.split("@")[0] if email else uid[:8])

    progression = []
    for p in plates:
        try:
            num = int(p["plate_num"])
        except (ValueError, TypeError):
            continue
        progression.append(
            {
                "plate_num": num,
                "plate_label": p["plate_num"],
                "date": p.get("date") or "",
            }
        )

    return {
        "uuid": uid,
        "name": name,
        "username": username,
        "email": email,
        "display_name": display_name,
        "progression": progression,
        **progress,
    }


def build_league_detail(league_id, favourite_league_id=None):
    """Build a full JSON-safe league payload with enriched members sorted by progress."""
    league_doc_ref = leagues_ref.document(league_id)
    snap = league_doc_ref.get()
    if not snap.exists:
        return None

    data = snap.to_dict() or {}
    member_uuids = extract_league_member_uuids(league_doc_ref, data)

    members = []
    for uid in member_uuids:
        summary = build_member_summary(uid)
        if summary:
            members.append(summary)

    # Sort leaderboard: highest progress first, then alphabetically by display name
    members.sort(
        key=lambda m: (
            -(1000 if m["completed"] else int(m["next_plate"])),
            m["display_name"].lower(),
        )
    )

    created_by = (data.get("created_by") or "").strip()
    if not created_by:
        users_field = data.get("users")
        if isinstance(users_field, dict):
            for uid, meta in users_field.items():
                if isinstance(meta, dict) and meta.get("role") == "owner":
                    created_by = uid
                    break

    return {
        "league_id": snap.id,
        "league_name": data.get("league_name") or snap.id,
        "created_by": created_by,
        "created_at": serialize_value(data.get("created_at") or ""),
        "member_count": len(members),
        "is_favourite": favourite_league_id == snap.id if favourite_league_id else False,
        "members": members,
    }


def is_league_owner(league_data, uuid):
    """Return True if `uuid` is the creator/owner of `league_data`."""
    if not uuid or not isinstance(league_data, dict):
        return False
    if (league_data.get("created_by") or "").strip() == uuid:
        return True
    users_field = league_data.get("users")
    if isinstance(users_field, dict):
        meta = users_field.get(uuid)
        if isinstance(meta, dict) and meta.get("role") == "owner":
            return True
    return False


def remove_league_from_user_doc(target_uuid, league_id):
    """Remove `league_id` from a user's `leagues` map and clear favourite if matched."""
    user_doc_ref = users_ref.document(target_uuid)
    user_snap = user_doc_ref.get()
    if not user_snap.exists:
        return
    user_data = user_snap.to_dict() or {}
    updates = {}
    leagues_map = user_data.get("leagues") or {}
    if isinstance(leagues_map, dict):
        for key, val in leagues_map.items():
            val_id = val.id if isinstance(val, DocumentReference) else None
            if key == league_id or val_id == league_id:
                updates[f"leagues.{key}"] = DELETE_FIELD

    fav = (user_data.get("settings") or {}).get("favourite_league")
    if fav == league_id:
        updates["settings.favourite_league"] = ""

    if updates:
        user_doc_ref.update(updates)


def cleanup_uploaded_photo(uuid, url):
    """Best-effort cleanup of an uploaded photo belonging to `uuid` in our bucket."""
    storage_path = extract_storage_path_from_url(url)
    if storage_path and storage_path.startswith(f"plates/{uuid}/"):
        try:
            storage.bucket(STORAGE_BUCKET).blob(storage_path).delete()
        except Exception:
            pass


def extract_storage_path_from_url(url, bucket_name=STORAGE_BUCKET):
    """Extract the Firebase Storage object path if `url` belongs to our bucket."""
    if not url or not isinstance(url, str):
        return None
    prefix = f"https://firebasestorage.googleapis.com/v0/b/{bucket_name}/o/"
    if not url.startswith(prefix):
        return None
    encoded_path = url[len(prefix) :].split("?", 1)[0]
    if not encoded_path:
        return None
    return unquote(encoded_path)


def generate_league_id(league_name):
    """Generate a clean, URL-safe, shareable league ID."""
    slug = re.sub(r"[^a-z0-9]+", "-", (league_name or "league").lower()).strip("-")
    slug = slug[:18] or "league"
    alphabet = string.ascii_lowercase + string.digits
    suffix = "".join(secrets.choice(alphabet) for _ in range(6))
    return f"{slug}-{suffix}"


# ---------------------------------------------------------------------------
# Routes
# ---------------------------------------------------------------------------

@app.route("/", methods=["GET"])
def read_health():
    return jsonify({"success": True, "status": "ok"}), 200


@app.route("/add-user", methods=["POST"])
def create_user():
    """
    Create or ensure a user document in `users/{uuid}`.
    Idempotent: if the user already exists (e.g., Google Sign-In), preserves existing
    leagues/settings and only fills missing general_info fields.
    """
    try:
        payload = request.get_json(silent=True) or {}
        uuid = (payload.get("uuid") or "").strip()
        general_info = payload.get("general_info") or {}

        if not uuid:
            return jsonify({"success": False, "error": "uuid is required"}), 400

        user_doc_ref = users_ref.document(uuid)
        snap = user_doc_ref.get()

        clean_general = {
            "name": (general_info.get("name") or "").strip(),
            "username": (general_info.get("username") or "").strip(),
            "email": (general_info.get("email") or "").strip(),
        }

        if snap.exists:
            existing = snap.to_dict() or {}
            existing_general = existing.get("general_info") or {}
            merged_general = {
                "name": existing_general.get("name") or clean_general["name"],
                "username": existing_general.get("username") or clean_general["username"],
                "email": existing_general.get("email") or clean_general["email"],
            }
            updates = {"general_info": merged_general}
            if "leagues" not in existing:
                updates["leagues"] = {}
            if "settings" not in existing:
                updates["settings"] = {"favourite_league": ""}
            user_doc_ref.set(updates, merge=True)
            return jsonify({"success": True, "created": False}), 200

        user_obj = {
            "general_info": clean_general,
            "leagues": {},
            "settings": {
                "favourite_league": "",
            },
        }
        user_doc_ref.set(user_obj)
        return jsonify({"success": True, "created": True}), 201
    except Exception as e:
        traceback.print_exc()
        return jsonify({"success": False, "error": str(e)}), 500


@app.route("/update-user-profile", methods=["POST", "PUT"])
def update_user_profile():
    """Update a user's display name and/or username in `general_info`."""
    try:
        payload = request.get_json(silent=True) or {}
        uuid = (payload.get("uuid") or "").strip()
        if not uuid:
            return jsonify({"success": False, "error": "uuid is required"}), 400

        user_doc_ref = users_ref.document(uuid)
        snap = user_doc_ref.get()
        if not snap.exists:
            return jsonify({"success": False, "error": "User not found"}), 404

        existing_general = (snap.to_dict() or {}).get("general_info") or {}
        updated_general = {
            "name": payload.get("name", existing_general.get("name", "")).strip(),
            "username": payload.get("username", existing_general.get("username", "")).strip(),
            "email": existing_general.get("email", ""),
        }
        user_doc_ref.set({"general_info": updated_general}, merge=True)
        return jsonify({"success": True, "general_info": updated_general}), 200
    except Exception as e:
        traceback.print_exc()
        return jsonify({"success": False, "error": str(e)}), 500


@app.route("/create-league", methods=["POST"])
def create_league():
    """
    Create a new league in `leagues/{league_id}` and automatically add the creator.
    Body: { "league_name": "...", "uuid": "..." }
    """
    try:
        payload = request.get_json(silent=True) or {}
        league_name = (payload.get("league_name") or "").strip()
        uuid = (payload.get("uuid") or "").strip()

        if not league_name:
            return jsonify({"success": False, "error": "league_name is required"}), 400
        if not uuid:
            return jsonify({"success": False, "error": "uuid is required"}), 400

        user_doc_ref = users_ref.document(uuid)
        user_snap = user_doc_ref.get()
        if not user_snap.exists:
            return jsonify({"success": False, "error": "User not found"}), 404

        league_id = generate_league_id(league_name)
        while leagues_ref.document(league_id).get().exists:
            league_id = generate_league_id(league_name)

        now_iso = datetime.now(timezone.utc).isoformat()
        league_doc_ref = leagues_ref.document(league_id)

        league_obj = {
            "league_id": league_id,
            "league_name": league_name,
            "created_by": uuid,
            "created_at": now_iso,
            "users": {
                uuid: {
                    "joined_at": now_iso,
                    "role": "owner",
                }
            },
        }
        league_doc_ref.set(league_obj)

        user_data = user_snap.to_dict() or {}
        current_fav = (user_data.get("settings") or {}).get("favourite_league") or ""

        user_updates = {
            "leagues": {league_id: league_doc_ref},
        }
        if not current_fav:
            user_updates["settings"] = {"favourite_league": league_id}
            current_fav = league_id

        user_doc_ref.set(user_updates, merge=True)

        league_detail = build_league_detail(league_id, favourite_league_id=current_fav)
        return jsonify({"success": True, "league_id": league_id, "league": league_detail}), 201
    except Exception as e:
        traceback.print_exc()
        return jsonify({"success": False, "error": str(e)}), 500


@app.route("/join-league", methods=["POST"])
def join_league():
    """
    Add a user to an existing league in both `leagues/{league_id}.users` and `users/{uuid}.leagues`.
    Body: { "league_id": "...", "uuid": "..." }
    """
    try:
        payload = request.get_json(silent=True) or {}
        league_id = (payload.get("league_id") or "").strip()
        uuid = (payload.get("uuid") or "").strip()

        if not league_id or not uuid:
            return jsonify({"success": False, "error": "league_id and uuid are required"}), 400

        league_doc_ref = leagues_ref.document(league_id)
        league_snap = league_doc_ref.get()
        if not league_snap.exists:
            return jsonify({"success": False, "error": f"League '{league_id}' not found"}), 404

        user_doc_ref = users_ref.document(uuid)
        user_snap = user_doc_ref.get()
        if not user_snap.exists:
            return jsonify({"success": False, "error": "User not found"}), 404

        now_iso = datetime.now(timezone.utc).isoformat()
        league_data = league_snap.to_dict() or {}
        existing_members = extract_league_member_uuids(league_doc_ref, league_data)
        already_member = uuid in existing_members

        if not already_member:
            league_doc_ref.set(
                {"users": {uuid: {"joined_at": now_iso, "role": "member"}}},
                merge=True,
            )

        user_data = user_snap.to_dict() or {}
        current_fav = (user_data.get("settings") or {}).get("favourite_league") or ""
        user_updates = {"leagues": {league_id: league_doc_ref}}
        if not current_fav:
            user_updates["settings"] = {"favourite_league": league_id}
            current_fav = league_id

        user_doc_ref.set(user_updates, merge=True)

        league_detail = build_league_detail(league_id, favourite_league_id=current_fav)
        return jsonify(
            {
                "success": True,
                "already_member": already_member,
                "league": league_detail,
            }
        ), 200
    except Exception as e:
        traceback.print_exc()
        return jsonify({"success": False, "error": str(e)}), 500


@app.route("/leave-league", methods=["POST"])
def leave_league():
    """
    Remove a user from a league in both `leagues/{league_id}` and `users/{uuid}`.
    Body: { "league_id": "...", "uuid": "..." }
    """
    try:
        payload = request.get_json(silent=True) or {}
        league_id = (payload.get("league_id") or "").strip()
        uuid = (payload.get("uuid") or "").strip()

        if not league_id or not uuid:
            return jsonify({"success": False, "error": "league_id and uuid are required"}), 400

        league_doc_ref = leagues_ref.document(league_id)
        league_snap = league_doc_ref.get()
        if league_snap.exists:
            league_data = league_snap.to_dict() or {}
            league_updates = {f"users.{uuid}": DELETE_FIELD}
            if league_data.get(uuid) == "in league":
                league_updates[uuid] = DELETE_FIELD
            league_doc_ref.update(league_updates)
            # Also remove from optional subcollection if present
            subdoc_ref = league_doc_ref.collection("users").document(uuid)
            if subdoc_ref.get().exists:
                subdoc_ref.delete()

        remove_league_from_user_doc(uuid, league_id)

        return jsonify({"success": True}), 200
    except Exception as e:
        traceback.print_exc()
        return jsonify({"success": False, "error": str(e)}), 500


@app.route("/update-league", methods=["POST", "PUT"])
def update_league():
    """
    Update a league's settings (name). Only the league creator can edit.
    Body: { "uuid": "...", "league_id": "...", "league_name": "..." }
    """
    try:
        payload = request.get_json(silent=True) or {}
        uuid = (payload.get("uuid") or "").strip()
        league_id = (payload.get("league_id") or "").strip()
        league_name = (payload.get("league_name") or "").strip()

        if not uuid or not league_id:
            return jsonify({"success": False, "error": "uuid and league_id are required"}), 400
        if not league_name:
            return jsonify({"success": False, "error": "League name cannot be empty"}), 400

        league_doc_ref = leagues_ref.document(league_id)
        league_snap = league_doc_ref.get()
        if not league_snap.exists:
            return jsonify({"success": False, "error": f"League '{league_id}' not found"}), 404

        league_data = league_snap.to_dict() or {}
        if not is_league_owner(league_data, uuid):
            return jsonify({"success": False, "error": "Only the league creator can edit this league."}), 403

        league_doc_ref.update({"league_name": league_name})

        user_snap = users_ref.document(uuid).get()
        fav = ((user_snap.to_dict() or {}).get("settings") or {}).get("favourite_league") if user_snap.exists else ""
        league_detail = build_league_detail(league_id, favourite_league_id=fav)
        return jsonify({"success": True, "league": league_detail}), 200
    except Exception as e:
        traceback.print_exc()
        return jsonify({"success": False, "error": str(e)}), 500


@app.route("/remove-league-member", methods=["POST"])
def remove_league_member():
    """
    Remove a member from a league. Only the league creator can remove members.
    Body: { "uuid": "<creator_uuid>", "league_id": "...", "target_uuid": "<member_uuid>" }
    """
    try:
        payload = request.get_json(silent=True) or {}
        uuid = (payload.get("uuid") or "").strip()
        league_id = (payload.get("league_id") or "").strip()
        target_uuid = (payload.get("target_uuid") or "").strip()

        if not uuid or not league_id or not target_uuid:
            return jsonify({"success": False, "error": "uuid, league_id, and target_uuid are required"}), 400
        if target_uuid == uuid:
            return jsonify({"success": False, "error": "Use Leave League or Delete League instead."}), 400

        league_doc_ref = leagues_ref.document(league_id)
        league_snap = league_doc_ref.get()
        if not league_snap.exists:
            return jsonify({"success": False, "error": f"League '{league_id}' not found"}), 404

        league_data = league_snap.to_dict() or {}
        if not is_league_owner(league_data, uuid):
            return jsonify({"success": False, "error": "Only the league creator can remove members."}), 403

        league_updates = {f"users.{target_uuid}": DELETE_FIELD}
        if league_data.get(target_uuid) == "in league":
            league_updates[target_uuid] = DELETE_FIELD
        league_doc_ref.update(league_updates)

        subdoc_ref = league_doc_ref.collection("users").document(target_uuid)
        if subdoc_ref.get().exists:
            subdoc_ref.delete()

        remove_league_from_user_doc(target_uuid, league_id)

        user_snap = users_ref.document(uuid).get()
        fav = ((user_snap.to_dict() or {}).get("settings") or {}).get("favourite_league") if user_snap.exists else ""
        league_detail = build_league_detail(league_id, favourite_league_id=fav)
        return jsonify({"success": True, "league": league_detail}), 200
    except Exception as e:
        traceback.print_exc()
        return jsonify({"success": False, "error": str(e)}), 500


@app.route("/delete-league", methods=["POST", "DELETE"])
def delete_league():
    """
    Delete a league and remove it from all members. Only the league creator can delete.
    Body: { "uuid": "<creator_uuid>", "league_id": "..." }
    """
    try:
        payload = request.get_json(silent=True) or {}
        uuid = (payload.get("uuid") or request.args.get("uuid") or "").strip()
        league_id = (payload.get("league_id") or request.args.get("league_id") or "").strip()

        if not uuid or not league_id:
            return jsonify({"success": False, "error": "uuid and league_id are required"}), 400

        league_doc_ref = leagues_ref.document(league_id)
        league_snap = league_doc_ref.get()
        if not league_snap.exists:
            return jsonify({"success": False, "error": f"League '{league_id}' not found"}), 404

        league_data = league_snap.to_dict() or {}
        if not is_league_owner(league_data, uuid):
            return jsonify({"success": False, "error": "Only the league creator can delete this league."}), 403

        member_uuids = extract_league_member_uuids(league_doc_ref, league_data)
        for member_uid in member_uuids:
            remove_league_from_user_doc(member_uid, league_id)

        # Clean up optional subcollection docs before deleting the league doc
        for subdoc in league_doc_ref.collection("users").stream():
            subdoc.reference.delete()

        league_doc_ref.delete()
        return jsonify({"success": True, "deleted_league_id": league_id}), 200
    except Exception as e:
        traceback.print_exc()
        return jsonify({"success": False, "error": str(e)}), 500


@app.route("/set-favourite-league", methods=["POST"])
def set_favourite_league():
    """Set a user's favourite league in `users/{uuid}.settings.favourite_league`."""
    try:
        payload = request.get_json(silent=True) or {}
        uuid = (payload.get("uuid") or "").strip()
        league_id = (payload.get("league_id") or "").strip()

        if not uuid:
            return jsonify({"success": False, "error": "uuid is required"}), 400

        users_ref.document(uuid).set(
            {"settings": {"favourite_league": league_id}},
            merge=True,
        )
        return jsonify({"success": True, "favourite_league": league_id}), 200
    except Exception as e:
        traceback.print_exc()
        return jsonify({"success": False, "error": str(e)}), 500


@app.route("/plate-found", methods=["POST"])
def plate_found():
    """
    Record a found plate in `users/{uuid}/plates/{plate_num}`.
    Body: { "uuid": "...", "plate_info": { "plate_num": "001", "date": "YYYY-MM-DD", "notes": "...", "img": "..." } }
    """
    try:
        payload = request.get_json(silent=True) or {}
        uuid = (payload.get("uuid") or "").strip()
        plate_info = payload.get("plate_info") or {}

        if not uuid:
            return jsonify({"success": False, "error": "uuid is required"}), 400
        if not plate_info or plate_info.get("plate_num") is None:
            return jsonify({"success": False, "error": "plate_info.plate_num is required"}), 400

        try:
            plate_num = format_plate_num(plate_info["plate_num"])
        except ValueError as ve:
            return jsonify({"success": False, "error": str(ve)}), 400

        existing_plates = get_user_plates_list(uuid)
        progress = compute_plate_progress(existing_plates)
        if progress["completed"]:
            return jsonify({"success": False, "error": "All plates (001-999) have already been found!"}), 400
        if plate_num != progress["next_plate"]:
            return jsonify(
                {
                    "success": False,
                    "error": f"Plates must be logged in order. Expected plate {progress['next_plate']}, got {plate_num}.",
                }
            ), 400

        img = (plate_info.get("img") or "").strip()
        if "fakepath" in img.lower():
            img = ""

        clean_plate = {
            "plate_num": plate_num,
            "date": normalize_date_str(plate_info.get("date")) or datetime.now(timezone.utc).strftime("%Y-%m-%d"),
            "notes": (plate_info.get("notes") or "").strip(),
            "img": img,
        }

        user_ref = users_ref.document(uuid)
        user_ref.collection("plates").document(plate_num).set(clean_plate)

        updated_plates = existing_plates + [clean_plate]
        new_progress = compute_plate_progress(updated_plates)

        return jsonify(
            {
                "success": True,
                "plate_added": clean_plate,
                "progress": new_progress,
            }
        ), 200
    except Exception as e:
        traceback.print_exc()
        return jsonify({"success": False, "error": str(e)}), 500


@app.route("/update-plate", methods=["POST", "PUT"])
def update_plate():
    """
    Update date, notes, or photo of an already-found plate without breaking sequential order.
    Body: { "uuid": "...", "plate_info": { "plate_num": "001", "date": "YYYY-MM-DD", "notes": "...", "img": "..." } }
    """
    try:
        payload = request.get_json(silent=True) or {}
        uuid = (payload.get("uuid") or "").strip()
        plate_info = payload.get("plate_info") or {}

        if not uuid:
            return jsonify({"success": False, "error": "uuid is required"}), 400
        if not plate_info or plate_info.get("plate_num") is None:
            return jsonify({"success": False, "error": "plate_info.plate_num is required"}), 400

        try:
            plate_num = format_plate_num(plate_info["plate_num"])
        except ValueError as ve:
            return jsonify({"success": False, "error": str(ve)}), 400

        existing_plates = get_user_plates_list(uuid)
        existing_map = {p["plate_num"]: p for p in existing_plates}
        if plate_num not in existing_map:
            return jsonify({"success": False, "error": f"Plate {plate_num} has not been logged yet."}), 404

        prev_plate = existing_map[plate_num]
        new_date = normalize_date_str(plate_info.get("date")) or prev_plate.get("date") or datetime.now(timezone.utc).strftime("%Y-%m-%d")
        new_notes = (plate_info.get("notes") or "").strip() if "notes" in plate_info else (prev_plate.get("notes") or "")
        new_img = (plate_info.get("img") or "").strip() if "img" in plate_info else (prev_plate.get("img") or "")
        if "fakepath" in new_img.lower():
            new_img = ""

        clean_plate = {
            "plate_num": plate_num,
            "date": new_date,
            "notes": new_notes,
            "img": new_img,
        }

        user_ref = users_ref.document(uuid)
        user_ref.collection("plates").document(plate_num).set(clean_plate)

        # Clean up replaced/removed photo if it belonged to this user
        prev_img = prev_plate.get("img") or ""
        if prev_img and prev_img != new_img:
            cleanup_uploaded_photo(uuid, prev_img)

        # Keep legacy plates array in sync if it contained this plate
        user_snap = user_ref.get()
        if user_snap.exists:
            legacy = (user_snap.to_dict() or {}).get("plates")
            if isinstance(legacy, list):
                changed = False
                updated_legacy = []
                for p in legacy:
                    if isinstance(p, dict) and str(p.get("plate_num", "")).zfill(3) == plate_num:
                        updated_legacy.append(clean_plate)
                        changed = True
                    else:
                        updated_legacy.append(p)
                if changed:
                    user_ref.update({"plates": updated_legacy})

        updated_plates = [
            clean_plate if p["plate_num"] == plate_num else p
            for p in existing_plates
        ]
        return jsonify(
            {
                "success": True,
                "plate_updated": clean_plate,
                "progress": compute_plate_progress(updated_plates),
            }
        ), 200
    except Exception as e:
        traceback.print_exc()
        return jsonify({"success": False, "error": str(e)}), 500


@app.route("/delete-last-plate", methods=["POST", "DELETE"])
def delete_last_plate():
    """Undo the most recently found plate so sequential order (001-999) remains valid."""
    try:
        payload = request.get_json(silent=True) or {}
        uuid = (payload.get("uuid") or request.args.get("uuid") or "").strip()
        if not uuid:
            return jsonify({"success": False, "error": "uuid is required"}), 400

        plates = get_user_plates_list(uuid)
        if not plates:
            return jsonify({"success": False, "error": "No plates to delete"}), 400

        last_plate = plates[-1]
        plate_num = last_plate["plate_num"]
        user_ref = users_ref.document(uuid)
        user_ref.collection("plates").document(plate_num).delete()

        # Best-effort cleanup of uploaded plate photo
        cleanup_uploaded_photo(uuid, last_plate.get("img"))

        # Also clean from legacy array if it existed there
        user_snap = user_ref.get()
        if user_snap.exists:
            legacy = (user_snap.to_dict() or {}).get("plates")
            if isinstance(legacy, list):
                filtered = [
                    p for p in legacy
                    if not (isinstance(p, dict) and str(p.get("plate_num", "")).zfill(3) == plate_num)
                ]
                if len(filtered) != len(legacy):
                    user_ref.update({"plates": filtered})

        remaining = plates[:-1]
        return jsonify(
            {
                "success": True,
                "deleted_plate": plate_num,
                "progress": compute_plate_progress(remaining),
            }
        ), 200
    except Exception as e:
        traceback.print_exc()
        return jsonify({"success": False, "error": str(e)}), 500


@app.errorhandler(413)
def handle_file_too_large(_err):
    return jsonify({"success": False, "error": "Photo is too large. Maximum size is 10 MB."}), 413


@app.route("/upload-plate-photo", methods=["POST"])
def upload_plate_photo():
    """
    Upload a spotted plate photo to Firebase Storage and return its download URL.
    Multipart form-data fields: `file` (image), `uuid`, and optional `plate_num`.
    """
    try:
        uid = (request.form.get("uuid") or "").strip()
        if not uid or "/" in uid or ".." in uid:
            return jsonify({"success": False, "error": "A valid uuid is required"}), 400

        if "file" not in request.files:
            return jsonify({"success": False, "error": "No photo file provided"}), 400

        photo = request.files["file"]
        if not photo or not photo.filename:
            return jsonify({"success": False, "error": "Please choose a photo to upload"}), 400

        raw_content_type = (photo.mimetype or "").split(";", 1)[0].strip().lower()
        ext = ALLOWED_IMAGE_TYPES.get(raw_content_type)
        if not ext:
            # Fallback to filename extension if browser sent generic/empty mimetype
            filename_ext = os.path.splitext(photo.filename)[1].lower().lstrip(".")
            ext_to_mime = {
                "jpg": ("jpg", "image/jpeg"),
                "jpeg": ("jpg", "image/jpeg"),
                "png": ("png", "image/png"),
                "webp": ("webp", "image/webp"),
                "gif": ("gif", "image/gif"),
                "heic": ("heic", "image/heic"),
                "heif": ("heif", "image/heif"),
                "avif": ("avif", "image/avif"),
            }
            if filename_ext in ext_to_mime:
                ext, raw_content_type = ext_to_mime[filename_ext]
            else:
                return jsonify(
                    {
                        "success": False,
                        "error": "Unsupported file type. Please upload a JPG, PNG, WebP, GIF, or HEIC image.",
                    }
                ), 400

        file_bytes = photo.read(MAX_PHOTO_BYTES + 1)
        if not file_bytes:
            return jsonify({"success": False, "error": "Uploaded file is empty"}), 400
        if len(file_bytes) > MAX_PHOTO_BYTES:
            return jsonify({"success": False, "error": "Photo is too large. Maximum size is 10 MB."}), 413

        raw_plate_num = (request.form.get("plate_num") or "").strip()
        plate_prefix = ""
        if raw_plate_num:
            try:
                plate_prefix = f"{format_plate_num(raw_plate_num)}_"
            except (ValueError, TypeError):
                plate_prefix = ""

        timestamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
        unique_suffix = secrets.token_hex(6)
        blob_path = f"plates/{uid}/{plate_prefix}{timestamp}_{unique_suffix}.{ext}"

        download_token = str(uuid_lib.uuid4())
        bucket = storage.bucket(STORAGE_BUCKET)
        blob = bucket.blob(blob_path)
        blob.metadata = {"firebaseStorageDownloadTokens": download_token}
        blob.cache_control = "public, max-age=31536000"
        blob.upload_from_string(file_bytes, content_type=raw_content_type)

        encoded_path = quote(blob_path, safe="")
        download_url = (
            f"https://firebasestorage.googleapis.com/v0/b/{bucket.name}"
            f"/o/{encoded_path}?alt=media&token={download_token}"
        )

        return jsonify(
            {
                "success": True,
                "url": download_url,
                "path": blob_path,
                "bucket": bucket.name,
            }
        ), 201
    except Exception as e:
        traceback.print_exc()
        return jsonify({"success": False, "error": f"Could not upload photo: {e}"}), 500


@app.route("/get-full-plate-history", methods=["GET"])
def read_plate_history():
    """Fetch a user's sorted plate history from `users/{uuid}/plates`."""
    try:
        uuid = (request.args.get("uuid") or "").strip()
        if not uuid:
            return jsonify({"success": False, "error": "please include uuid in query params"}), 400

        plate_history = get_user_plates_list(uuid)
        return jsonify(plate_history), 200
    except Exception as e:
        traceback.print_exc()
        return jsonify({"success": False, "error": str(e)}), 500


@app.route("/get-user-leagues", methods=["GET"])
def read_user_leagues():
    """
    Fetch all leagues a user belongs to, including every member and the plate
    each member is currently looking for.
    Query params: uuid
    """
    try:
        uuid = (request.args.get("uuid") or "").strip()
        if not uuid:
            return jsonify({"success": False, "error": "please include uuid in query params"}), 400

        user_snap = users_ref.document(uuid).get()
        if not user_snap.exists:
            return jsonify({"success": True, "favourite_league": "", "leagues": []}), 200

        user_data = user_snap.to_dict() or {}
        favourite_league = (user_data.get("settings") or {}).get("favourite_league") or ""
        league_ids = extract_league_ids(user_data.get("leagues"))

        leagues = []
        for lid in league_ids:
            detail = build_league_detail(lid, favourite_league_id=favourite_league)
            if detail:
                leagues.append(detail)

        # Put favourite league first, then sort alphabetically by name
        leagues.sort(key=lambda lg: (not lg["is_favourite"], lg["league_name"].lower()))

        return jsonify(
            {
                "success": True,
                "favourite_league": favourite_league,
                "leagues": leagues,
            }
        ), 200
    except Exception as e:
        traceback.print_exc()
        return jsonify({"success": False, "error": str(e)}), 500


@app.route("/get-users-friends", methods=["GET"])
def read_users_friends():
    """
    Fetch all league-mates grouped by league_id for a given user.
    Query params: uuid
    """
    try:
        uuid = (request.args.get("uuid") or "").strip()
        if not uuid:
            return jsonify({"success": False, "error": "please include uuid in query params"}), 400

        user_snap = users_ref.document(uuid).get()
        if not user_snap.exists:
            return jsonify({"success": True, "leagues": {}}), 200

        user_data = user_snap.to_dict() or {}
        favourite_league = (user_data.get("settings") or {}).get("favourite_league") or ""
        league_ids = extract_league_ids(user_data.get("leagues"))

        leagues_by_id = {}
        for lid in league_ids:
            detail = build_league_detail(lid, favourite_league_id=favourite_league)
            if detail:
                leagues_by_id[lid] = detail

        return jsonify({"success": True, "leagues": leagues_by_id}), 200
    except Exception as e:
        traceback.print_exc()
        return jsonify({"success": False, "error": str(e)}), 500


@app.route("/get-user-profile", methods=["GET"])
def read_user_profile():
    """
    Fetch a user's profile, league IDs, settings, plates, and current target plate.
    Query params: uuid
    """
    try:
        uuid = (request.args.get("uuid") or "").strip()
        if not uuid:
            return jsonify({"success": False, "error": "please include uuid in query params"}), 400

        user_snap = users_ref.document(uuid).get()
        if not user_snap.exists:
            return jsonify({"success": False, "error": "User not found"}), 404

        user_data = user_snap.to_dict() or {}
        plates = get_user_plates_list(uuid, user_data=user_data)
        progress = compute_plate_progress(plates)
        general = user_data.get("general_info") or {}
        name = (general.get("name") or "").strip()
        username = (general.get("username") or "").strip()
        email = (general.get("email") or "").strip()

        profile = {
            "uuid": uuid,
            "general_info": {
                "name": name,
                "username": username,
                "email": email,
            },
            "display_name": name or username or (email.split("@")[0] if email else uuid[:8]),
            "leagues": extract_league_ids(user_data.get("leagues")),
            "settings": serialize_value(user_data.get("settings") or {"favourite_league": ""}),
            "plates": plates,
            **progress,
        }
        return jsonify(profile), 200
    except Exception as e:
        traceback.print_exc()
        return jsonify({"success": False, "error": str(e)}), 500


@app.route("/get-league-info", methods=["GET"])
def read_league_info():
    """
    Fetch a single league's metadata and member standings with each member's target plate.
    Query params: league_id
    """
    try:
        league_id = (request.args.get("league_id") or "").strip()
        if not league_id:
            return jsonify({"success": False, "error": "please include league_id in query params"}), 400

        detail = build_league_detail(league_id)
        if not detail:
            return jsonify({"success": False, "error": f"League '{league_id}' not found"}), 404

        return jsonify({"success": True, **detail}), 200
    except Exception as e:
        traceback.print_exc()
        return jsonify({"success": False, "error": str(e)}), 500


if __name__ == "__main__":
    port = int(os.environ.get("PORT", 8080))
    app.run(debug=True, port=port)
