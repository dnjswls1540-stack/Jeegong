"""온세스 영업 리드 적재·검수 (PC 전용, 2026-11-28)

  python scripts/onsess_leads_import.py import  leads.json   # 새 리드 적재(이미 있는 lead_key 는 건드리지 않음)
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
    "m.blog.naver.com", "instagram.com", "m.instagram.com", "pf.kakao.com", "place.map.kakao.com",
    "naver.me", "m.place.naver.com", "booking.naver.com", "notion.site", "linkbio.co", "link.me",
}


def lead_key(r):
    """중복 기준: 도메인(공유 서비스는 도메인/아이디) > 이메일 > 인스타 아이디 (소문자)."""
    site = (r.get("website") or "").strip().lower()
    if site:
        parts = urllib.parse.urlsplit(site if "//" in site else "//" + site)
        host = (parts.hostname or "").removeprefix("www.")
        if host in SHARED_HOSTS:
            seg = next((s for s in parts.path.split("/") if s), "")
            if seg:
                return f"{host}/{seg}"
            # 아이디 없는 공유 링크는 키로 못 쓴다 → 이메일·인스타로 넘어감
        elif host:
            return host
    email = (r.get("email") or "").strip().lower()
    if email:
        return email
    ig = (r.get("instagram") or "").strip().lower().lstrip("@").rstrip("/").split("/")[-1]
    return "@" + ig if ig else ""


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


def do_import(rows):
    out, seen = [], set()
    for r in rows:
        k = lead_key(r)
        if not k or k in seen:
            print("건너뜀(키 없음/파일 내 중복):", r.get("company"))
            continue
        seen.add(k)
        out.append({"lead_key": k, "status": "review", **{f: str(r.get(f) or "").strip() for f in FIELDS}})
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
    print("selftest OK")


if __name__ == "__main__":
    if len(sys.argv) >= 2 and sys.argv[1] == "selftest":
        selftest()
    elif len(sys.argv) == 3 and sys.argv[1] in ("import", "review"):
        with open(sys.argv[2], encoding="utf-8") as f:
            data = json.load(f)
        (do_import if sys.argv[1] == "import" else do_review)(data)
    else:
        sys.exit(__doc__)
