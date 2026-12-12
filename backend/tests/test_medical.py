import pytest
from fastapi.testclient import TestClient
from app.main import app
from app.medical_db import (
    get_medical_connection,
    fetch_medical_filter_options,
    query_medical_cutoffs,
    get_medical_stats,
)

client = TestClient(app)


def test_medical_db_connection_and_stats():
    conn = get_medical_connection()
    assert conn is not None
    conn.close()

    stats = get_medical_stats()
    assert stats["cutoff_count"] > 0
    assert stats["college_count"] > 0
    assert stats["course_count"] > 0
    assert "2026-2027" in stats["years"]
    assert "MBBS" in stats["courses_breakdown"]


def test_medical_filter_options():
    options = fetch_medical_filter_options()
    assert len(options["academic_years"]) >= 2
    assert len(options["colleges"]) > 0
    assert len(options["courses"]) >= 3
    assert "Government/Aided" in options["college_types"]
    assert "OPEN" in options["categories"]


def test_medical_cutoffs_query_basic():
    res = query_medical_cutoffs(page=1, page_size=10)
    assert res["total"] > 0
    assert len(res["items"]) <= 10
    item = res["items"][0]
    assert "college_name" in item
    assert "course_code" in item
    assert "quota_category" in item
    assert "closing_rank" in item


def test_medical_cutoffs_query_with_filters():
    # Filter for MBBS and Government
    res = query_medical_cutoffs(
        course_name="MBBS",
        college_type="Government/Aided",
        page=1,
        page_size=20,
    )
    assert res["total"] > 0
    for itm in res["items"]:
        assert itm["course_code"] == "MBBS"
        assert itm["college_type"] == "Government/Aided"


def test_medical_student_rank_predictor():
    res = query_medical_cutoffs(
        course_name="MBBS",
        student_rank=10000,
        page=1,
        page_size=10,
    )
    assert res["total"] > 0
    for itm in res["items"]:
        if itm["chance"]:
            assert itm["chance"] in ["High", "Medium", "Borderline", "Low"]


def test_medical_api_endpoints():
    # 1. Filter options
    resp = client.get("/api/medical/filter-options")
    assert resp.status_code == 200
    data = resp.json()
    assert "academic_years" in data
    assert "colleges" in data

    # 2. Cutoffs search
    resp2 = client.get("/api/medical/cutoffs?course_name=BDS&page=1&page_size=10")
    assert resp2.status_code == 200
    d2 = resp2.json()
    assert d2["total"] > 0

    # 3. Stats
    resp3 = client.get("/api/medical/stats")
    assert resp3.status_code == 200
    d3 = resp3.json()
    assert d3["cutoff_count"] > 0

    # 4. CSV Export
    resp4 = client.get("/api/medical/export?course_name=MBBS")
    assert resp4.status_code == 200
    assert "attachment" in resp4.headers.get("content-disposition", "")
    assert "Academic Year" in resp4.text


def test_medical_upload_and_progress():
    # 1. Reject non-PDF
    bad_resp = client.post(
        "/api/medical/upload",
        files={"file": ("sample.txt", b"not a pdf", "text/plain")},
    )
    assert bad_resp.status_code == 400

    # 2. Check 404 for invalid task id
    prog_resp = client.get("/api/medical/upload/progress/non_existent_task_id")
    assert prog_resp.status_code == 404


def test_medical_normalized_state_filters():
    # 1. Def-1 unifies D1 and DEF1
    d1_resp = client.get("/api/medical/cutoffs?counselling_type=state&defence_quota=def1")
    assert d1_resp.status_code == 200
    d1_data = d1_resp.json()
    assert d1_data["total"] == 250
    d1_quotas = set(item["quota_category"] for item in d1_data["items"])
    assert d1_quotas.issubset({"D1", "DEF1"})

    # 2. Def-2 unifies D2 and DEF2
    d2_resp = client.get("/api/medical/cutoffs?counselling_type=state&defence_quota=def2")
    assert d2_resp.status_code == 200
    d2_data = d2_resp.json()
    assert d2_data["total"] == 212
    d2_quotas = set(item["quota_category"] for item in d2_data["items"])
    assert d2_quotas.issubset({"D2", "DEF2"})

    # 3. All Defence unifies all 6 subcategories
    def_all_resp = client.get("/api/medical/cutoffs?counselling_type=state&defence_quota=all_def")
    assert def_all_resp.status_code == 200
    def_all_data = def_all_resp.json()
    assert def_all_data["total"] == 617

    # 4. Illogical combination (Defence + Caste) returns 0 results
    ill_resp = client.get("/api/medical/cutoffs?counselling_type=state&defence_quota=def1&category=OBC")
    assert ill_resp.status_code == 200
    assert ill_resp.json()["total"] == 0

    # 5. Hilly Area (HA) combined with Caste (OBC)
    ha_resp = client.get("/api/medical/cutoffs?counselling_type=state&hilly_area=only&category=OBC")
    assert ha_resp.status_code == 200
    ha_data = ha_resp.json()
    assert ha_data["total"] > 0
    ha_quotas = set(item["quota_category"] for item in ha_data["items"])
    assert "HOBC" in ha_quotas


def test_medical_normalized_central_filters():
    # 1. Filter options return 5 constitutional categories and 10 core mcc_quotas
    opt_resp = client.get("/api/medical/filter-options?counselling_type=central")
    assert opt_resp.status_code == 200
    opt_data = opt_resp.json()
    assert opt_data["categories"] == ["OPEN", "OBC", "EWS", "SC", "ST"]
    assert opt_data["special_categories"] == []
    assert len(opt_data["mcc_quotas"]) == 10

    # 2. Self-financed / Paid Seats filter (yes = 726 total including AMU self finance; no = excludes them)
    sf_yes = client.get("/api/medical/cutoffs?counselling_type=central&self_financed=yes")
    assert sf_yes.status_code == 200
    assert sf_yes.json()["total"] == 726

    sf_no = client.get("/api/medical/cutoffs?counselling_type=central&self_financed=no")
    assert sf_no.status_code == 200
    assert sf_no.json()["total"] == 18335 - 726

    # 3. Legacy mcc_quota=deemed_paid still works (714 total)
    deemed_resp = client.get("/api/medical/cutoffs?counselling_type=central&mcc_quota=deemed_paid")
    assert deemed_resp.status_code == 200
    assert deemed_resp.json()["total"] == 714

    # 4. ESIC unifies ESIC Quota + Employee s State Insurance Scheme + ESI-IP Nursing (522 total)
    esic_resp = client.get("/api/medical/cutoffs?counselling_type=central&mcc_quota=esic")
    assert esic_resp.status_code == 200
    assert esic_resp.json()["total"] == 522

    # 5. NRI unifies all 6 NRI / Non-Resident Indian variants (386 total)
    nri_resp = client.get("/api/medical/cutoffs?counselling_type=central&mcc_quota=nri")
    assert nri_resp.status_code == 200
    assert nri_resp.json()["total"] == 386

    # 6. AIQ + B.Sc. Nursing merges B.Sc Nursing All India seamlessly (196 total)
    nursing_aiq = client.get("/api/medical/cutoffs?counselling_type=central&mcc_quota=aiq&course_name=B.Sc.+Nursing")
    assert nursing_aiq.status_code == 200
    assert nursing_aiq.json()["total"] == 196

    # 7. Dedicated Minority Quota filter (all=51, muslim_obc=6, muslim_women=6, jain_minority=12)
    assert client.get("/api/medical/cutoffs?counselling_type=central&minority_quota=all").json()["total"] == 51
    assert client.get("/api/medical/cutoffs?counselling_type=central&minority_quota=muslim_obc").json()["total"] == 6
    assert client.get("/api/medical/cutoffs?counselling_type=central&minority_quota=muslim_women").json()["total"] == 6
    assert client.get("/api/medical/cutoffs?counselling_type=central&minority_quota=jain_minority").json()["total"] == 12

    # 8. Dedicated Armed Forces CW Quota filter (du_cw=130, ipu_cw=56, all_cw=186)
    assert client.get("/api/medical/cutoffs?counselling_type=central&cw_quota=du_cw").json()["total"] == 130
    assert client.get("/api/medical/cutoffs?counselling_type=central&cw_quota=ipu_cw").json()["total"] == 56
    assert client.get("/api/medical/cutoffs?counselling_type=central&cw_quota=all_cw").json()["total"] == 186

    # 9. Option A: OBC + default pwd excludes PwD seats
    obc_reg = client.get("/api/medical/cutoffs?counselling_type=central&mcc_quota=aiq&category=OBC&include_unreserved=false&page_size=20")
    assert obc_reg.status_code == 200
    obc_reg_data = obc_reg.json()
    assert obc_reg_data["total"] > 0
    assert all("PwD" not in item["quota_category"] for item in obc_reg_data["items"])

    # 10. OBC + pwd=only strictly returns OBC PwD when include_unreserved=false
    obc_pwd = client.get("/api/medical/cutoffs?counselling_type=central&mcc_quota=aiq&category=OBC&pwd=only&include_unreserved=false&page_size=20")
    assert obc_pwd.status_code == 200
    obc_pwd_data = obc_pwd.json()
    assert obc_pwd_data["total"] > 0
    assert all(item["quota_category"] == "All India Quota (AIQ) - OBC PwD" for item in obc_pwd_data["items"])


def test_medical_database_integrity():
    """Ensures neither state nor central medical DB contains test entries or invalid ranks/scores."""
    from app.medical_db import load_maharashtra_college_lookup

    lookup = load_maharashtra_college_lookup()
    assert not any(k.upper().startswith("TEST") for k in lookup.keys())

    for ctype in ("state", "central"):
        conn = get_medical_connection(ctype)
        try:
            cur = conn.cursor()
            test_cols = cur.execute(
                "SELECT COUNT(*) FROM medical_colleges WHERE UPPER(college_code) LIKE 'TEST%' OR LOWER(college_name) LIKE '%test medical%'"
            ).fetchone()[0]
            assert test_cols == 0, f"Found test colleges in {ctype} DB"

            bad_ranks = cur.execute(
                """
                SELECT COUNT(*) FROM medical_cutoffs
                WHERE opening_rank <= 0 OR closing_rank <= 0
                   OR (opening_rank IS NOT NULL AND closing_rank IS NOT NULL AND opening_rank > closing_rank)
                   OR opening_rank > 2500000 OR closing_rank > 2500000
                """
            ).fetchone()[0]
            assert bad_ranks == 0, f"Found {bad_ranks} invalid rank rows in {ctype} DB"

            bad_scores = cur.execute(
                """
                SELECT COUNT(*) FROM medical_cutoffs
                WHERE opening_score <= 0 OR opening_score > 720
                   OR closing_score <= 0 OR closing_score > 720
                   OR (opening_score IS NOT NULL AND closing_score IS NOT NULL AND opening_score < closing_score)
                """
            ).fetchone()[0]
            assert bad_scores == 0, f"Found {bad_scores} invalid score rows in {ctype} DB"

            if ctype == "state":
                bad_a = cur.execute("SELECT COUNT(*) FROM medical_cutoffs WHERE quota_category = 'A'").fetchone()[0]
                assert bad_a == 0, "Found truncated 'A' quota_category in state DB"
        finally:
            conn.close()


def test_validate_medical_record():
    from app.services.medical_import_service import validate_medical_record

    assert validate_medical_record({
        "college_code": "1101", "college_name": "GMC Mumbai",
        "opening_rank": 100, "closing_rank": 500,
        "opening_score": 680, "closing_score": 650, "allotted_seats": 10,
    }) is True
    assert validate_medical_record({
        "college_code": "TEST999", "college_name": "Test Medical College",
        "opening_rank": 100, "closing_rank": 500,
    }) is False
    assert validate_medical_record({
        "college_code": "1101", "college_name": "GMC Mumbai",
        "opening_rank": 900, "closing_rank": 500,
    }) is False
    assert validate_medical_record({
        "college_code": "1101", "college_name": "GMC Mumbai",
        "opening_rank": 100, "closing_rank": 5000000,
    }) is False
    assert validate_medical_record({
        "college_code": "1101", "college_name": "GMC Mumbai",
        "opening_score": 600, "closing_score": 750,
    }) is False


