"""
Maharashtra NEET Medical & AYUSH Cutoff Database Ingestion Script
================================================================
Reuses the coordinate-based summary parser, selection list parser,
and pre-ingestion validation from backend/app/services/medical_import_service.py.
"""

import argparse
import sys
import time
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(PROJECT_ROOT / "backend"))

from app.medical_db import (
    get_medical_connection,
    init_medical_database,
)
from app.services.medical_import_service import (
    parse_maha_summary_pdf,
    parse_maha_selection_pdf,
    save_medical_records,
)

DEFAULT_PDF_FOLDER = Path("/home/chaitanya/Desktop/pdf data")


def main():
    parser = argparse.ArgumentParser(description="Ingest Maharashtra State NEET Medical PDFs into medical_state.db")
    parser.add_argument("--pdf-dir", type=Path, default=DEFAULT_PDF_FOLDER, help="Directory containing State NEET PDFs")
    args = parser.parse_args()
    pdf_folder: Path = args.pdf_dir

    print("==========================================================")
    print("    Maharashtra NEET Medical Cutoff Database Ingestion     ")
    print("==========================================================")
    t0 = time.time()
    init_medical_database("state")

    jobs = [
        ("summary", "2024-25 cut off.pdf", "2024-2025", "Round 1"),
        ("summary", "2025-26 cut off.pdf", "2025-2026", "Round 1"),
        ("selection", "2026-2027 R1 MBBS BDS.pdf", "2026-2027", "Round 1"),
        ("selection", "2026-2027 R2 MBBS BDS.pdf", "2026-2027", "Round 2"),
        ("selection", "2026-2027 R1 BAMS BHMS BDS.pdf", "2026-2027", "Round 1"),
    ]

    ingested_files = []
    for kind, fname, year, rnd in jobs:
        fpath = pdf_folder / fname
        if not fpath.exists():
            print(f"  [!] Skipping missing file: {fpath}")
            continue
        print(f"\n[*] Parsing {fname} ({year} {rnd})...")
        if kind == "summary":
            recs = parse_maha_summary_pdf(fpath, year, rnd)
        else:
            recs = parse_maha_selection_pdf(fpath, year, rnd)
        saved = save_medical_records(recs, "state")
        print(f"  [+] Ingested {saved:,} validated cutoffs from {fname}.")
        ingested_files.append(fname)

    conn = get_medical_connection("state")
    try:
        cur = conn.cursor()
        c_count = cur.execute("SELECT COUNT(*) FROM medical_cutoffs").fetchone()[0]
        col_count = cur.execute("SELECT COUNT(*) FROM medical_colleges").fetchone()[0]
        crs_count = cur.execute("SELECT COUNT(*) FROM medical_courses").fetchone()[0]

        cur.execute(
            """
            INSERT INTO medical_meta (source_files, total_records, status, message)
            VALUES (?, ?, 'SUCCESS', ?)
            """,
            (
                ", ".join(ingested_files),
                c_count,
                f"Successfully populated {c_count} cutoffs across {col_count} colleges and {crs_count} courses.",
            ),
        )
        conn.commit()
    finally:
        conn.close()

    print("\n" + "=" * 58)
    print(f"DATABASE INGESTION COMPLETED IN {round(time.time() - t0, 2)} SECONDS!")
    print(f"Total Colleges: {col_count}")
    print(f"Total Courses:  {crs_count}")
    print(f"Total Cutoffs:  {c_count}")
    print("=" * 58)


if __name__ == "__main__":
    main()
