"""온세스 영업 리드 적재·검수 (PC 전용, 2026-11-28)

  python scripts/onsess_leads_import.py preview leads.json   # 등록 전 미리보기(대상·키·중복, DB는 조회만)
  python scripts/onsess_leads_import.py import  leads.json   # 새 리드 적재(이미 있는 lead_key 는 건드리지 않음, status 는 review/pass/fail 중 지정 가능)
  python scripts/onsess_leads_import.py review  review.json  # lead_key 로 찾아 검수 결과(pass/fail) 반영
  python scripts/onsess_leads_import.py selftest

leads.json  = [{"company","industry","region","website","email","instagram","source","reason","dm_text","note"}, ...]
review.json = [{"lead_key" 또는 website/email/instagram, "status": "pass"|"fail", "note", "dm_text", "reason"}, ...]
서비스 키는 PC 환경변수 SUPABASE_SERVICE_ROLE_KEY 에서만 읽는다(저장소·협업방에 넣지 않음).
"""
import json
import os
import sys
import urllib.parse
import urllib.request
from datetime import datetime, timezone

SUPABASE_URL = "https://ipxbmrvadxrvuveujaaq.supabase.co"
TABLE = "ops_onsess_leads"
FIELDS = ("company", "industry", "region", "website", "email", "instagram", "source", "reason", "dm_text", "note")
REVIEW_FIELDS = ("note", "dm_text", "reason")


# 여러 업체가 같은 도메인을 쓰는 서비스: 도메인 + 첫 경로(업체 아이디)로 구분한다
# shortcut: 목록에 없는 공유 서비스는 도메인만으로 묶인다, 새 서비스가 보이면 여기에 추가
SHARED_HOSTS = {
    "litt.ly", "linktr.ee", "link.inpock.co.kr", "inpock.co.kr", "instabio.cc", "linkin.bio", "bio.link",
    "beacons.ai", "smartstore.naver.com", "m.smartstore.naver.com", "brand.naver.com", "blog.naver.com",
    "m.blog.naver.com", "instagram.com", "m.instagram.com", "pf.kakao.com", "notion.site", "linkbio.co", "link.me",
}
# 지도·플레이스 링크: 첫 경로가 업종(restaurant 등)이라 여러 업체가 한 키로 합쳐진다(2026-11-30 1차 이관 때 확인)
# → 이메일·인스타를 먼저 쓰고, 둘 다 없을 때만 주소 전체(경로 포함)를 키로 쓴다
PLACE_HOSTS = {
    "naver.me", "map.naver.com", "m.map.naver.com", "place.naver.com", "m.place.naver.com", "pcmap.place.naver.com",
    "booking.naver.com", "m.booking.naver.com", "place.map.kakao.com", "map.kakao.com", "maps.app.goo.gl",
}


def lead_key(r):
    """중복 기준: 도메인(공유 서비스는 도메인/아이디) > 이메일 > 인스타 아이디 (소문자). 지도 링크는 맨 뒤."""
    site = (r.get("website") or "").strip().lower()
    place = ""
    if site:
        parts = urllib.parse.urlsplit(site if "//" in site else "//" + site)
        host = (parts.hostname or "").removeprefix("www.")
        if host in PLACE_HOSTS:
            place = host + parts.path.rstrip("/")
        elif host in SHARED_HOSTS:
            seg = next((s for s in parts.path.split("/") if s), "")
            if seg:
                return f"{host}/{seg}"
            # 아이디 없는 공유 링크는 키로 못 쓴다 → 이메일·인스타로 넘어감
        elif host:
            return host
    email = (r.get("email") or "").strip().lower()
    if email:
        return email
    ig = (r.get("instagram") or "").strip().lower().split("?")[0].rstrip("/").split("/")[-1].lstrip("@")
    return "@" + ig if ig else place


def req(method, path, body=None, prefer="return=minimal"):
    key = os.environ.get("SUPABASE_SERVICE_ROLE_KEY")
    if not key:
        sys.exit("환경변수 SUPABASE_SERVICE_ROLE_KEY 가 없습니다.")
    r = urllib.request.Request(
        f"{SUPABASE_URL}/rest/v1/{path}", method=method,
        data=None if body is None else json.dumps(body, ensure_ascii=False).encode(),
        headers={"apikey": key, "Authorization": "Bearer " + key, "Content-Type": "application/json", "Prefer": prefer},
    )
    with urllib.request.urlopen(r) as res:
        return res.read().decode()


def plan(rows):
    """적재할 행과 건너뛸 행(키 없음·파일 내 중복)을 나눈다. 아무것도 보내지 않는다."""
    out, skipped, seen = [], [], {}
    for i, r in enumerate(rows, 1):
        k = lead_key(r)
        if not k or k in seen:
            skipped.append((i, r.get("company"), k, "키 없음" if not k else f"{seen[k]}번과 같은 키"))
            continue
        seen[k] = i
        out.append({"lead_key": k, "status": r.get("status") if r.get("status") in ("review", "pass", "fail") else "review",
                    **{f: str(r.get(f) or "").strip() for f in FIELDS}})
    return out, skipped


def do_preview(rows):
    """등록 전 미리보기: 대상·키·중복을 보여 준다. 서비스 키가 있으면 DB에 이미 있는 키도 읽어서(조회만) 표시."""
    out, skipped = plan(rows)
    existing = {}
    db_checked = bool(os.environ.get("SUPABASE_SERVICE_ROLE_KEY"))
    if db_checked:
        for start in range(0, len(out), 50):
            keys = ",".join(json.dumps(o["lead_key"], ensure_ascii=False) for o in out[start:start + 50])
            query = urllib.parse.urlencode({"select": "lead_key,status", "lead_key": f"in.({keys})"})
            res = req("GET", f"{TABLE}?{query}")
            existing.update((x["lead_key"], x["status"]) for x in json.loads(res))
    if db_checked:
        summary = f"신규 {len(out) - len(existing)} · DB 중복 {len(existing)}"
    else:
        summary = f"등록 후보 {len(out)} · DB 중복 미확인(서비스 키 없음)"
    print(f"파일 {len(rows)}행 → {summary} · 건너뜀 {len(skipped)}")
    for o in out:
        tag = "새로 적재" if db_checked else "DB 중복 미확인"
        if o["lead_key"] in existing:
            tag = f"이미 있음({existing[o['lead_key']]}) → 그대로 둠"
        print(f"  [{o['status']}] {o['company'] or '(이름 없음)'} | {o['lead_key']} | {tag}")
    for i, name, k, why in skipped:
        print(f"  건너뜀 {i}번 {name or '(이름 없음)'} | {k or '-'} | {why}")
    return out, skipped


def do_import(rows):
    out, skipped = plan(rows)
    for i, name, k, why in skipped:
        print("건너뜀:", i, name, why)
    if out:
        req("POST", f"{TABLE}?on_conflict=lead_key", out, "resolution=ignore-duplicates,return=minimal")
    print(f"적재 요청 {len(out)}건 (이미 있던 곳은 그대로 유지)")


def do_review(rows):
    for r in rows:
        k = r.get("lead_key") or lead_key(r)
        st = r.get("status")
        if not k or st not in ("pass", "fail"):
            print("건너뜀(키 없음 또는 status 가 pass/fail 아님):", r)
            continue
        row = {"status": st, "reviewed_at": datetime.now(timezone.utc).isoformat()}
        row.update({f: str(r[f]).strip() for f in REVIEW_FIELDS if f in r})
        # 검수대기·통과·탈락 단계만 바꾼다(발송완료·회신 건은 덮어쓰지 않음)
        q = f"{TABLE}?lead_key=eq.{urllib.parse.quote(k)}&status=in.(review,pass,fail)"
        res = req("PATCH", q, row, "return=representation")
        print(("반영" if json.loads(res or "[]") else "대상 없음(키 불일치 또는 이미 발송)"), k, st)


def selftest():
    assert lead_key({"website": "https://www.Abc.co.kr/shop?x=1"}) == "abc.co.kr"
    assert lead_key({"website": "abc.com"}) == "abc.com"
    assert lead_key({"email": " Hi@X.com "}) == "hi@x.com"
    assert lead_key({"instagram": "https://instagram.com/Some_Shop/"}) == "@some_shop"
    assert lead_key({"instagram": "@some_shop"}) == "@some_shop"
    assert lead_key({}) == ""
    # 같은 링크 서비스, 다른 업체 → 다른 키
    a, b = lead_key({"website": "https://litt.ly/shopA"}), lead_key({"website": "litt.ly/shopB?utm=1"})
    assert a == "litt.ly/shopa" and b == "litt.ly/shopb" and a != b
    assert lead_key({"website": "https://smartstore.naver.com/abc/products/1"}) == "smartstore.naver.com/abc"
    assert lead_key({"website": "https://litt.ly/", "email": "a@b.com"}) == "a@b.com"
    # 플레이스 링크는 업종 경로로 합쳐지지 않는다: 인스타 > 주소 전체
    p1 = {"website": "https://m.place.naver.com/restaurant/111", "instagram": "@cafe_a"}
    p2 = {"website": "https://m.place.naver.com/restaurant/222", "instagram": "https://www.instagram.com/cafe_b/?igsh=x"}
    assert lead_key(p1) == "@cafe_a" and lead_key(p2) == "@cafe_b"
    assert lead_key({"website": "https://map.naver.com/p/entry/place/111"}) != lead_key({"website": "https://map.naver.com/p/entry/place/222"})
    out, skipped = plan([p1, p2, dict(p1), {"company": "x"}])
    assert [o["lead_key"] for o in out] == ["@cafe_a", "@cafe_b"] and len(skipped) == 2
    assert plan([{**p1, "status": "pass"}])[0][0]["status"] == "pass"
    print("selftest OK")


if __name__ == "__main__":
    if len(sys.argv) >= 2 and sys.argv[1] == "selftest":
        selftest()
    elif len(sys.argv) == 3 and sys.argv[1] in ("preview", "import", "review"):
        with open(sys.argv[2], encoding="utf-8") as f:
            data = json.load(f)
        {"preview": do_preview, "import": do_import, "review": do_review}[sys.argv[1]](data)
    else:
        sys.exit(__doc__)
