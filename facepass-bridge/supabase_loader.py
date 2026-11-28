"""
Supabase REST loader for NITEK Facepass Kiosk Bridge.
Uses zero external cloud SDKs (stdlib urllib) so it deploys effortlessly on PC & reTerminal DM.
"""

import json
import os
import urllib.error
import urllib.request
from typing import Any, Dict, List, Optional, Tuple

import numpy as np

from facepass_core.logger import logger

DEFAULT_SUPABASE_URL = "https://iddzqynagemldsykkitq.supabase.co"


def load_env_file(env_path: str) -> Dict[str, str]:
    values: Dict[str, str] = {}
    if not os.path.exists(env_path):
        return values
    with open(env_path, "r", encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            values[k.strip()] = v.strip().strip('"').strip("'")
    return values


def _extract_valid_vectors(descriptor: Any) -> List[Tuple[str, np.ndarray]]:
    if not isinstance(descriptor, dict):
        return []
    if descriptor.get("engine") != "facepass_sface_v1":
        return []
    raw_list = descriptor.get("templates")
    if not isinstance(raw_list, list):
        return []

    vectors: List[Tuple[str, np.ndarray]] = []
    for item in raw_list:
        if not isinstance(item, dict):
            continue
        vec_raw = item.get("vector")
        if not isinstance(vec_raw, list) or len(vec_raw) != 128:
            continue
        vec = np.asarray(vec_raw, dtype=np.float32)
        norm = float(np.linalg.norm(vec))
        if norm > 1e-6:
            vec = vec / norm
            vectors.append((str(item.get("category") or "normal"), vec))
    return vectors


class SupabaseTemplateLoader:
    def __init__(
        self,
        supabase_url: Optional[str] = None,
        secret_key: Optional[str] = None,
        publishable_key: Optional[str] = None,
    ):
        env_dir = os.path.dirname(os.path.abspath(__file__))
        dotenv = load_env_file(os.path.join(env_dir, ".env"))

        self.supabase_url = (
            supabase_url
            or os.environ.get("FACEPASS_SUPABASE_URL")
            or dotenv.get("FACEPASS_SUPABASE_URL")
            or DEFAULT_SUPABASE_URL
        ).rstrip("/")
        self.secret_key = (
            secret_key
            or os.environ.get("FACEPASS_SUPABASE_SECRET_KEY")
            or dotenv.get("FACEPASS_SUPABASE_SECRET_KEY")
            or ""
        )
        self.publishable_key = (
            publishable_key
            or os.environ.get("FACEPASS_SUPABASE_PUBLISHABLE_KEY")
            or dotenv.get("FACEPASS_SUPABASE_PUBLISHABLE_KEY")
            or ""
        )

    def _rest_get(self, path_and_query: str) -> Tuple[int, Any]:
        keys_to_try = [k for k in [self.secret_key, self.publishable_key] if k]
        last_err = ""
        for idx, api_key in enumerate(keys_to_try):
            req = urllib.request.Request(
                f"{self.supabase_url}/rest/v1/{path_and_query}",
                headers={
                    "apikey": api_key,
                    "Accept": "application/json",
                },
                method="GET",
            )
            try:
                with urllib.request.urlopen(req, timeout=8.0) as resp:
                    body = json.loads(resp.read().decode("utf-8"))
                    return resp.status, body
            except urllib.error.HTTPError as e:
                last_err = f"HTTP {e.code}"
                if e.code == 401 and idx == 0 and len(keys_to_try) > 1:
                    logger.warning(
                        "Secret key returned 401 on %s; falling back to publishable key.",
                        self.supabase_url,
                    )
                    continue
                try:
                    err_json = json.loads(e.read().decode("utf-8"))
                    return e.code, err_json
                except Exception:
                    return e.code, {"message": str(e)}
            except Exception as e:
                last_err = str(e)
        return 0, {"message": last_err or "No API key configured"}

    def fetch_enrolled_subjects(self) -> List[Dict[str, Any]]:
        subjects: Dict[str, Dict[str, Any]] = {}

        # 1. Try dedicated facepass_profiles table first
        status, rows = self._rest_get("facepass_profiles?select=*")
        if status == 200 and isinstance(rows, list):
            for row in rows:
                vecs = _extract_valid_vectors({
                    "engine": row.get("engine_version") or "facepass_sface_v1",
                    "templates": row.get("templates") or [],
                })
                if not vecs:
                    continue
                key = f"{row.get('subject_type')}:{row.get('subject_id')}"
                subjects[key] = {
                    "subject_type": row.get("subject_type"),
                    "subject_id": str(row.get("subject_id")),
                    "code": row.get("subject_code") or "",
                    "event_id": row.get("event_id"),
                    "full_name": row.get("full_name") or "",
                    "subtitle": row.get("class_or_company") or "",
                    "vectors": [v for _, v in vecs],
                    "categories": [c for c, _ in vecs],
                }

        # 2. Merge active club_members.face_descriptor (mirrors & pre-migration fallback)
        c_status, c_rows = self._rest_get(
            "club_members?select=id,member_code,full_name,class_name,status,face_descriptor&status=eq.active"
        )
        if c_status == 200 and isinstance(c_rows, list):
            for m in c_rows:
                key = f"club_member:{m.get('id')}"
                if key in subjects:
                    continue
                vecs = _extract_valid_vectors(m.get("face_descriptor"))
                if not vecs:
                    continue
                subjects[key] = {
                    "subject_type": "club_member",
                    "subject_id": str(m.get("id")),
                    "code": m.get("member_code") or "",
                    "event_id": None,
                    "full_name": m.get("full_name") or "",
                    "subtitle": m.get("class_name") or "Thành viên CLB",
                    "vectors": [v for _, v in vecs],
                    "categories": [c for c, _ in vecs],
                }

        return list(subjects.values())
