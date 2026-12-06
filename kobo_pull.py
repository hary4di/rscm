#!/usr/bin/env python3
"""
RSCM - penarik data KoboToolbox -> XLSX (satu berkas, satu sheet per survei).

Empat survei RSCM tersebar di beberapa akun Kobo (karena akun sebelumnya kena
limit). Alat ini menarik SEMUA submission tiap form, menerjemahkan kode
select_one/select_multiple menjadi label, menggabungkan form kembar antar-akun,
lalu menulis satu berkas Excel siap olah.

Perintah:
  python kobo_pull.py                 # tarik semua survei -> output/*.xlsx
  python kobo_pull.py --survey pegawai
  python kobo_pull.py --cek           # hanya cek koneksi + jumlah submission
  python kobo_pull.py --offline       # pakai cache output/raw/ (tanpa hit API)
  python kobo_pull.py --kode          # tulis kode mentah, bukan label
  python kobo_pull.py --out berkas.xlsx
  python kobo_pull.py --simpan 30     # sisakan 30 XLSX terbaru

Hanya SATU tarikan boleh jalan pada satu waktu; yang kedua berhenti dengan
pesan jelas. Lihat KunciTarikan.

Env (lihat .env.example):
  KOBO_TOKEN_<ALIAS>   token API per akun; ALIAS = kolom "account" di
                       config/surveys.json (mis. KOBO_TOKEN_SPI02)
  KOBO_BASE_URL        opsional, default dari config/surveys.json
"""
from __future__ import annotations

import argparse
import json
import logging
import os
import re
import sys
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path

import requests
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry

from openpyxl import Workbook
from openpyxl.cell import WriteOnlyCell
from openpyxl.cell.cell import ILLEGAL_CHARACTERS_RE
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter

try:
    from dotenv import load_dotenv
except ImportError:                                    # dotenv opsional
    def load_dotenv(*_a, **_k):
        return False

ROOT = Path(__file__).resolve().parent
CONFIG_PATH = ROOT / "config" / "surveys.json"
# Folder data bisa ditaruh di luar pohon kode (dipakai di VPS: deploy menghapus
# dan menulis ulang pohon kode, cache tarikan dan XLSX tidak boleh ikut hilang).
OUTPUT_DIR = Path(os.getenv("RSCM_DATA_DIR") or (ROOT / "output"))
RAW_DIR = OUTPUT_DIR / "raw"
WIB = timezone(timedelta(hours=7))

HTML_TAG_RE = re.compile(r"<[^>]+>")
XL_MAX_CELL = 32767

# metadata Kobo yang ditulis di depan tiap sheet
META_COLUMNS = [
    ("_akun", "Akun Kobo sumber baris"),
    ("_form_uid", "UID form Kobo sumber baris"),
    ("_id", "ID submission (unik per form)"),
    ("_uuid", "UUID submission"),
    ("waktu_submit_wib", "Waktu submit, WIB (UTC+7)"),
    ("_submission_time", "Waktu submit mentah dari Kobo (UTC)"),
    ("_validation_status", "Status validasi di Kobo"),
    ("_submitted_by", "Akun pengirim"),
    ("__version__", "Versi form saat submit"),
]

# kunci data Kobo yang tidak diikutkan sebagai kolom (teknis / bukan jawaban)
SKIP_DATA_KEYS = {
    "_attachments", "_geolocation", "_notes", "_tags", "_status", "_xform_id_string",
    "_xform_id", "formhub/uuid", "meta/instanceID", "meta/deprecatedID", "meta/rootUuid",
    "meta/instanceName", "_bamboo_dataset_id", "_submitted_by", "_validation_status",
    "_submission_time", "_id", "_uuid", "__version__", "_version_", "_media_count",
    "_total_media", "_media_all_received", "_supplementalDetails",
}

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s | %(levelname)-7s | %(message)s",
    datefmt="%H:%M:%S",
)
log = logging.getLogger("kobo_pull")


# --------------------------------------------------------------------------- #
# Util
# --------------------------------------------------------------------------- #
def now_wib() -> datetime:
    return datetime.now(WIB)


def clean_label(value) -> str:
    """Ambil string label dari bentuk list/dict/str Kobo, buang tag HTML."""
    if value is None:
        return ""
    if isinstance(value, list):
        value = value[0] if value else ""
    if isinstance(value, dict):
        value = next(iter(value.values()), "") if value else ""
    text = HTML_TAG_RE.sub("", str(value))
    return " ".join(text.split()).strip()


def utc_to_wib(raw: str) -> datetime | None:
    """'2026-11-20T03:12:45' / '...+00:00' / '...Z' -> datetime WIB."""
    if not raw:
        return None
    text = str(raw).strip().replace("Z", "+00:00")
    try:
        dt = datetime.fromisoformat(text)
    except ValueError:
        return None
    if dt.tzinfo is None:                       # Kobo kirim UTC tanpa offset
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(WIB)


def make_session() -> requests.Session:
    session = requests.Session()
    retry = Retry(
        total=6,
        backoff_factor=2,                       # 0,2,4,8,16,32s
        status_forcelist=(429, 500, 502, 503, 504),
        allowed_methods=frozenset({"GET"}),
        respect_retry_after_header=True,
        raise_on_status=False,
    )
    adapter = HTTPAdapter(max_retries=retry)
    session.mount("https://", adapter)
    session.mount("http://", adapter)
    session.headers["User-Agent"] = "RSCM-kobo-pull/1.0"
    return session


def token_for(account: str) -> str:
    env_key = "KOBO_TOKEN_" + re.sub(r"[^A-Z0-9_]", "_", account.upper())
    token = (os.getenv(env_key) or "").strip()
    if not token:
        raise SystemExit(
            f"No token for account '{account}'. Set {env_key} in the .env file "
            f"(see .env.example)."
        )
    return token


# --------------------------------------------------------------------------- #
# KoboToolbox API
# --------------------------------------------------------------------------- #
def kobo_headers(token: str) -> dict:
    return {"Authorization": f"Token {token}"}


def fetch_asset(session, base_url, uid, token) -> dict:
    url = f"{base_url}/api/v2/assets/{uid}/?format=json"
    resp = session.get(url, headers=kobo_headers(token), timeout=90)
    if resp.status_code != 200:
        raise RuntimeError(
            f"Could not fetch form {uid}: HTTP {resp.status_code} - {resp.text[:200]}"
        )
    return resp.json()


def fetch_all_submissions(session, base_url, uid, token) -> list[dict]:
    """Tarik SEMUA submission, ikut pagination `next`."""
    url = (
        f"{base_url}/api/v2/assets/{uid}/data/"
        f"?format=json&sort=%7B%22_id%22%3A1%7D"
    )
    results: list[dict] = []
    page = 0
    while url:
        resp = session.get(url, headers=kobo_headers(token), timeout=180)
        if resp.status_code != 200:
            raise RuntimeError(
                f"Could not fetch data for {uid} page {page + 1}: "
                f"HTTP {resp.status_code} - {resp.text[:200]}"
            )
        payload = resp.json()
        batch = payload.get("results", []) or []
        results.extend(batch)
        page += 1
        log.info("      page %d: +%d rows (total %d)", page, len(batch), len(results))
        url = payload.get("next")
        if url:
            time.sleep(0.3)                     # sopan terhadap rate limit Kobo
    return results


# --------------------------------------------------------------------------- #
# Skema form -> daftar field + peta label
# --------------------------------------------------------------------------- #
def walk_schema(survey_elements: list[dict]) -> list[dict]:
    """Jalani elemen survey, kembalikan field pembawa data dengan path grup.

    Tiap item: {path, name, type, label, list_name, in_repeat}
    """
    stack: list[str] = []
    repeat_depth = 0
    fields: list[dict] = []
    for q in survey_elements or []:
        qtype = (q.get("type") or "").strip()
        name = q.get("name") or ""
        parts = qtype.split()
        kind = parts[0] if parts else ""

        if kind.startswith("begin_"):
            stack.append(name)
            if kind == "begin_repeat":
                repeat_depth += 1
            continue
        if kind.startswith("end_"):
            if stack:
                stack.pop()
            if kind == "end_repeat":
                repeat_depth = max(0, repeat_depth - 1)
            continue
        if not name or kind in ("note", ""):
            continue

        list_name = ""
        if kind in ("select_one", "select_multiple"):
            list_name = (parts[1].strip() if len(parts) > 1
                         else (q.get("select_from_list_name") or "")).strip()

        fields.append({
            "path": "/".join(stack + [name]),
            "name": name,
            "type": kind,
            "label": clean_label(q.get("label")) or name,
            "list_name": list_name,
            "in_repeat": repeat_depth > 0,
        })
    return fields


def build_choices(content: dict) -> dict[str, dict[str, str]]:
    choices: dict[str, dict[str, str]] = {}
    for c in content.get("choices") or []:
        list_name = c.get("list_name")
        if not list_name:
            continue
        value = "" if c.get("name") is None else str(c["name"]).strip()
        label = clean_label(c.get("label")) or value
        choices.setdefault(list_name, {})[value] = label
    return choices


# --------------------------------------------------------------------------- #
# Pengambilan satu sumber (form) + cache
# --------------------------------------------------------------------------- #
def raw_path(survey_key: str, account: str, uid: str) -> Path:
    return RAW_DIR / f"{survey_key}__{account}__{uid}.json"


def load_source(session, base_url, survey_key, src, offline: bool) -> dict:
    account, uid = src["account"], src["uid"]
    cache = raw_path(survey_key, account, uid)

    if offline:
        if not cache.exists():
            raise SystemExit(f"--offline was given but there is no cache: {cache}")
        data = json.loads(cache.read_text(encoding="utf-8"))
        log.info("    %s/%s: %d rows from cache (%s)",
                 account, uid, len(data["submissions"]), data.get("fetched_at", "?"))
        return data

    token = token_for(account)
    asset = fetch_asset(session, base_url, uid, token)
    log.info("    %s/%s: form '%s', Kobo claims %s submissions",
             account, uid, asset.get("name"),
             asset.get("deployment__submission_count"))
    submissions = fetch_all_submissions(session, base_url, uid, token)

    data = {
        "fetched_at": now_wib().isoformat(timespec="seconds"),
        "account": account,
        "uid": uid,
        "form_name": asset.get("name"),
        "owner": asset.get("owner__username"),
        "claimed_count": asset.get("deployment__submission_count"),
        "content": asset.get("content") or {},
        "submissions": submissions,
    }
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    cache.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    return data


# --------------------------------------------------------------------------- #
# Penyatuan skema antar-akun untuk satu survei
# --------------------------------------------------------------------------- #
LEADING_NUM_RE = re.compile(r"^\s*(-?\d+)")


def numeric_scale_note(list_name: str, options: dict[str, str], kolom: list[str]) -> dict | None:
    """Kenali daftar pilihan yang sebenarnya skala angka, dan apakah kodenya geser.

    Jebakan nyata di form RSCM: list PUAS10 memakai kode 1..11 untuk nilai
    skala 0..10. Merata-ratakan kode Kobo akan menaikkan skor satu poin penuh.
    """
    if len(options) < 4:
        return None
    pairs = []
    for code, label in options.items():
        m = LEADING_NUM_RE.match(str(label))
        if not m:
            return None                      # ada label non-angka -> bukan skala
        pairs.append((code, m.group(1)))
    geser = [(c, v) for c, v in pairs if str(c).strip() != v]
    if not geser:
        return None
    contoh = "; ".join(f"kode {c} = nilai {v}" for c, v in pairs[:3])
    ujung = [lbl for lbl in options.values() if not str(lbl).strip().isdigit()]
    return {
        "jenis": "SKALA ANGKA - kode bergeser dari nilai",
        "kolom": f"daftar pilihan '{list_name}' ({len(kolom)} kolom: "
                 f"{', '.join(kolom[:6])}{', ...' if len(kolom) > 6 else ''})",
        "rincian": f"{contoh}; ... ({len(geser)} dari {len(pairs)} kode bergeser)"
                   + (f" | label ujung skala berisi teks: {ujung[:2]}" if ujung else ""),
        "dampak": "Berkas ini menulis NILAI SKALA (label), bukan kode. Jangan "
                  "merata-ratakan kode mentah Kobo - hasilnya akan terlalu tinggi. "
                  "Dua label ujung skala bukan angka murni, bersihkan sebelum "
                  "menghitung rata-rata.",
    }


def merge_survey(survey: dict, sources: list[dict]) -> dict:
    """Satukan field + peta label dari beberapa form kembar.

    Kunci kolom = nama variabel TANPA path grup. Nama variabel XLSForm wajib
    unik dalam satu form, sementara form kembar RSCM menaruh pertanyaan yang
    sama di grup berbeda (Group_S/S1 di satu akun, Group_S1/S1 di akun lain).
    Memakai path penuh sebagai kunci akan memecah satu pertanyaan menjadi dua
    kolom yang masing-masing setengah kosong.
    """
    notes: list[dict] = []
    fields_by_key: dict[str, dict] = {}
    order: list[str] = []
    # list_name -> {account: {value: label}}
    list_variants: dict[str, dict[str, dict[str, str]]] = {}
    # key -> {account: list_name}
    key_lists: dict[str, dict[str, str]] = {}
    per_source_keys: dict[str, set[str]] = {}

    for src in sources:
        account = src["account"]
        content = src["content"]
        fields = walk_schema(content.get("survey") or [])
        seen_here: dict[str, str] = {}
        per_source_keys[account] = set()

        for f in fields:
            key = f["path"].rsplit("/", 1)[-1]
            if key in seen_here:            # jangan berasumsi unik - buktikan
                notes.append({
                    "jenis": "Nama variabel kembar dalam satu form",
                    "kolom": key,
                    "rincian": f"{account}: {seen_here[key]} dan {f['path']}",
                    "dampak": "Hanya kemunculan pertama yang dipakai - PERIKSA MANUAL.",
                })
                continue
            seen_here[key] = f["path"]
            per_source_keys[account].add(key)

            if key not in fields_by_key:
                entry = dict(f)
                entry["key"] = key
                entry["paths"] = {account: f["path"]}
                fields_by_key[key] = entry
                order.append(key)
            else:
                prev = fields_by_key[key]
                prev["paths"][account] = f["path"]
                if prev["type"] != f["type"]:
                    notes.append({
                        "jenis": "Tipe pertanyaan beda antar-akun",
                        "kolom": key,
                        "rincian": f"{prev['type']} vs {f['type']} ({account})",
                        "dampak": "Nilai tetap disatukan; peta label digabung dari "
                                  "akun yang mendeklarasikan daftar pilihan.",
                    })
                    # tipe select lebih informatif daripada hidden/text
                    if f["type"].startswith("select_") and not prev["type"].startswith("select_"):
                        prev["type"] = f["type"]
                        prev["label"] = f["label"] or prev["label"]
                if f["list_name"]:
                    prev["list_name"] = prev["list_name"] or f["list_name"]
                if not prev.get("label") or prev["label"] == key:
                    prev["label"] = f["label"] or prev["label"]

            if f["list_name"]:
                key_lists.setdefault(key, {})[account] = f["list_name"]

        for list_name, options in build_choices(content).items():
            list_variants.setdefault(list_name, {})[account] = options

    all_accounts = [s["account"] for s in sources]

    for key in order:
        punya = [a for a in all_accounts if key in per_source_keys.get(a, set())]
        if len(punya) != len(all_accounts):
            notes.append({
                "jenis": "Kolom tidak ada di semua akun",
                "kolom": key,
                "rincian": "ada di: " + ", ".join(punya),
                "dampak": "Baris dari akun lain kosong pada kolom ini.",
            })
        paths = {fields_by_key[key]["paths"].get(a) for a in punya}
        if len(paths) > 1:
            notes.append({
                "jenis": "Pertanyaan sama, grup beda antar-akun",
                "kolom": key,
                "rincian": "; ".join(
                    f"{a}: {fields_by_key[key]['paths'][a]}" for a in punya),
                "dampak": "Disatukan menjadi SATU kolom berdasarkan nama variabel.",
            })

    # gabung daftar pilihan; peringatkan kalau definisinya bertabrakan
    choices: dict[str, dict[str, str]] = {}
    for list_name, by_account in list_variants.items():
        merged: dict[str, str] = {}
        conflicts: list[str] = []
        for account, options in by_account.items():
            for value, label in options.items():
                if value in merged and merged[value] != label:
                    conflicts.append(f"{value}: '{merged[value]}' vs '{label}' ({account})")
                else:
                    merged.setdefault(value, label)
        choices[list_name] = merged
        if conflicts:
            notes.append({
                "jenis": "Label pilihan bertabrakan antar-akun",
                "kolom": f"daftar pilihan '{list_name}'",
                "rincian": "; ".join(conflicts[:5]) + ("; ..." if len(conflicts) > 5 else ""),
                "dampak": "Dipakai label dari akun yang terbaca lebih dulu - "
                          "PERIKSA MANUAL sebelum analisis.",
            })

    # daftar pilihan yang sebenarnya skala angka dengan kode bergeser
    kolom_per_list: dict[str, list[str]] = {}
    for key in order:
        ln = fields_by_key[key].get("list_name")
        if ln:
            kolom_per_list.setdefault(ln, []).append(key)
    for list_name, kolom in kolom_per_list.items():
        note = numeric_scale_note(list_name, choices.get(list_name) or {}, kolom)
        if note:
            notes.append(note)

    # kolom yang meminjam daftar pilihan dari akun lain (mis. hidden di satu akun)
    for key, by_account in key_lists.items():
        kurang = [a for a in all_accounts
                  if key in per_source_keys.get(a, set()) and a not in by_account]
        if kurang:
            notes.append({
                "jenis": "Label dipinjam antar-akun",
                "kolom": key,
                "rincian": f"daftar '{sorted(set(by_account.values()))[0]}' dari "
                           f"{', '.join(sorted(by_account))}; dipakai juga untuk "
                           f"{', '.join(kurang)}",
                "dampak": "Tanpa ini kolom gabungan akan campur kode dan label.",
            })

    return {
        "fields_by_key": fields_by_key,
        "order": order,
        "choices": choices,
        "notes": notes,
    }


# --------------------------------------------------------------------------- #
# Baris data
# --------------------------------------------------------------------------- #
def value_for(row: dict, field: dict, account: str):
    """Ambil nilai: path milik akun ini dulu, lalu nama polos, lalu akhiran."""
    path = field["paths"].get(account)
    if path and path in row:
        return row[path]
    leaf = field["key"]
    if leaf in row:
        return row[leaf]
    suffix = "/" + leaf
    for k, v in row.items():
        if k.endswith(suffix):
            return v
    return None


def translate(raw, field: dict, choices: dict, as_code: bool):
    if raw is None or raw == "":
        return ""
    if isinstance(raw, (list, dict)):
        return json.dumps(raw, ensure_ascii=False)
    if as_code:
        return raw
    list_name = field.get("list_name")
    options = choices.get(list_name) if list_name else None
    if not options:
        if field.get("type") in ("integer", "decimal"):
            return to_number(raw)
        return raw
    text = str(raw).strip()
    if field.get("type") == "select_multiple":
        parts = [p for p in text.split(" ") if p]
        return ", ".join(options.get(p, p) for p in parts)
    return options.get(text, raw)


def to_number(raw):
    text = str(raw).strip()
    if not text:
        return ""
    try:
        return int(text)
    except ValueError:
        pass
    try:
        return float(text)
    except ValueError:
        return raw


def collect_extra_keys(sources: list[dict], fields_by_key: dict) -> list[str]:
    """Kunci data yang ada di submission tapi tidak ada di skema form terbaru.

    Form yang pernah diedit meninggalkan jawaban lama seperti ini; tanpa
    disertakan, jawabannya hilang diam-diam.
    """
    known_leaves = set(fields_by_key)
    known_paths = {p for f in fields_by_key.values() for p in f["paths"].values()}
    extra: list[str] = []
    seen: set[str] = set()
    for src in sources:
        for row in src["submissions"]:
            for key in row:
                if key in seen or key in SKIP_DATA_KEYS or key in known_paths:
                    continue
                leaf = key.rsplit("/", 1)[-1]
                if leaf in known_leaves or leaf in SKIP_DATA_KEYS:
                    continue
                if key.startswith("_") or key.startswith("meta/") or key.startswith("formhub/"):
                    continue
                seen.add(key)
                extra.append(key)
    return extra


def build_sheet_rows(sources, merged, extra_keys, as_code):
    fields_by_key = merged["fields_by_key"]
    choices = merged["choices"]
    question_keys = merged["order"]

    header = [m[0] for m in META_COLUMNS] + question_keys + extra_keys
    rows = []
    for src in sources:
        account, uid = src["account"], src["uid"]
        for api in src["submissions"]:
            vs = api.get("_validation_status")
            if isinstance(vs, dict):
                vs = vs.get("label") or vs.get("uid") or ""
            row = [
                account,
                uid,
                to_number(api.get("_id")),
                api.get("_uuid") or "",
                utc_to_wib(api.get("_submission_time")),
                api.get("_submission_time") or "",
                vs or "",
                api.get("_submitted_by") or "",
                api.get("__version__") or "",
            ]
            for key in question_keys:
                field = fields_by_key[key]
                row.append(translate(value_for(api, field, account), field, choices, as_code))
            for key in extra_keys:
                raw = api.get(key)
                if isinstance(raw, (list, dict)):
                    raw = json.dumps(raw, ensure_ascii=False)
                row.append("" if raw is None else raw)
            rows.append(row)
    return header, rows


# --------------------------------------------------------------------------- #
# Penulisan XLSX
# --------------------------------------------------------------------------- #
HEADER_FILL = PatternFill("solid", fgColor="1F3864")
HEADER_FONT = Font(color="FFFFFF", bold=True, size=10)
TITLE_FONT = Font(bold=True, size=12)


def safe_cell(ws, value):
    """Cegah tiga jebakan Excel: panjang >32767, karakter ilegal, teks dibaca formula."""
    if isinstance(value, str):
        value = ILLEGAL_CHARACTERS_RE.sub("", value)
        if len(value) > XL_MAX_CELL:
            value = value[: XL_MAX_CELL - 20] + " ...[DIPOTONG]"
        cell = WriteOnlyCell(ws, value=value)
        if value[:1] in ("=", "+", "@"):
            cell.data_type = "s"                # teks, bukan formula
        return cell
    if isinstance(value, datetime):
        cell = WriteOnlyCell(ws, value=value.replace(tzinfo=None))
        cell.number_format = "yyyy-mm-dd hh:mm:ss"
        return cell
    return value


def header_cells(ws, header):
    out = []
    for name in header:
        cell = WriteOnlyCell(ws, value=name)
        cell.fill = HEADER_FILL
        cell.font = HEADER_FONT
        cell.alignment = Alignment(vertical="center", wrap_text=False)
        out.append(cell)
    return out


def write_workbook(path: Path, bundles: list[dict], as_code: bool, started: datetime):
    wb = Workbook(write_only=True)

    # ---------------- Ringkasan ----------------
    ws = wb.create_sheet("Ringkasan")
    ws.column_dimensions["A"].width = 34
    ws.column_dimensions["B"].width = 18
    ws.column_dimensions["C"].width = 26
    ws.column_dimensions["D"].width = 24
    for c in "EFG":
        ws.column_dimensions[c].width = 16
    title = WriteOnlyCell(ws, value="RSCM - Rekap tarikan data KoboToolbox")
    title.font = TITLE_FONT
    ws.append([title])
    ws.append([f"Ditarik: {started.strftime('%d %b %Y %H:%M')} WIB"])
    ws.append([f"Nilai pilihan ditulis sebagai: {'KODE MENTAH' if as_code else 'LABEL'}"])
    ws.append([])
    ws.append(header_cells(ws, [
        "Survei", "Sheet", "Akun Kobo", "Form UID",
        "Baris ditarik", "Klaim Kobo", "Kolom", "Catatan skema",
    ]))
    for b in bundles:
        for src in b["sources"]:
            ws.append([
                b["survey"]["label"], b["survey"]["sheet"], src["account"], src["uid"],
                len(src["submissions"]), to_number(src.get("claimed_count")), "", "",
            ])
        total = WriteOnlyCell(ws, value=f"TOTAL {b['survey']['label']}")
        total.font = Font(bold=True)
        ws.append([
            total, "", "", "",
            len(b["rows"]),
            sum(to_number(s.get("claimed_count")) or 0 for s in b["sources"]),
            len(b["header"]),
            len(b["merged"]["notes"]),
        ])
    grand = WriteOnlyCell(ws, value="TOTAL SEMUA SURVEI")
    grand.font = Font(bold=True)
    ws.append([grand, "", "", "", sum(len(b["rows"]) for b in bundles)])
    ws.freeze_panes = "A6"

    # ---------------- Data per survei ----------------
    for b in bundles:
        ws = wb.create_sheet(b["survey"]["sheet"][:31])
        ws.freeze_panes = "F2"
        ws.column_dimensions["A"].width = 15
        ws.column_dimensions["B"].width = 24
        ws.column_dimensions["C"].width = 10
        ws.column_dimensions["D"].width = 34
        ws.column_dimensions["E"].width = 19
        ws.column_dimensions["F"].width = 19
        ws.append(header_cells(ws, b["header"]))
        for row in b["rows"]:
            ws.append([safe_cell(ws, v) for v in row])

    # ---------------- Kamus variabel ----------------
    ws = wb.create_sheet("Kamus Variabel")
    ws.freeze_panes = "A2"
    for col, width in zip("ABCDEFGH", (22, 24, 58, 16, 16, 58, 13, 44)):
        ws.column_dimensions[col].width = width
    ws.append(header_cells(ws, [
        "Survei", "Kolom (variabel)", "Label pertanyaan", "Tipe",
        "Daftar pilihan", "Opsi (kode = label)", "Dalam repeat?",
        "Lokasi di form (grup per akun)",
    ]))
    for b in bundles:
        fields_by_key = b["merged"]["fields_by_key"]
        choices = b["merged"]["choices"]
        for name, desc in META_COLUMNS:
            ws.append([b["survey"]["label"], name, desc, "metadata", "", "", "", "ditambahkan alat ini"])
        for qkey in b["merged"]["order"]:
            f = fields_by_key[qkey]
            opts = choices.get(f["list_name"]) or {}
            opt_text = "; ".join(f"{k} = {v}" for k, v in opts.items())
            lokasi = "; ".join(f"{a}: {pth}" for a, pth in sorted(f["paths"].items()))
            ws.append([safe_cell(ws, v) for v in (
                b["survey"]["label"], qkey, f["label"], f["type"],
                f["list_name"], opt_text, "ya" if f["in_repeat"] else "", lokasi,
            )])
        for key in b["extra_keys"]:
            ws.append([
                b["survey"]["label"], key,
                "(ada di data, tidak ada di skema form terbaru)", "tak dikenal",
                "", "", "", "",
            ])

    # ---------------- Catatan skema ----------------
    ws = wb.create_sheet("Catatan Skema")
    ws.freeze_panes = "A2"
    for col, width in zip("ABCDE", (22, 34, 30, 62, 62)):
        ws.column_dimensions[col].width = width
    ws.append(header_cells(ws, ["Survei", "Jenis", "Kolom", "Rincian", "Dampak"]))
    ada_catatan = False
    for b in bundles:
        for n in b["merged"]["notes"]:
            ada_catatan = True
            ws.append([safe_cell(ws, v) for v in (
                b["survey"]["label"], n["jenis"], n["kolom"], n["rincian"], n["dampak"],
            )])
        for key in b["extra_keys"]:
            ada_catatan = True
            ws.append([
                b["survey"]["label"], "Kolom luar skema", key,
                "Ada di submission tapi tidak ada di skema form terbaru "
                "(kemungkinan form pernah diedit).",
                "Tetap diikutkan di akhir sheet agar jawaban tidak hilang.",
            ])
    if not ada_catatan:
        ws.append(["-", "Tidak ada selisih skema antar-akun", "", "", ""])

    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    wb.save(path)


def catat_riwayat(out: Path, bundles: list[dict], as_code: bool, started: datetime) -> None:
    """Tulis ringkasan tarikan ke <data>/riwayat.json.

    Dasbor membaca berkas kecil ini, bukan cache mentah yang berukuran
    megabyte, supaya halaman status tidak perlu mengurai seluruh submission.
    """
    berkas = OUTPUT_DIR / "riwayat.json"
    try:
        riwayat = json.loads(berkas.read_text(encoding="utf-8"))
        if not isinstance(riwayat, list):
            riwayat = []
    except (OSError, json.JSONDecodeError):
        riwayat = []

    riwayat.insert(0, {
        "waktu_wib": started.isoformat(timespec="seconds"),
        "selesai_wib": now_wib().isoformat(timespec="seconds"),
        "berkas": out.name,
        "ukuran_byte": out.stat().st_size if out.exists() else 0,
        "mode": "kode" if as_code else "label",
        "pemicu": os.getenv("RSCM_PEMICU") or "manual",
        "total_baris": sum(len(b["rows"]) for b in bundles),
        "survei": [
            {
                "key": b["survey"]["key"],
                "label": b["survey"]["label"],
                "sheet": b["survey"]["sheet"],
                "baris": len(b["rows"]),
                "kolom": len(b["header"]),
                "catatan": len(b["merged"]["notes"]),
                "sumber": [
                    {
                        "account": s["account"],
                        "uid": s["uid"],
                        "baris": len(s["submissions"]),
                        "klaim": s.get("claimed_count"),
                        "form": s.get("form_name"),
                    }
                    for s in b["sources"]
                ],
            }
            for b in bundles
        ],
    })
    berkas.write_text(json.dumps(riwayat[:50], ensure_ascii=False, indent=1), encoding="utf-8")


def proses_hidup(pid: int) -> bool | None:
    """Apakah PID ini masih ada? None kalau tidak bisa dipastikan.

    ⛔ `os.kill(pid, 0)` saja TIDAK cukup lintas sistem. Di Linux, PID mati
    melempar ProcessLookupError seperti yang diharapkan. Di Windows, PID mati
    melempar OSError WinError 87 ("parameter salah") - kalau itu diperlakukan
    seperti galat izin, kunci sisa proses mati tidak akan pernah dibuang dan
    penarik terkunci selamanya sampai berkasnya dihapus tangan. Terbukti di
    Windows 4 Desember 2026.
    """
    if sys.platform == "win32":
        import ctypes
        from ctypes import wintypes

        PROCESS_QUERY_LIMITED_INFORMATION = 0x1000
        ERROR_INVALID_PARAMETER = 87
        ERROR_ACCESS_DENIED = 5

        k32 = ctypes.WinDLL("kernel32", use_last_error=True)
        k32.OpenProcess.restype = wintypes.HANDLE
        k32.OpenProcess.argtypes = (wintypes.DWORD, wintypes.BOOL, wintypes.DWORD)
        h = k32.OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, False, pid)
        if h:
            k32.CloseHandle(h)
            return True
        galat = ctypes.get_last_error()
        if galat == ERROR_INVALID_PARAMETER:
            return False                       # PID tidak ada
        if galat == ERROR_ACCESS_DENIED:
            return True                        # ada, tapi milik user lain
        return None                            # tidak bisa dipastikan

    try:
        os.kill(pid, 0)
        return True
    except ProcessLookupError:
        return False
    except PermissionError:
        return True
    except OSError:
        return None


class KunciTarikan:
    """Kunci antar-PROSES, bukan antar-thread.

    Dasbor punya kunci di dalam prosesnya sendiri, tetapi itu tidak melihat
    proses lain. Sejak ada tarikan terjadwal, dua penarik bisa jalan
    bersamaan: cron pukul 06:00 dan seseorang menekan tombol Tarik pada menit
    yang sama. Keduanya menulis cache mentah dan riwayat.json yang sama, dan
    tabrakannya TIDAK bersuara - berkas cache bisa separuh tertulis lalu
    terbaca sebagai JSON rusak pada tarikan berikutnya.

    Kunci dibuat dengan O_CREAT|O_EXCL: pembuatan berkas itu atomik di
    filesystem, jadi tidak ada celah antara "memeriksa" dan "membuat".
    """

    BATAS_BASI_DETIK = 3 * 60 * 60     # tarikan penuh terukur ~3 menit

    def __init__(self, folder: Path):
        self.berkas = folder / "penarik.lock"
        self.dipegang = False

    def __enter__(self):
        self.berkas.parent.mkdir(parents=True, exist_ok=True)
        try:
            self._buat()
        except FileExistsError:
            pemilik = self._baca()
            if self._masih_hidup(pemilik):
                raise SystemExit(
                    f"Another pull is already running (PID {pemilik.get('pid')}, "
                    f"started {pemilik.get('mulai')}). Nothing was pulled. "
                    f"If you are sure that process is dead, delete {self.berkas}"
                )
            log.warning("Stale lock from PID %s removed (that process no longer exists).",
                        pemilik.get("pid"))
            try:
                self.berkas.unlink()
            except FileNotFoundError:
                pass
            self._buat()
        self.dipegang = True
        return self

    def __exit__(self, *_):
        if self.dipegang:
            try:
                self.berkas.unlink()
            except FileNotFoundError:
                pass
            self.dipegang = False
        return False

    def _buat(self):
        fd = os.open(self.berkas, os.O_CREAT | os.O_EXCL | os.O_WRONLY)
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump({"pid": os.getpid(),
                       "mulai": now_wib().isoformat(timespec="seconds"),
                       "pemicu": os.getenv("RSCM_PEMICU") or "manual"}, f)

    def _baca(self) -> dict:
        try:
            return json.loads(self.berkas.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            return {}

    def _masih_hidup(self, pemilik: dict) -> bool:
        """Kunci tanpa pemilik hidup jangan sampai memblokir selamanya."""
        pid = pemilik.get("pid")
        if isinstance(pid, int):
            jawab = proses_hidup(pid)
            if jawab is not None:
                return jawab
        # PID tak terbaca atau tak bisa dipastikan: jatuh ke umur kunci.
        try:
            umur = time.time() - self.berkas.stat().st_mtime
        except OSError:
            return False
        return umur < self.BATAS_BASI_DETIK


def pangkas_berkas_lama(simpan: int) -> None:
    """Sisakan `simpan` berkas XLSX terbaru, hapus selebihnya.

    Tarikan harian menambah ~4,8 MB tiap hari. Tanpa pemangkasan, disk VPS
    yang sudah 81% terpakai habis pelan-pelan tanpa ada yang menyadari.
    """
    if simpan <= 0:
        return
    berkas = sorted(
        (p for p in OUTPUT_DIR.glob("*.xlsx") if not p.name.startswith("~$")),
        key=lambda p: p.stat().st_mtime,
        reverse=True,
    )
    for lama in berkas[simpan:]:
        try:
            ukuran = lama.stat().st_size
            lama.unlink()
            log.info("    old file deleted: %s (%.1f MB)", lama.name, ukuran / 1_048_576)
        except OSError as e:
            log.warning("    could not delete %s: %s", lama.name, e)


# --------------------------------------------------------------------------- #
# Alur utama
# --------------------------------------------------------------------------- #
def load_config() -> dict:
    if not CONFIG_PATH.exists():
        raise SystemExit(f"No config file: {CONFIG_PATH}")
    return json.loads(CONFIG_PATH.read_text(encoding="utf-8"))


def cmd_cek(cfg, session, base_url):
    print(f"{'SURVEY':<22} {'ACCOUNT':<15} {'FORM UID':<24} {'HTTP':<5} {'CLAIMED':>7}  FORM NAME")
    total = 0
    for s in cfg["surveys"]:
        for src in s["sources"]:
            try:
                asset = fetch_asset(session, base_url, src["uid"], token_for(src["account"]))
                n = asset.get("deployment__submission_count") or 0
                total += n
                print(f"{s['key']:<22} {src['account']:<15} {src['uid']:<24} "
                      f"{'200':<5} {n:>7}  {asset.get('name')}")
            except Exception as e:                       # noqa: BLE001
                print(f"{s['key']:<22} {src['account']:<15} {src['uid']:<24} "
                      f"{'ERR':<5} {'-':>7}  {e}")
    print(f"\nTotal submissions according to Kobo: {total}")


def main(argv=None):
    load_dotenv(ROOT / ".env")
    ap = argparse.ArgumentParser(description="Tarik data KoboToolbox RSCM ke XLSX")
    ap.add_argument("--survey", action="append", help="batasi ke survey key tertentu")
    ap.add_argument("--out", help="path berkas XLSX keluaran")
    ap.add_argument("--offline", action="store_true", help="pakai cache output/raw/")
    ap.add_argument("--kode", action="store_true", help="tulis kode mentah, bukan label")
    ap.add_argument("--cek", action="store_true", help="hanya cek koneksi + jumlah submission")
    ap.add_argument("--simpan", type=int, default=0,
                    help="sisakan N berkas XLSX terbaru, hapus selebihnya (0 = jangan hapus)")
    args = ap.parse_args(argv)

    cfg = load_config()
    base_url = (os.getenv("KOBO_BASE_URL") or cfg.get("base_url")
                or "https://kf.kobotoolbox.org").rstrip("/")
    session = make_session()

    if args.cek:
        cmd_cek(cfg, session, base_url)
        return 0

    wanted = set(args.survey or [])
    surveys = [s for s in cfg["surveys"] if not wanted or s["key"] in wanted]
    if not surveys:
        raise SystemExit(f"No matching survey: {sorted(wanted)}")

    started = now_wib()
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    kunci = KunciTarikan(OUTPUT_DIR)
    kunci.__enter__()
    try:
        return _tarik(cfg, surveys, session, base_url, args, started)
    finally:
        kunci.__exit__()


def _tarik(cfg, surveys, session, base_url, args, started) -> int:
    bundles = []
    for s in surveys:
        log.info("Survey %s (%s)", s["key"], s["label"])
        sources = [load_source(session, base_url, s["key"], src, args.offline)
                   for src in s["sources"]]
        merged = merge_survey(s, sources)
        extra_keys = collect_extra_keys(sources, merged["fields_by_key"])
        if extra_keys:
            log.warning("    %d columns in the data but not in the schema: %s",
                        len(extra_keys), ", ".join(extra_keys[:8]))
        header, rows = build_sheet_rows(sources, merged, extra_keys, args.kode)
        log.info("    merged: %d rows x %d columns, %d schema notes",
                 len(rows), len(header), len(merged["notes"]))
        bundles.append({
            "survey": s, "sources": sources, "merged": merged,
            "extra_keys": extra_keys, "header": header, "rows": rows,
        })

    stamp = started.strftime("%Y%m%d-%H%M")
    suffix = "-kode" if args.kode else ""
    out = Path(args.out) if args.out else OUTPUT_DIR / f"RSCM-Kobo-{stamp}{suffix}.xlsx"
    if not out.is_absolute():
        out = ROOT / out
    write_workbook(out, bundles, args.kode, started)
    catat_riwayat(out, bundles, args.kode, started)
    pangkas_berkas_lama(args.simpan)

    total = sum(len(b["rows"]) for b in bundles)
    log.info("Done: %d rows -> %s (%.1f MB)",
             total, out, out.stat().st_size / 1_048_576)
    for b in bundles:
        log.info("  %-32s %5d rows, %3d columns",
                 b["survey"]["label"], len(b["rows"]), len(b["header"]))
    return 0


if __name__ == "__main__":
    sys.exit(main())
