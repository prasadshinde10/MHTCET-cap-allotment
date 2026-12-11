import os
import sqlite3
import re
import logging
from typing import Optional, List, Dict, Any
from pathlib import Path
from sqlalchemy import text
from app.database import engine
from app.models.base import Base

logger = logging.getLogger(__name__)

# Paths to dedicated medical databases (separate for Central MCC and State CET Cell)
def get_medical_db_path(counselling_type: Optional[str] = None) -> Path:
    import sys
    c_low = (counselling_type or "").lower().strip()
    is_state = c_low in ("state", "maha", "state_cet", "maharashtra")
    db_filename = "medical_state.db" if is_state else "medical_central.db"

    # 0. PyInstaller bundle (_MEIPASS is set when running from frozen exe)
    if hasattr(sys, '_MEIPASS'):
        meipass_p = Path(sys._MEIPASS) / "backend" / db_filename
        if meipass_p.exists():
            return meipass_p
        meipass_root = Path(sys._MEIPASS) / db_filename
        if meipass_root.exists():
            return meipass_root

    # 1. Current working directory
    cwd_p = Path.cwd() / db_filename
    if cwd_p.exists():
        return cwd_p
    # 2. backend directory if run from project root
    backend_p = Path.cwd() / "backend" / db_filename
    if backend_p.exists():
        return backend_p
    # 3. App directory
    app_p = Path(__file__).resolve().parent.parent / db_filename
    if app_p.exists():
        return app_p
    # 4. Project root directory
    root_p = Path(__file__).resolve().parent.parent.parent / db_filename
    if root_p.exists():
        return root_p

    return app_p


def get_medical_connection(counselling_type: Optional[str] = None) -> sqlite3.Connection:
    db_path = get_medical_db_path(counselling_type)
    conn = sqlite3.connect(str(db_path), check_same_thread=False, timeout=30.0)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    conn.execute("PRAGMA journal_mode = WAL;")
    return conn


_COLLEGE_LOOKUP_CACHE: Optional[Dict[str, Dict[str, Any]]] = None


def load_maharashtra_college_lookup() -> Dict[str, Dict[str, Any]]:
    """Loads the college_code -> {full_name, city} mapping for State medical colleges."""
    global _COLLEGE_LOOKUP_CACHE
    if _COLLEGE_LOOKUP_CACHE is not None:
        return _COLLEGE_LOOKUP_CACHE
    import json
    lookup_path = Path(__file__).resolve().parent / "data" / "maharashtra_medical_colleges.json"
    if lookup_path.exists():
        try:
            with open(lookup_path, "r", encoding="utf-8") as f:
                _COLLEGE_LOOKUP_CACHE = json.load(f)
                return _COLLEGE_LOOKUP_CACHE
        except Exception as err:
            logger.warning(f"Failed to load maharashtra_medical_colleges.json: {err}")
    _COLLEGE_LOOKUP_CACHE = {}
    return _COLLEGE_LOOKUP_CACHE


def _enrich_state_colleges_sqlite(cur: sqlite3.Cursor):
    """Backfills college_full_name and missing city from the official lookup."""
    lookup = load_maharashtra_college_lookup()
    if not lookup:
        return
    cur.execute("SELECT id, college_code, college_full_name, city FROM medical_colleges")
    rows = cur.fetchall()
    updates = []
    for row in rows:
        code = str(row[1] or "").strip()
        entry = lookup.get(code)
        if not entry:
            continue
        cur_full = row[2]
        cur_city = row[3]
        new_full = cur_full or entry.get("full_name")
        new_city = cur_city or entry.get("city")
        if new_full != cur_full or new_city != cur_city:
            updates.append((new_full, new_city, row[0]))
    if updates:
        cur.executemany(
            "UPDATE medical_colleges SET college_full_name = ?, city = ? WHERE id = ?",
            updates,
        )


def _init_single_sqlite_db(conn: sqlite3.Connection):
    try:
        cur = conn.cursor()
        cur.execute("""
            CREATE TABLE IF NOT EXISTS medical_colleges (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                college_code TEXT NOT NULL UNIQUE,
                college_name TEXT NOT NULL,
                college_full_name TEXT,
                college_type TEXT DEFAULT 'Government/Aided',
                city TEXT,
                state TEXT DEFAULT 'Maharashtra',
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
            );
        """)

        cur.execute("""
            CREATE TABLE IF NOT EXISTS medical_courses (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                course_code TEXT NOT NULL UNIQUE,
                course_name TEXT NOT NULL,
                degree_type TEXT NOT NULL,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
            );
        """)

        cur.execute("""
            CREATE TABLE IF NOT EXISTS medical_cutoffs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                academic_year TEXT NOT NULL,
                round TEXT NOT NULL DEFAULT 'Round 1',
                college_id INTEGER NOT NULL REFERENCES medical_colleges(id) ON DELETE CASCADE,
                course_id INTEGER NOT NULL REFERENCES medical_courses(id) ON DELETE CASCADE,
                quota_category TEXT NOT NULL,
                base_category TEXT NOT NULL DEFAULT 'OPEN',
                opening_rank INTEGER,
                closing_rank INTEGER,
                opening_score INTEGER,
                closing_score INTEGER,
                allotted_seats INTEGER DEFAULT 0,
                exam_name TEXT NOT NULL DEFAULT 'NEET (UG)',
                counselling_type TEXT DEFAULT 'state',
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                UNIQUE (academic_year, round, college_id, course_id, quota_category)
            );
        """)

        cur.execute("""
            CREATE TABLE IF NOT EXISTS medical_meta (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                source_files TEXT NOT NULL,
                total_records INTEGER NOT NULL,
                status TEXT NOT NULL,
                message TEXT,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP
            );
        """)

        cur.execute("""
            CREATE TABLE IF NOT EXISTS medical_import_batches (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                task_id TEXT NOT NULL UNIQUE,
                filename TEXT NOT NULL,
                stream_type TEXT DEFAULT 'auto',
                academic_year TEXT,
                round_name TEXT,
                total_pages INTEGER DEFAULT 0,
                pages_processed INTEGER DEFAULT 0,
                records_created INTEGER DEFAULT 0,
                status TEXT DEFAULT 'PROCESSING',
                current_action TEXT,
                progress_percent INTEGER DEFAULT 0,
                duration_seconds REAL DEFAULT 0.0,
                error_message TEXT,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
            );
        """)

        # Migration: Ensure counselling_type column exists
        try:
            cur.execute("PRAGMA table_info(medical_cutoffs);")
            mc_cols = [row[1] for row in cur.fetchall()]
            if "counselling_type" not in mc_cols:
                cur.execute("ALTER TABLE medical_cutoffs ADD COLUMN counselling_type TEXT DEFAULT 'state';")
                cur.execute("UPDATE medical_cutoffs SET counselling_type = 'central' WHERE exam_name LIKE '%MCC%';")
                cur.execute("UPDATE medical_cutoffs SET counselling_type = 'state' WHERE counselling_type IS NULL OR (counselling_type != 'central' AND exam_name NOT LIKE '%MCC%');")
        except Exception as mig_err:
            logger.warning(f"Error checking counselling_type column: {mig_err}")

        # Migration: Ensure college_full_name column exists & backfill from official lookup
        try:
            cur.execute("PRAGMA table_info(medical_colleges);")
            mcol_cols = [row[1] for row in cur.fetchall()]
            if "college_full_name" not in mcol_cols:
                cur.execute("ALTER TABLE medical_colleges ADD COLUMN college_full_name TEXT;")
            _enrich_state_colleges_sqlite(cur)
        except Exception as col_mig_err:
            logger.warning(f"Error checking/enriching college_full_name column: {col_mig_err}")

        # Migration: Normalize NRI, Foreign, and Minority quota categories that were misclassified as OPEN
        try:
            cur.execute("""
                UPDATE medical_cutoffs 
                SET base_category = 'NRI / IQ'
                WHERE base_category = 'OPEN' 
                  AND (quota_category LIKE '%NRI%' 
                       OR quota_category LIKE '%Non-Resident%' 
                       OR quota_category LIKE '%Non- Resident%'
                       OR quota_category LIKE '%Foreign%');
            """)
            cur.execute("""
                UPDATE medical_cutoffs 
                SET base_category = 'Minority'
                WHERE base_category = 'OPEN' 
                  AND (quota_category LIKE '%Minority%' 
                       OR quota_category LIKE '%Muslim%' 
                       OR quota_category LIKE '%Jain%');
            """)
        except Exception as cat_mig_err:
            logger.warning(f"Error normalizing medical_cutoffs categories: {cat_mig_err}")

        # Indexes
        cur.execute("CREATE INDEX IF NOT EXISTS idx_med_cutoffs_year ON medical_cutoffs(academic_year);")
        cur.execute("CREATE INDEX IF NOT EXISTS idx_med_cutoffs_round ON medical_cutoffs(round);")
        cur.execute("CREATE INDEX IF NOT EXISTS idx_med_cutoffs_college ON medical_colleges(id);")
        cur.execute("CREATE INDEX IF NOT EXISTS idx_med_cutoffs_course ON medical_courses(id);")
        cur.execute("CREATE INDEX IF NOT EXISTS idx_med_cutoffs_category ON medical_cutoffs(base_category);")
        cur.execute("CREATE INDEX IF NOT EXISTS idx_med_cutoffs_quota ON medical_cutoffs(quota_category);")
        cur.execute("CREATE INDEX IF NOT EXISTS idx_med_cutoffs_closing_rank ON medical_cutoffs(closing_rank);")
        cur.execute("CREATE INDEX IF NOT EXISTS idx_med_cutoffs_closing_score ON medical_cutoffs(closing_score);")
        cur.execute("CREATE INDEX IF NOT EXISTS idx_med_cutoffs_counselling_type ON medical_cutoffs(counselling_type);")

        conn.commit()
    finally:
        conn.close()


def init_medical_database(counselling_type: Optional[str] = None):
    """
    Initializes dedicated Medical database schema and indexes for Central and/or State DBs.
    Supports both Supabase PostgreSQL and local SQLite.
    """
    if engine.dialect.name == "postgresql":
        Base.metadata.create_all(bind=engine)
        try:
            with engine.begin() as pg_conn:
                pg_conn.execute(text("""
                    UPDATE medical_cutoffs 
                    SET base_category = 'NRI / IQ'
                    WHERE base_category = 'OPEN' 
                      AND (quota_category LIKE '%NRI%' 
                           OR quota_category LIKE '%Non-Resident%' 
                           OR quota_category LIKE '%Non- Resident%'
                           OR quota_category LIKE '%Foreign%');
                """))
                pg_conn.execute(text("""
                    UPDATE medical_cutoffs 
                    SET base_category = 'Minority'
                    WHERE base_category = 'OPEN' 
                      AND (quota_category LIKE '%Minority%' 
                           OR quota_category LIKE '%Muslim%' 
                           OR quota_category LIKE '%Jain%');
                """))
        except Exception as pg_mig_err:
            logger.warning(f"Error normalizing PostgreSQL medical_cutoffs categories: {pg_mig_err}")
    else:
        if counselling_type:
            _init_single_sqlite_db(get_medical_connection(counselling_type))
        else:
            _init_single_sqlite_db(get_medical_connection("central"))
            _init_single_sqlite_db(get_medical_connection("state"))


def auto_seed_medical_database_if_empty():
    """
    Auto-seeds Supabase PostgreSQL database on startup if medical_cutoffs table is empty.
    Reads verified cutoffs from bundled medical_central.db and medical_state.db.
    """
    init_medical_database()

    # Only needed when connected to PostgreSQL (e.g. Supabase on Render)
    if engine.dialect.name != "postgresql":
        return

    try:
        with engine.connect() as conn:
            existing_count = conn.execute(text("SELECT COUNT(id) FROM medical_cutoffs")).scalar()
            if existing_count and existing_count > 0:
                logger.info(f"[Medical] PostgreSQL database already seeded ({existing_count:,} cutoffs present).")
                return

        logger.info("[Medical] PostgreSQL medical_cutoffs table is empty. Seeding verified datasets...")
        p_c = get_medical_db_path("central")
        p_s = get_medical_db_path("state")

        col_map = {}
        crs_map = {}
        total_seeded = 0

        for p, ctype in [(p_c, "central"), (p_s, "state")]:
            if not p.exists():
                logger.warning(f"[Medical] Seed file not found: {p}")
                continue

            src = sqlite3.connect(str(p))
            src.row_factory = sqlite3.Row
            scur = src.cursor()

            # 1. Bulk insert colleges
            scur.execute("SELECT * FROM medical_colleges")
            cols_payload = []
            seen_c = set()
            for r in scur.fetchall():
                code = r["college_code"]
                if code not in seen_c:
                    seen_c.add(code)
                    cols_payload.append({
                        "code": code,
                        "name": r["college_name"],
                        "ctype": r.get("college_type") or "Government/Aided",
                        "city": r.get("city"),
                        "st": r.get("state") or ("Maharashtra" if ctype == "state" else "All India")
                    })
            if cols_payload:
                with engine.begin() as conn:
                    conn.execute(text("""
                        INSERT INTO medical_colleges (college_code, college_name, college_type, city, state)
                        VALUES (:code, :name, :ctype, :city, :st)
                        ON CONFLICT (college_code) DO NOTHING
                    """), cols_payload)

            # 2. Bulk insert courses
            scur.execute("SELECT * FROM medical_courses")
            crs_payload = []
            seen_crs = set()
            for r in scur.fetchall():
                code = r["course_code"]
                if code not in seen_crs:
                    seen_crs.add(code)
                    crs_payload.append({
                        "code": code,
                        "name": r["course_name"],
                        "dtype": r.get("degree_type") or "Medical (UG)"
                    })
            if crs_payload:
                with engine.begin() as conn:
                    conn.execute(text("""
                        INSERT INTO medical_courses (course_code, course_name, degree_type)
                        VALUES (:code, :name, :dtype)
                        ON CONFLICT (course_code) DO NOTHING
                    """), crs_payload)

            # Retrieve current PostgreSQL IDs
            with engine.connect() as conn:
                col_map.update({row[0]: row[1] for row in conn.execute(text("SELECT college_code, id FROM medical_colleges")).fetchall()})
                crs_map.update({row[0]: row[1] for row in conn.execute(text("SELECT course_code, id FROM medical_courses")).fetchall()})

            # Map source IDs
            scur.execute("SELECT id, college_code FROM medical_colleges")
            src_col_to_code = {r["id"]: r["college_code"] for r in scur.fetchall()}
            scur.execute("SELECT id, course_code FROM medical_courses")
            src_crs_to_code = {r["id"]: r["course_code"] for r in scur.fetchall()}

            # 3. Stream cutoffs in batches of 1,000 with separate fast transactions
            scur.execute("SELECT * FROM medical_cutoffs")
            batch = []
            for r in scur.fetchall():
                col_code = src_col_to_code.get(r["college_id"])
                crs_code = src_crs_to_code.get(r["course_id"])
                if not col_code or not crs_code or col_code not in col_map or crs_code not in crs_map:
                    continue

                batch.append({
                    "academic_year": r["academic_year"],
                    "round": r["round"],
                    "college_id": col_map[col_code],
                    "course_id": crs_map[crs_code],
                    "quota_category": r["quota_category"],
                    "base_category": r["base_category"],
                    "opening_rank": r["opening_rank"],
                    "closing_rank": r["closing_rank"],
                    "opening_score": r["opening_score"],
                    "closing_score": r["closing_score"],
                    "allotted_seats": r["allotted_seats"],
                    "exam_name": r["exam_name"],
                    "counselling_type": ctype,
                })

                if len(batch) >= 1000:
                    with engine.begin() as conn:
                        conn.execute(text("""
                            INSERT INTO medical_cutoffs (
                                academic_year, round, college_id, course_id, quota_category,
                                base_category, opening_rank, closing_rank, opening_score, closing_score,
                                allotted_seats, exam_name, counselling_type
                            ) VALUES (
                                :academic_year, :round, :college_id, :course_id, :quota_category,
                                :base_category, :opening_rank, :closing_rank, :opening_score, :closing_score,
                                :allotted_seats, :exam_name, :counselling_type
                            )
                            ON CONFLICT (academic_year, round, college_id, course_id, quota_category)
                            DO NOTHING
                        """), batch)
                    total_seeded += len(batch)
                    batch = []

            if batch:
                with engine.begin() as conn:
                    conn.execute(text("""
                        INSERT INTO medical_cutoffs (
                            academic_year, round, college_id, course_id, quota_category,
                            base_category, opening_rank, closing_rank, opening_score, closing_score,
                            allotted_seats, exam_name, counselling_type
                        ) VALUES (
                            :academic_year, :round, :college_id, :course_id, :quota_category,
                            :base_category, :opening_rank, :closing_rank, :opening_score, :closing_score,
                            :allotted_seats, :exam_name, :counselling_type
                        )
                        ON CONFLICT (academic_year, round, college_id, course_id, quota_category)
                        DO NOTHING
                    """), batch)
                total_seeded += len(batch)

            src.close()

        logger.info(f"[Medical] Successfully auto-seeded {total_seeded:,} medical cutoffs into Supabase PostgreSQL!")
    except Exception as e:
        logger.error(f"[Medical] Auto-seeding error (non-fatal): {e}")
        logger.error(f"[Medical] Error during auto-seeding: {e}", exc_info=True)


STATE_PRIMARY_CATEGORIES = [
    'OPEN', 'OBC', 'EWS', 'SC', 'ST', 'VJ / NT-A', 'NT1 (NT-B)', 'NT2 (NT-C)', 'NT3 (NT-D)', 'SEBC'
]

STATE_SPECIAL_CATEGORIES = [
    'PwD / PH', 'MKB', 'Orphan', 'Minority', 'NRI / IQ', 'AIQ'
]

# Unified Defence short-form mappings: D1/DEF1, D2/DEF2, D3/DEF3
DEFENCE_CODE_MAP = {
    "def1": ["D1", "DEF1"],
    "d1": ["D1", "DEF1"],
    "def2": ["D2", "DEF2"],
    "d2": ["D2", "DEF2"],
    "def3": ["D3", "DEF3"],
    "d3": ["D3", "DEF3"],
    "all_def": ["D1", "D2", "D3", "DEF1", "DEF2", "DEF3"],
    "all": ["D1", "D2", "D3", "DEF1", "DEF2", "DEF3"],
    "defense": ["D1", "D2", "D3", "DEF1", "DEF2", "DEF3"],
    "defence": ["D1", "D2", "D3", "DEF1", "DEF2", "DEF3"],
}

# 25 standard quotas generated by combining Filter A (Primary Social Category) + Filter B (Gender / Women Quota)
GENERATED_BY_FILTER_A_AND_B = {
    'OPEN', 'OPEN (W)', 'W',
    'OBC', 'OBC(W)',
    'EWS', 'EWS(W)',
    'SC', 'SC (W)',
    'ST', 'ST (W)',
    'SEBC', 'SEBC(W)',
    'VJ', 'VJA', 'VJA (W)',
    'NT1', 'NTB', 'NTB(W)',
    'NT2', 'NTC', 'NTC(W)',
    'NT3', 'NTD', 'NTD(W)'
}

PWD_CATEGORY_MAP = {
    'OBC': 'PHOBC',
    'SC': 'PHSC',
    'EWS': 'PHEWS',
    'VJ / NT-A': 'PHVJ',
    'NT1 (NT-B)': 'PHNT1',
    'NT2 (NT-C)': 'PHNT2',
}

CENTRAL_PRIMARY_CATEGORIES = ['OPEN', 'OBC', 'EWS', 'SC', 'ST']

# Canonical MCC Seat Pools (10 core institutional/domicile pools; Minority, CW, and Self-Financed have dedicated filters)
MCC_QUOTA_POOLS = [
    ("aiq", "All India Quota (15% AIQ)", ["All India Quota (AIQ)%", "B.Sc Nursing All India%"]),
    ("open_aiims_jipmer", "Open Seat Quota (AIIMS / JIPMER)", ["Open Seat Quota (AIIMS/JIPMER)%"]),
    ("esic", "ESIC Insured Persons (IP) Quota", [
        "ESIC Quota%", "Employee s State Insurance Scheme%", "Employees State Insurance Scheme%"
    ]),
    ("nri", "NRI Quota (Non-Resident Indian)", [
        "NRI Quota%", "Non- Resident Indian%", "Non-Resident Indian%"
    ]),
    ("du", "Delhi University / NCR Quota (85% DU)", [
        "Delhi University Quota (DU)%", "B.Sc Nursing Delhi NCR -%"
    ]),
    ("ipu", "IP University Quota (85% IPU)", ["IP University Quota (IPU)%"]),
    ("jipmer_puducherry", "JIPMER Internal (Puducherry UT Domicile)", ["Internal -%Puducher%"]),
    ("amu", "AMU Quota / Internal (Aligarh Muslim Univ.)", ["AMU Quota%", "(AMU)%"]),
    ("foreign", "Foreign Country Quota (AIIMS)", ["Foreign Country Quota%"]),
    ("jamia_internal", "Jamia Internal Quota", ["Jamia Internal Quota%"]),
]

MCC_LEGACY_POOLS = [
    ("deemed_paid", "Deemed / Paid Seats (Self-Financed)", [
        "Deemed / Paid Seats Quota%", "Deemed/ Paid Seats Quota%",
        "Self-Financed Merit Seat%", "Self- Financed Merit Seat%"
    ]),
    ("cw_delhi", "Armed Forces CW Quota (Delhi DU / IPU)", [
        "Delhi NCR Children/%", "B.Sc Nursing Delhi NCR CW%", "B.Sc Nursing IP CW%"
    ]),
    ("muslim_minority", "Muslim Minority Quota (Deemed / Jamia)", ["Muslim %"]),
    ("jain_minority", "Jain Minority Quota (Deemed)", ["Jain Minority Quota%"]),
]

MCC_QUOTA_POOL_MAP = {val: (label, pats) for val, label, pats in (MCC_QUOTA_POOLS + MCC_LEGACY_POOLS)}
MCC_QUOTA_LABEL_MAP = {label: (val, pats) for val, label, pats in (MCC_QUOTA_POOLS + MCC_LEGACY_POOLS)}

MCC_MINORITY_MAP = {
    "all": ["Muslim %", "Jain Minority Quota%"],
    "muslim_all": ["Muslim %"],
    "muslim_minority": ["Muslim Minority Quota%"],
    "muslim_open": ["Muslim Quota%"],
    "muslim_obc": ["Muslim OBC Quota%"],
    "muslim_st": ["Muslim ST Quota%"],
    "muslim_women": ["Muslim Women Quota%"],
    "jain_minority": ["Jain Minority Quota%"],
}

MCC_CW_MAP = {
    "all_cw": ["Delhi NCR Children/%", "B.Sc Nursing Delhi NCR CW%", "B.Sc Nursing IP CW%"],
    "du_cw": ["Delhi NCR Children/%DU Quota%", "B.Sc Nursing Delhi NCR CW%"],
    "ipu_cw": ["Delhi NCR Children/%IP Quota%", "B.Sc Nursing IP CW%"],
}

MCC_SELF_FINANCED_PATTERNS = [
    "Deemed / Paid Seats Quota%",
    "Deemed/ Paid Seats Quota%",
    "Self-Financed Merit Seat%",
    "Self- Financed Merit Seat%",
    "(AMU) Self finance%",
    "(AMU)Self finance%",
]


def _sql_like_to_regex(pattern: str) -> str:
    escaped = re.escape(pattern).replace("%", ".*").replace("_", ".")
    return f"^{escaped}$"


def _build_mcc_quota_options(raw_quotas: List[str]) -> List[Dict[str, str]]:
    """Returns canonical MCC Seat Pool options that have matching rows in raw_quotas."""
    options: List[Dict[str, str]] = []
    for val, label, pats in MCC_QUOTA_POOLS:
        regexes = [re.compile(_sql_like_to_regex(p), re.IGNORECASE) for p in pats]
        if any(any(rx.match(q) for rx in regexes) for q in raw_quotas):
            options.append({"value": val, "label": label})
    return options



def fetch_medical_filter_options(counselling_type: Optional[str] = None) -> Dict[str, Any]:
    """
    Returns available filter options from Supabase PostgreSQL (production) or local SQLite:
    academic_years, rounds, colleges, courses, college_types, categories, quotas, states, cities.
    """
    init_medical_database(counselling_type)

    is_pg = engine.dialect.name == "postgresql"

    # WHERE condition for Central vs State
    c_low = (counselling_type or "").lower().strip()
    is_central = c_low in ("central", "mcc", "aiq")
    is_state = c_low in ("state", "maha", "state_cet", "maharashtra")

    if is_pg:
        # Query Supabase PostgreSQL
        with engine.connect() as conn:
            where_cond = "1=1"
            if is_central:
                where_cond = "(c.exam_name LIKE '%MCC%' OR c.counselling_type = 'central')"
            elif is_state:
                where_cond = "(c.exam_name NOT LIKE '%MCC%' AND c.counselling_type != 'central')"

            academic_years = [
                r[0] for r in conn.execute(text(f"SELECT DISTINCT c.academic_year FROM medical_cutoffs c WHERE {where_cond} AND c.academic_year IS NOT NULL ORDER BY c.academic_year DESC")).fetchall()
            ]
            rounds = [
                r[0] for r in conn.execute(text(f"SELECT DISTINCT c.round FROM medical_cutoffs c WHERE {where_cond} AND c.round IS NOT NULL ORDER BY c.round ASC")).fetchall()
            ]
            colleges = [
                {
                    "id": r[0],
                    "college_code": r[1],
                    "college_name": r[2],
                    "college_full_name": r[3],
                    "college_type": r[4],
                    "city": r[5],
                    "state": r[6],
                }
                for r in conn.execute(text(f"""
                    SELECT DISTINCT col.id, col.college_code, col.college_name, col.college_full_name, col.college_type, col.city, col.state
                    FROM medical_colleges col
                    JOIN medical_cutoffs c ON c.college_id = col.id
                    WHERE {where_cond}
                    ORDER BY col.college_name ASC
                """)).fetchall()
            ]
            courses = [
                {
                    "id": r[0],
                    "course_code": r[1],
                    "course_name": r[2],
                    "degree_type": r[3],
                }
                for r in conn.execute(text(f"""
                    SELECT DISTINCT crs.id, crs.course_code, crs.course_name, crs.degree_type
                    FROM medical_courses crs
                    JOIN medical_cutoffs c ON c.course_id = crs.id
                    WHERE {where_cond}
                    ORDER BY crs.id ASC
                """)).fetchall()
            ]
            college_types = [
                r[0] for r in conn.execute(text(f"""
                    SELECT DISTINCT col.college_type
                    FROM medical_colleges col
                    JOIN medical_cutoffs c ON c.college_id = col.id
                    WHERE {where_cond} AND col.college_type IS NOT NULL
                    ORDER BY col.college_type ASC
                """)).fetchall()
            ]
            raw_categories = [
                r[0] for r in conn.execute(text(f"SELECT DISTINCT c.base_category FROM medical_cutoffs c WHERE {where_cond} AND c.base_category IS NOT NULL ORDER BY c.base_category ASC")).fetchall()
            ]
            raw_quotas = [
                r[0] for r in conn.execute(text(f"SELECT DISTINCT c.quota_category FROM medical_cutoffs c WHERE {where_cond} AND c.quota_category IS NOT NULL ORDER BY c.quota_category ASC")).fetchall()
            ]

            special_categories = []
            mcc_quotas = []
            if is_state:
                categories = [c for c in STATE_PRIMARY_CATEGORIES if c in raw_categories]
                special_categories = [c for c in STATE_SPECIAL_CATEGORIES if c in raw_categories]
                quotas = [q for q in raw_quotas if q not in GENERATED_BY_FILTER_A_AND_B]
            else:
                categories = [c for c in CENTRAL_PRIMARY_CATEGORIES if c in raw_categories]
                mcc_quotas = _build_mcc_quota_options(raw_quotas)
                quotas = [opt["label"] for opt in mcc_quotas]
            states = [
                r[0] for r in conn.execute(text(f"""
                    SELECT DISTINCT col.state
                    FROM medical_colleges col
                    JOIN medical_cutoffs c ON c.college_id = col.id
                    WHERE {where_cond} AND col.state IS NOT NULL AND col.state != ''
                    ORDER BY col.state ASC
                """)).fetchall()
            ]
            cities = [
                r[0] for r in conn.execute(text(f"""
                    SELECT DISTINCT col.city
                    FROM medical_colleges col
                    JOIN medical_cutoffs c ON c.college_id = col.id
                    WHERE {where_cond} AND col.city IS NOT NULL AND col.city != ''
                    ORDER BY col.city ASC
                """)).fetchall()
            ]

            return {
                "academic_years": academic_years,
                "rounds": rounds,
                "colleges": colleges,
                "courses": courses,
                "college_types": college_types,
                "categories": categories,
                "special_categories": special_categories,
                "quotas": quotas,
                "mcc_quotas": mcc_quotas,
                "states": states,
                "cities": cities,
            }

    # SQLite Fallback (Local Development)
    conn = get_medical_connection(counselling_type)
    try:
        cur = conn.cursor()
        where_cond = "1=1"
        if is_central:
            where_cond = "c.exam_name LIKE '%MCC%'"
        elif is_state:
            where_cond = "c.exam_name NOT LIKE '%MCC%'"

        cur.execute(f"SELECT DISTINCT c.academic_year FROM medical_cutoffs c WHERE {where_cond} AND c.academic_year IS NOT NULL ORDER BY c.academic_year DESC")
        academic_years = [r["academic_year"] for r in cur.fetchall() if r["academic_year"]]

        cur.execute(f"SELECT DISTINCT c.round FROM medical_cutoffs c WHERE {where_cond} AND c.round IS NOT NULL ORDER BY c.round ASC")
        rounds = [r["round"] for r in cur.fetchall() if r["round"]]

        cur.execute(f"""
            SELECT DISTINCT col.id, col.college_code, col.college_name, col.college_full_name, col.college_type, col.city, col.state 
            FROM medical_colleges col
            JOIN medical_cutoffs c ON c.college_id = col.id
            WHERE {where_cond}
            ORDER BY col.college_name ASC
        """)
        colleges = [
            {
                "id": r["id"],
                "college_code": r["college_code"],
                "college_name": r["college_name"],
                "college_full_name": r["college_full_name"],
                "college_type": r["college_type"],
                "city": r["city"],
                "state": r["state"],
            }
            for r in cur.fetchall()
        ]

        cur.execute(f"""
            SELECT DISTINCT crs.id, crs.course_code, crs.course_name, crs.degree_type 
            FROM medical_courses crs
            JOIN medical_cutoffs c ON c.course_id = crs.id
            WHERE {where_cond}
            ORDER BY crs.id ASC
        """)
        courses = [
            {
                "id": r["id"],
                "course_code": r["course_code"],
                "course_name": r["course_name"],
                "degree_type": r["degree_type"],
            }
            for r in cur.fetchall()
        ]

        cur.execute(f"""
            SELECT DISTINCT col.college_type 
            FROM medical_colleges col
            JOIN medical_cutoffs c ON c.college_id = col.id
            WHERE {where_cond} AND col.college_type IS NOT NULL 
            ORDER BY col.college_type ASC
        """)
        college_types = [r["college_type"] for r in cur.fetchall()]

        cur.execute(f"SELECT DISTINCT c.base_category FROM medical_cutoffs c WHERE {where_cond} AND c.base_category IS NOT NULL ORDER BY c.base_category ASC")
        raw_categories = [r["base_category"] for r in cur.fetchall() if r["base_category"]]

        cur.execute(f"SELECT DISTINCT c.quota_category FROM medical_cutoffs c WHERE {where_cond} AND c.quota_category IS NOT NULL ORDER BY c.quota_category ASC")
        raw_quotas = [r["quota_category"] for r in cur.fetchall() if r["quota_category"]]

        special_categories = []
        mcc_quotas = []
        if is_state:
            categories = [c for c in STATE_PRIMARY_CATEGORIES if c in raw_categories]
            special_categories = [c for c in STATE_SPECIAL_CATEGORIES if c in raw_categories]
            quotas = [q for q in raw_quotas if q not in GENERATED_BY_FILTER_A_AND_B]
        else:
            categories = [c for c in CENTRAL_PRIMARY_CATEGORIES if c in raw_categories]
            mcc_quotas = _build_mcc_quota_options(raw_quotas)
            quotas = [opt["label"] for opt in mcc_quotas]

        cur.execute(f"""
            SELECT DISTINCT col.state 
            FROM medical_colleges col
            JOIN medical_cutoffs c ON c.college_id = col.id
            WHERE {where_cond} AND col.state IS NOT NULL AND col.state != ''
            ORDER BY col.state ASC
        """)
        states = [r["state"] for r in cur.fetchall()]

        cur.execute(f"""
            SELECT DISTINCT col.city 
            FROM medical_colleges col
            JOIN medical_cutoffs c ON c.college_id = col.id
            WHERE {where_cond} AND col.city IS NOT NULL AND col.city != ''
            ORDER BY col.city ASC
        """)
        cities = [r["city"] for r in cur.fetchall()]

        return {
            "academic_years": academic_years,
            "rounds": rounds,
            "colleges": colleges,
            "courses": courses,
            "college_types": college_types,
            "categories": categories,
            "special_categories": special_categories,
            "quotas": quotas,
            "mcc_quotas": mcc_quotas,
            "states": states,
            "cities": cities,
        }
    finally:
        conn.close()


def query_medical_cutoffs(
    counselling_type: Optional[str] = None,
    academic_year: Optional[str] = None,
    round_name: Optional[str] = None,
    college_id: Optional[int] = None,
    college_name: Optional[str] = None,
    course_id: Optional[int] = None,
    course_name: Optional[str] = None,
    college_type: Optional[str] = None,
    state: Optional[str] = None,
    city: Optional[str] = None,
    category: Optional[str] = None,
    special_category: Optional[str] = None,
    defence_quota: Optional[str] = None,
    hilly_area: Optional[str] = None,
    mcc_quota: Optional[str] = None,
    pwd: Optional[str] = None,
    minority_quota: Optional[str] = None,
    cw_quota: Optional[str] = None,
    self_financed: Optional[str] = None,
    quota: Optional[str] = None,
    gender: Optional[str] = None,
    include_unreserved: bool = True,
    student_rank: Optional[int] = None,
    student_score: Optional[int] = None,
    rank_tolerance: Optional[int] = 0,
    min_rank: Optional[int] = None,
    max_rank: Optional[int] = None,
    min_score: Optional[int] = None,
    max_score: Optional[int] = None,
    page: int = 1,
    page_size: int = 50,
    sort_by: str = "rank_asc",
) -> Dict[str, Any]:
    """
    Search and filter cutoffs from Supabase PostgreSQL (production) or SQLite (local)
    with pagination and student chance calculation.
    """
    init_medical_database(counselling_type)

    is_pg = engine.dialect.name == "postgresql"

    where_clauses = ["1=1"]
    params: Dict[str, Any] = {}
    sqlite_params: List[Any] = []

    # Counselling Type filter: central (MCC) vs state (Maharashtra)
    if counselling_type:
        c_low = counselling_type.lower()
        if c_low in ("central", "mcc", "aiq"):
            where_clauses.append("(c.exam_name LIKE '%MCC%' OR c.counselling_type = 'central')")
        elif c_low in ("state", "maha", "state_cet"):
            where_clauses.append("(c.exam_name NOT LIKE '%MCC%' AND c.counselling_type != 'central')")

    # State filter
    if state:
        if "||" in state or "," in state:
            st_list = [s.strip() for s in re.split(r"\|\||,", state) if s.strip()]
            if is_pg:
                where_clauses.append("col.state = ANY(:st_list)")
                params["st_list"] = st_list
            else:
                placeholders = ",".join(["?"] * len(st_list))
                where_clauses.append(f"col.state IN ({placeholders})")
                sqlite_params.extend(st_list)
        else:
            if is_pg:
                where_clauses.append("col.state = :state")
                params["state"] = state.strip()
            else:
                where_clauses.append("col.state = ?")
                sqlite_params.append(state.strip())

    # City filter
    if city:
        if "||" in city or "," in city:
            ct_list = [c.strip() for c in re.split(r"\|\||,", city) if c.strip()]
            if is_pg:
                where_clauses.append("col.city = ANY(:ct_list)")
                params["ct_list"] = ct_list
            else:
                placeholders = ",".join(["?"] * len(ct_list))
                where_clauses.append(f"col.city IN ({placeholders})")
                sqlite_params.extend(ct_list)
        else:
            if is_pg:
                where_clauses.append("col.city = :city")
                params["city"] = city.strip()
            else:
                where_clauses.append("col.city = ?")
                sqlite_params.append(city.strip())

    # Academic Year filter
    if academic_year:
        if "," in academic_year:
            y_list = [y.strip() for y in academic_year.split(",") if y.strip()]
            if is_pg:
                where_clauses.append("c.academic_year = ANY(:y_list)")
                params["y_list"] = y_list
            else:
                placeholders = ",".join(["?"] * len(y_list))
                where_clauses.append(f"c.academic_year IN ({placeholders})")
                sqlite_params.extend(y_list)
        else:
            if is_pg:
                where_clauses.append("c.academic_year = :year")
                params["year"] = academic_year.strip()
            else:
                where_clauses.append("c.academic_year = ?")
                sqlite_params.append(academic_year.strip())

    # Round filter
    if round_name:
        if "," in round_name:
            r_list = [r.strip() for r in round_name.split(",") if r.strip()]
            if is_pg:
                where_clauses.append("c.round = ANY(:r_list)")
                params["r_list"] = r_list
            else:
                placeholders = ",".join(["?"] * len(r_list))
                where_clauses.append(f"c.round IN ({placeholders})")
                sqlite_params.extend(r_list)
        else:
            if is_pg:
                where_clauses.append("c.round = :round")
                params["round"] = round_name.strip()
            else:
                where_clauses.append("c.round = ?")
                sqlite_params.append(round_name.strip())

    # College ID
    if college_id:
        if is_pg:
            where_clauses.append("c.college_id = :college_id")
            params["college_id"] = college_id
        else:
            where_clauses.append("c.college_id = ?")
            sqlite_params.append(college_id)

    # College Name/Code query
    if college_name:
        if "||" in college_name:
            c_names = [c.strip() for c in college_name.split("||") if c.strip()]
        else:
            c_names = [college_name.strip()] if college_name.strip() else []
        if c_names:
            if is_pg:
                where_clauses.append("(col.college_name = ANY(:col_name_list) OR col.college_full_name = ANY(:col_name_list) OR col.college_code = ANY(:col_name_list))")
                params["col_name_list"] = c_names
            else:
                placeholders = ",".join(["?"] * len(c_names))
                where_clauses.append(f"(col.college_name IN ({placeholders}) OR col.college_full_name IN ({placeholders}) OR col.college_code IN ({placeholders}))")
                sqlite_params.extend(c_names)
                sqlite_params.extend(c_names)
                sqlite_params.extend(c_names)

    # Course ID
    if course_id:
        if is_pg:
            where_clauses.append("c.course_id = :course_id")
            params["course_id"] = course_id
        else:
            where_clauses.append("c.course_id = ?")
            sqlite_params.append(course_id)

    # Course Name query
    if course_name:
        if "||" in course_name:
            cr_names = [cr.strip() for cr in course_name.split("||") if cr.strip()]
        elif "," in course_name:
            cr_names = [cr.strip() for cr in course_name.split(",") if cr.strip()]
        else:
            cr_names = [course_name.strip()] if course_name.strip() else []
        if cr_names:
            if is_pg:
                where_clauses.append("(crs.course_name = ANY(:crs_name_list) OR crs.course_code = ANY(:crs_name_list))")
                params["crs_name_list"] = cr_names
            else:
                placeholders = ",".join(["?"] * len(cr_names))
                where_clauses.append(f"(crs.course_name IN ({placeholders}) OR crs.course_code IN ({placeholders}))")
                sqlite_params.extend(cr_names)
                sqlite_params.extend(cr_names)

    # College Type
    if college_type:
        t_list = [t.strip() for t in re.split(r"\|\||,", college_type) if t.strip()]
        if is_pg:
            where_clauses.append("col.college_type = ANY(:t_list)")
            params["t_list"] = t_list
        else:
            placeholders = ",".join(["?"] * len(t_list))
            where_clauses.append(f"col.college_type IN ({placeholders})")
            sqlite_params.extend(t_list)

    # Defence Quota filter (Def-1, Def-2, Def-3, or All Defence)
    active_def = defence_quota or (special_category if special_category and special_category.strip().lower() in ("defense", "defence") else None)
    if active_def:
        d_key = active_def.strip().lower()
        d_codes = DEFENCE_CODE_MAP.get(d_key, ["D1", "D2", "D3", "DEF1", "DEF2", "DEF3"])
        # Defence in state medical is general horizontal reservation (does not combine with caste categories)
        if category and category.strip().upper() != 'OPEN':
            where_clauses.append("1=0")
        else:
            if is_pg:
                where_clauses.append("c.quota_category = ANY(:d_codes)")
                params["d_codes"] = d_codes
            else:
                placeholders = ",".join(["?"] * len(d_codes))
                where_clauses.append(f"c.quota_category IN ({placeholders})")
                sqlite_params.extend(d_codes)

    # Hilly Area (HA - 3% Horizontal Quota) filter
    if hilly_area:
        ha_val = hilly_area.strip().lower()
        if ha_val in ("only", "yes", "ha"):
            where_clauses.append("(c.quota_category LIKE 'H%' AND c.quota_category NOT IN ('HA', 'PWD'))")
        elif ha_val in ("exclude", "no"):
            where_clauses.append("(c.quota_category NOT LIKE 'H%' OR c.quota_category = 'HA')")

    # Normalized Central MCC Seat Pool filter (collapses 127 raw strings into 10 core pools)
    resolved_mcc_pool = None
    if mcc_quota:
        mq_list = [m.strip() for m in re.split(r"\|\||,", mcc_quota) if m.strip()]
        like_patterns: List[str] = []
        for mq in mq_list:
            if mq in MCC_QUOTA_POOL_MAP:
                resolved_mcc_pool = mq
                like_patterns.extend(MCC_QUOTA_POOL_MAP[mq][1])
            elif mq in MCC_QUOTA_LABEL_MAP:
                resolved_mcc_pool = MCC_QUOTA_LABEL_MAP[mq][0]
                like_patterns.extend(MCC_QUOTA_LABEL_MAP[mq][1])
        if like_patterns:
            if is_pg:
                or_parts = []
                for idx, pat in enumerate(like_patterns):
                    pname = f"mcc_pat_{idx}"
                    or_parts.append(f"c.quota_category ILIKE :{pname}")
                    params[pname] = pat
                where_clauses.append(f"({' OR '.join(or_parts)})")
            else:
                or_parts = ["c.quota_category LIKE ?" for _ in like_patterns]
                where_clauses.append(f"({' OR '.join(or_parts)})")
                sqlite_params.extend(like_patterns)

    # Dedicated Minority Quota filter (Central MCC)
    if minority_quota:
        min_key = minority_quota.strip().lower()
        min_pats = MCC_MINORITY_MAP.get(min_key)
        if min_pats:
            if is_pg:
                or_parts = []
                for idx, pat in enumerate(min_pats):
                    pname = f"min_pat_{idx}"
                    or_parts.append(f"c.quota_category ILIKE :{pname}")
                    params[pname] = pat
                where_clauses.append(f"({' OR '.join(or_parts)})")
            else:
                or_parts = ["c.quota_category LIKE ?" for _ in min_pats]
                where_clauses.append(f"({' OR '.join(or_parts)})")
                sqlite_params.extend(min_pats)

    # Dedicated Armed Forces (CW) Quota filter (Central MCC: DU CW, IPU CW, All CW, Exclude)
    if cw_quota:
        cw_key = cw_quota.strip().lower()
        if cw_key == "exclude":
            all_cw_pats = MCC_CW_MAP["all_cw"]
            if is_pg:
                and_parts = []
                for idx, pat in enumerate(all_cw_pats):
                    pname = f"cw_exc_{idx}"
                    and_parts.append(f"c.quota_category NOT ILIKE :{pname}")
                    params[pname] = pat
                where_clauses.append(f"({' AND '.join(and_parts)})")
            else:
                and_parts = ["c.quota_category NOT LIKE ?" for _ in all_cw_pats]
                where_clauses.append(f"({' AND '.join(and_parts)})")
                sqlite_params.extend(all_cw_pats)
        elif cw_key in MCC_CW_MAP:
            cw_pats = MCC_CW_MAP[cw_key]
            if is_pg:
                or_parts = []
                for idx, pat in enumerate(cw_pats):
                    pname = f"cw_pat_{idx}"
                    or_parts.append(f"c.quota_category ILIKE :{pname}")
                    params[pname] = pat
                where_clauses.append(f"({' OR '.join(or_parts)})")
            else:
                or_parts = ["c.quota_category LIKE ?" for _ in cw_pats]
                where_clauses.append(f"({' OR '.join(or_parts)})")
                sqlite_params.extend(cw_pats)

    # Dedicated Self-Financed / Paid Seats filter (Central MCC: Deemed/Paid + Self-Financed + AMU Self-Finance)
    if self_financed:
        sf_val = self_financed.strip().lower()
        if sf_val in ("yes", "only", "true"):
            if is_pg:
                or_parts = []
                for idx, pat in enumerate(MCC_SELF_FINANCED_PATTERNS):
                    pname = f"sf_yes_{idx}"
                    or_parts.append(f"c.quota_category ILIKE :{pname}")
                    params[pname] = pat
                where_clauses.append(f"({' OR '.join(or_parts)})")
            else:
                or_parts = ["c.quota_category LIKE ?" for _ in MCC_SELF_FINANCED_PATTERNS]
                where_clauses.append(f"({' OR '.join(or_parts)})")
                sqlite_params.extend(MCC_SELF_FINANCED_PATTERNS)
        elif sf_val in ("no", "exclude", "false"):
            if is_pg:
                and_parts = []
                for idx, pat in enumerate(MCC_SELF_FINANCED_PATTERNS):
                    pname = f"sf_no_{idx}"
                    and_parts.append(f"c.quota_category NOT ILIKE :{pname}")
                    params[pname] = pat
                where_clauses.append(f"({' AND '.join(and_parts)})")
            else:
                and_parts = ["c.quota_category NOT LIKE ?" for _ in MCC_SELF_FINANCED_PATTERNS]
                where_clauses.append(f"({' AND '.join(and_parts)})")
                sqlite_params.extend(MCC_SELF_FINANCED_PATTERNS)

    # Category, PwD, and Special Category filtering
    is_central_mode = not (counselling_type and counselling_type.lower().strip() in ("state", "maha", "state_cet", "maharashtra"))

    if special_category and special_category.strip().lower() not in ("defense", "defence"):
        spec_val = special_category.strip()
        if category and category.strip().upper() != 'OPEN':
            cat_val = category.strip()
            # If PwD / PH is selected with a specific category, match category-specific PwD code (e.g. PHOBC) or fallback
            if spec_val in ('PwD / PH', 'PWD', 'PH') and cat_val in PWD_CATEGORY_MAP:
                pwd_code = PWD_CATEGORY_MAP[cat_val]
                if is_pg:
                    where_clauses.append("(c.base_category = 'PwD / PH' AND c.quota_category IN (:pwd_code, 'PH', 'PWD'))")
                    params["pwd_code"] = pwd_code
                else:
                    where_clauses.append("(c.base_category = 'PwD / PH' AND c.quota_category IN (?, 'PH', 'PWD'))")
                    sqlite_params.append(pwd_code)
            else:
                # Illogical combination (e.g. MKB/Orphan/Minority + Caste reservation)
                where_clauses.append("1=0")
        else:
            if is_pg:
                where_clauses.append("c.base_category = :spec_val")
                params["spec_val"] = spec_val
            else:
                where_clauses.append("c.base_category = ?")
                sqlite_params.append(spec_val)
    elif is_central_mode and (pwd or category) and not active_def:
        pwd_val = (pwd or "").strip().lower()
        raw_cat_list = [cat.strip() for cat in re.split(r"\|\||,", category) if cat.strip()] if category else []
        legacy_non_const = any(c not in CENTRAL_PRIMARY_CATEGORIES for c in raw_cat_list)

        if legacy_non_const:
            # Backward compatibility for bookmarks with base_category = 'PwD / PH', 'Minority', 'NRI / IQ'
            if is_pg:
                where_clauses.append("c.base_category = ANY(:cat_list)")
                params["cat_list"] = raw_cat_list
            else:
                placeholders = ",".join(["?"] * len(raw_cat_list))
                where_clauses.append(f"c.base_category IN ({placeholders})")
                sqlite_params.extend(raw_cat_list)
        else:
            cat_list = list(raw_cat_list)
            if cat_list and include_unreserved and not any(c.upper() == 'OPEN' for c in cat_list):
                cat_list.append('OPEN')

            def _pwd_suffix_for(c_name: str) -> str:
                return "%- Open PwD" if c_name.upper() == "OPEN" else f"%- {c_name.upper()} PwD"

            open_special_pool = bool(minority_quota) or (resolved_mcc_pool in ("nri", "foreign", "jain_minority", "muslim_minority"))

            if pwd_val == "only":
                where_clauses.append("c.quota_category LIKE '%PwD%'")
                if cat_list:
                    pwd_pats = [_pwd_suffix_for(c_name) for c_name in cat_list]
                    if is_pg:
                        or_parts = []
                        for idx, pat in enumerate(pwd_pats):
                            pname = f"pwd_cat_{idx}"
                            or_parts.append(f"c.quota_category ILIKE :{pname}")
                            params[pname] = pat
                        where_clauses.append(f"({' OR '.join(or_parts)})")
                    else:
                        or_parts = ["c.quota_category LIKE ?" for _ in pwd_pats]
                        where_clauses.append(f"({' OR '.join(or_parts)})")
                        sqlite_params.extend(pwd_pats)
            elif pwd_val == "all":
                if cat_list:
                    pwd_pats = [_pwd_suffix_for(c_name) for c_name in cat_list]
                    if is_pg:
                        base_cond = "c.base_category = ANY(:cat_list)"
                        params["cat_list"] = cat_list
                        or_parts = [base_cond]
                        if open_special_pool and any(c.upper() == "OPEN" for c in cat_list):
                            or_parts.append("c.quota_category ILIKE '%- Open'")
                        for idx, pat in enumerate(pwd_pats):
                            pname = f"pwd_cat_all_{idx}"
                            or_parts.append(f"c.quota_category ILIKE :{pname}")
                            params[pname] = pat
                        where_clauses.append(f"({' OR '.join(or_parts)})")
                    else:
                        placeholders = ",".join(["?"] * len(cat_list))
                        or_parts = [f"c.base_category IN ({placeholders})"]
                        sqlite_params.extend(cat_list)
                        if open_special_pool and any(c.upper() == "OPEN" for c in cat_list):
                            or_parts.append("c.quota_category LIKE '%- Open'")
                        for pat in pwd_pats:
                            or_parts.append("c.quota_category LIKE ?")
                            sqlite_params.append(pat)
                        where_clauses.append(f"({' OR '.join(or_parts)})")
            else:
                # Option A: Default (when Category is chosen) or explicit pwd='exclude' -> Non-PwD only
                where_clauses.append("c.quota_category NOT LIKE '%PwD%'")
                if cat_list:
                    if is_pg:
                        params["cat_list"] = cat_list
                        if open_special_pool and any(c.upper() == "OPEN" for c in cat_list):
                            where_clauses.append("(c.base_category = ANY(:cat_list) OR c.quota_category ILIKE '%- Open')")
                        else:
                            where_clauses.append("c.base_category = ANY(:cat_list)")
                    else:
                        placeholders = ",".join(["?"] * len(cat_list))
                        sqlite_params.extend(cat_list)
                        if open_special_pool and any(c.upper() == "OPEN" for c in cat_list):
                            where_clauses.append(f"(c.base_category IN ({placeholders}) OR c.quota_category LIKE '%- Open')")
                        else:
                            where_clauses.append(f"c.base_category IN ({placeholders})")
    elif category and not active_def:
        cat_list = [cat.strip() for cat in re.split(r"\|\||,", category) if cat.strip()]
        if include_unreserved and not any(c.upper() == 'OPEN' for c in cat_list):
            # Reserved category students are eligible for unreserved (OPEN) seat quota
            cat_list.append('OPEN')
        if is_pg:
            where_clauses.append("c.base_category = ANY(:cat_list)")
            params["cat_list"] = cat_list
        else:
            placeholders = ",".join(["?"] * len(cat_list))
            where_clauses.append(f"c.base_category IN ({placeholders})")
            sqlite_params.extend(cat_list)

    # Quota Category (raw quota string for backward compatibility)
    if quota:
        q_list = [q.strip() for q in re.split(r"\|\||,", quota) if q.strip()]
        if is_pg:
            where_clauses.append("c.quota_category = ANY(:q_list)")
            params["q_list"] = q_list
        else:
            placeholders = ",".join(["?"] * len(q_list))
            where_clauses.append(f"c.quota_category IN ({placeholders})")
            sqlite_params.extend(q_list)

    # Gender / Seat Quota filter
    if gender:
        g_val = gender.strip().lower()
        if g_val in ("women", "female", "w"):
            where_clauses.append(
                "((c.quota_category LIKE '%(W)%' OR c.quota_category LIKE '% (W)%' "
                "OR c.quota_category LIKE '%W' OR c.quota_category = 'W' "
                "OR c.quota_category LIKE '%Women%') "
                "AND c.quota_category NOT IN ('EWS', 'HEWS', 'PHEWS', 'PWD'))"
            )
        elif g_val in ("general", "male", "gen", "open"):
            where_clauses.append(
                "(NOT ((c.quota_category LIKE '%(W)%' OR c.quota_category LIKE '% (W)%' "
                "OR c.quota_category LIKE '%W' OR c.quota_category = 'W' "
                "OR c.quota_category LIKE '%Women%') "
                "AND c.quota_category NOT IN ('EWS', 'HEWS', 'PHEWS', 'PWD')))"
            )

    # Rank ranges
    if min_rank is not None:
        if is_pg:
            where_clauses.append("c.closing_rank >= :min_rank")
            params["min_rank"] = min_rank
        else:
            where_clauses.append("c.closing_rank >= ?")
            sqlite_params.append(min_rank)
    if max_rank is not None:
        if is_pg:
            where_clauses.append("c.closing_rank <= :max_rank")
            params["max_rank"] = max_rank
        else:
            where_clauses.append("c.closing_rank <= ?")
            sqlite_params.append(max_rank)

    # Score ranges
    if min_score is not None:
        if is_pg:
            where_clauses.append("c.closing_score >= :min_score")
            params["min_score"] = min_score
        else:
            where_clauses.append("c.closing_score >= ?")
            sqlite_params.append(min_score)
    if max_score is not None:
        if is_pg:
            where_clauses.append("c.closing_score <= :max_score")
            params["max_score"] = max_score
        else:
            where_clauses.append("c.closing_score <= ?")
            sqlite_params.append(max_score)

    # Student NEET AIR filter (filters colleges where student is eligible: closing_rank >= student_rank - rank_tolerance)
    if student_rank is not None:
        effective_rank = max(1, student_rank - (rank_tolerance or 0))
        if is_pg:
            where_clauses.append("(c.closing_rank IS NOT NULL AND c.closing_rank >= :effective_rank)")
            params["effective_rank"] = effective_rank
        else:
            where_clauses.append("(c.closing_rank IS NOT NULL AND c.closing_rank >= ?)")
            sqlite_params.append(effective_rank)

    # Student NEET Score filter
    if student_score is not None:
        if is_pg:
            where_clauses.append("(c.closing_score IS NULL OR c.closing_score <= :student_score)")
            params["student_score"] = student_score
        else:
            where_clauses.append("(c.closing_score IS NULL OR c.closing_score <= ?)")
            sqlite_params.append(student_score)

    where_sql = " AND ".join(where_clauses)

    is_central = counselling_type and counselling_type.lower() in ("central", "mcc", "aiq")
    order_map = {
        "rank_asc": "c.closing_rank ASC NULLS LAST, col.college_name ASC",
        "rank_desc": "c.closing_rank DESC NULLS LAST, col.college_name ASC",
        "score_desc": ("c.closing_rank ASC NULLS LAST, col.college_name ASC" if is_central else "c.closing_score DESC NULLS LAST, c.closing_rank ASC NULLS LAST"),
        "score_asc": ("c.closing_rank DESC NULLS LAST, col.college_name ASC" if is_central else "c.closing_score ASC NULLS LAST, c.closing_rank ASC NULLS LAST"),
        "year_desc": "c.academic_year DESC, c.round ASC, c.closing_rank ASC NULLS LAST",
        "year_asc": "c.academic_year ASC, c.round ASC, c.closing_rank ASC NULLS LAST",
        "college_asc": "col.college_name ASC, c.academic_year DESC",
        "course_asc": "crs.course_name ASC, c.closing_rank ASC NULLS LAST",
    }
    order_by_sql = order_map.get(sort_by, "c.closing_rank ASC NULLS LAST, col.college_name ASC")

    offset = (page - 1) * page_size

    if is_pg:
        # Execute in Supabase PostgreSQL
        with engine.connect() as conn:
            count_sql = f"""
                SELECT COUNT(*) AS total
                FROM medical_cutoffs c
                JOIN medical_colleges col ON c.college_id = col.id
                JOIN medical_courses crs ON c.course_id = crs.id
                WHERE {where_sql}
            """
            total = conn.execute(text(count_sql), params).scalar() or 0

            query_sql = f"""
                SELECT 
                    c.id, c.academic_year, c.round, c.quota_category, c.base_category,
                    c.opening_rank, c.closing_rank, c.opening_score, c.closing_score,
                    c.allotted_seats, c.exam_name,
                    col.id AS college_id, col.college_code, col.college_name, col.college_full_name, col.college_type, col.city, col.state,
                    crs.id AS course_id, crs.course_code, crs.course_name, crs.degree_type
                FROM medical_cutoffs c
                JOIN medical_colleges col ON c.college_id = col.id
                JOIN medical_courses crs ON c.course_id = crs.id
                WHERE {where_sql}
                ORDER BY {order_by_sql}
                LIMIT :limit OFFSET :offset
            """
            exec_params = {**params, "limit": page_size, "offset": offset}
            rows = conn.execute(text(query_sql), exec_params).mappings().fetchall()
    else:
        # Execute in SQLite
        conn = get_medical_connection(counselling_type)
        try:
            cur = conn.cursor()
            count_sql = f"""
                SELECT COUNT(*) AS total
                FROM medical_cutoffs c
                JOIN medical_colleges col ON c.college_id = col.id
                JOIN medical_courses crs ON c.course_id = crs.id
                WHERE {where_sql}
            """
            cur.execute(count_sql, sqlite_params)
            total = cur.fetchone()["total"]

            query_sql = f"""
                SELECT 
                    c.id, c.academic_year, c.round, c.quota_category, c.base_category,
                    c.opening_rank, c.closing_rank, c.opening_score, c.closing_score,
                    c.allotted_seats, c.exam_name,
                    col.id AS college_id, col.college_code, col.college_name, col.college_full_name, col.college_type, col.city, col.state,
                    crs.id AS course_id, crs.course_code, crs.course_name, crs.degree_type
                FROM medical_cutoffs c
                JOIN medical_colleges col ON c.college_id = col.id
                JOIN medical_courses crs ON c.course_id = crs.id
                WHERE {where_sql}
                ORDER BY {order_by_sql}
                LIMIT ? OFFSET ?
            """
            cur.execute(query_sql, sqlite_params + [page_size, offset])
            rows = cur.fetchall()
        finally:
            conn.close()

    items = []
    for r in rows:
        c_rank = r["closing_rank"]
        c_score = r["closing_score"]

        chance = None
        if student_rank is not None and c_rank is not None:
            if student_rank <= c_rank * 0.85:
                chance = "High"
            elif student_rank <= c_rank:
                chance = "Medium"
            elif rank_tolerance and c_rank >= (student_rank - rank_tolerance):
                chance = "Within Tolerance"
            elif student_rank <= c_rank * 1.10:
                chance = "Borderline"
            else:
                chance = "Low"
        elif student_score is not None and c_score is not None:
            diff = student_score - c_score
            if diff >= 20:
                chance = "High"
            elif diff >= 0:
                chance = "Medium"
            elif diff >= -15:
                chance = "Borderline"
            else:
                chance = "Low"

        items.append({
            "id": r["id"],
            "academic_year": r["academic_year"],
            "round": r["round"],
            "quota_category": r["quota_category"],
            "base_category": r["base_category"],
            "opening_rank": r["opening_rank"],
            "closing_rank": r["closing_rank"],
            "opening_score": r["opening_score"],
            "closing_score": r["closing_score"],
            "allotted_seats": r["allotted_seats"],
            "exam_name": r["exam_name"],
            "chance": chance,
            "college_id": r["college_id"],
            "college_code": r["college_code"],
            "college_name": r["college_name"],
            "college_full_name": r["college_full_name"],
            "college_type": r["college_type"],
            "city": r["city"],
            "state": r["state"],
            "course_id": r["course_id"],
            "course_code": r["course_code"],
            "course_name": r["course_name"],
            "degree_type": r["degree_type"],
        })

    total_pages = (total + page_size - 1) // page_size if total > 0 else 1

    return {
        "items": items,
        "total": total,
        "page": page,
        "page_size": page_size,
        "total_pages": total_pages,
    }


def get_medical_stats() -> Dict[str, Any]:
    """
    Returns counts of cutoffs, colleges, courses, available years from Supabase PostgreSQL (production)
    or local SQLite databases.
    """
    init_medical_database()

    is_pg = engine.dialect.name == "postgresql"

    if is_pg:
        with engine.connect() as conn:
            total_cutoffs = conn.execute(text("SELECT COUNT(id) FROM medical_cutoffs")).scalar() or 0
            mcc_cutoff_count = conn.execute(text("SELECT COUNT(id) FROM medical_cutoffs WHERE counselling_type = 'central' OR exam_name LIKE '%MCC%'")).scalar() or 0
            state_cutoff_count = conn.execute(text("SELECT COUNT(id) FROM medical_cutoffs WHERE (counselling_type = 'state' OR exam_name NOT LIKE '%MCC%') AND counselling_type != 'central'")).scalar() or 0
            total_colleges = conn.execute(text("SELECT COUNT(id) FROM medical_colleges")).scalar() or 0
            course_count = conn.execute(text("SELECT COUNT(DISTINCT course_id) FROM medical_cutoffs")).scalar() or 8
            years = [
                r[0] for r in conn.execute(text("SELECT DISTINCT academic_year FROM medical_cutoffs ORDER BY academic_year DESC")).fetchall()
            ]

            types_rows = conn.execute(text("""
                SELECT col.college_type, COUNT(c.id) as cnt
                FROM medical_colleges col
                JOIN medical_cutoffs c ON c.college_id = col.id
                GROUP BY col.college_type
            """)).fetchall()
            college_types = {r[0]: r[1] for r in types_rows if r[0]}

            breakdown_rows = conn.execute(text("""
                SELECT crs.course_code, COUNT(c.id) as cnt
                FROM medical_courses crs
                JOIN medical_cutoffs c ON c.course_id = crs.id
                GROUP BY crs.course_code
            """)).fetchall()
            courses_breakdown = {r[0]: r[1] for r in breakdown_rows}

            return {
                "cutoff_count": total_cutoffs,
                "college_count": total_colleges,
                "course_count": course_count or 8,
                "years": years,
                "college_types": college_types,
                "courses_breakdown": courses_breakdown,
                "mcc_cutoff_count": mcc_cutoff_count,
                "state_cutoff_count": state_cutoff_count,
            }

    # SQLite
    conn_c = get_medical_connection("central")
    mcc_cutoff_count = 0
    mcc_college_count = 0
    c_years = []
    try:
        cur_c = conn_c.cursor()
        cur_c.execute("SELECT COUNT(*) AS total FROM medical_cutoffs")
        mcc_cutoff_count = cur_c.fetchone()["total"]
        cur_c.execute("SELECT COUNT(*) AS total FROM medical_colleges")
        mcc_college_count = cur_c.fetchone()["total"]
        cur_c.execute("SELECT DISTINCT academic_year FROM medical_cutoffs ORDER BY academic_year DESC")
        c_years = [r["academic_year"] for r in cur_c.fetchall()]
    finally:
        conn_c.close()

    conn_s = get_medical_connection("state")
    state_cutoff_count = 0
    state_college_count = 0
    s_years = []
    courses_breakdown = {}
    try:
        cur_s = conn_s.cursor()
        cur_s.execute("SELECT COUNT(*) AS total FROM medical_cutoffs")
        state_cutoff_count = cur_s.fetchone()["total"]
        cur_s.execute("SELECT COUNT(*) AS total FROM medical_colleges")
        state_college_count = cur_s.fetchone()["total"]
        cur_s.execute("SELECT DISTINCT academic_year FROM medical_cutoffs ORDER BY academic_year DESC")
        s_years = [r["academic_year"] for r in cur_s.fetchall()]
        cur_s.execute("""
            SELECT crs.course_code, COUNT(c.id) as count 
            FROM medical_courses crs
            LEFT JOIN medical_cutoffs c ON c.course_id = crs.id
            GROUP BY crs.course_code
        """)
        courses_breakdown = {r["course_code"]: r["count"] for r in cur_s.fetchall()}
    finally:
        conn_s.close()

    all_years = sorted(list(set(c_years + s_years)), reverse=True)
    total_cutoffs = mcc_cutoff_count + state_cutoff_count
    total_colleges = mcc_college_count + state_college_count

    return {
        "cutoff_count": total_cutoffs,
        "college_count": total_colleges,
        "course_count": 8,
        "years": all_years,
        "college_types": {
            "Central / Deemed / AIIMS": mcc_college_count,
            "Maharashtra State": state_college_count
        },
        "courses_breakdown": courses_breakdown,
        "mcc_cutoff_count": mcc_cutoff_count,
        "state_cutoff_count": state_cutoff_count,
    }


def wipe_medical_database(counselling_type: Optional[str] = None):
    """
    Safely resets medical database in PostgreSQL and/or SQLite.
    """
    if engine.dialect.name == "postgresql":
        with engine.begin() as conn:
            if counselling_type:
                c_low = counselling_type.lower()
                if c_low in ("state", "maha", "state_cet"):
                    conn.execute(text("DELETE FROM medical_cutoffs WHERE counselling_type = 'state' OR exam_name NOT LIKE '%MCC%'"))
                else:
                    conn.execute(text("DELETE FROM medical_cutoffs WHERE counselling_type = 'central' OR exam_name LIKE '%MCC%'"))
            else:
                conn.execute(text("DELETE FROM medical_cutoffs"))
                conn.execute(text("DELETE FROM medical_colleges"))
                conn.execute(text("DELETE FROM medical_courses"))
                conn.execute(text("DELETE FROM medical_meta"))
                conn.execute(text("DELETE FROM medical_import_batches"))
        return

    # SQLite
    streams = []
    if counselling_type:
        c_low = counselling_type.lower()
        if c_low in ("state", "maha", "state_cet"):
            streams = ["state"]
        else:
            streams = ["central"]
    else:
        streams = ["central", "state"]

    for stream in streams:
        conn = get_medical_connection(stream)
        try:
            cur = conn.cursor()
            cur.execute("DELETE FROM medical_cutoffs;")
            cur.execute("DELETE FROM medical_colleges;")
            cur.execute("DELETE FROM medical_courses;")
            cur.execute("DELETE FROM medical_meta;")
            conn.commit()
        finally:
            conn.close()
