// 완성본 영상을 비공개 보관함(sns-edit/preview/)에 올릴 수 있는 주소를 한 카드·한 파일에만 내준다.
// 호출: 릴스 폴더 자동화/preview_upload.py. 표(ticket)는 Claude가 DB 카드 body.preview_ticket에 넣고 10분 뒤 못 쓴다.
const SB_URL = Deno.env.get("SUPABASE_URL")!;
const SR_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const H = { apikey: SR_KEY, Authorization: `Bearer ${SR_KEY}`, "Content-Type": "application/json" };
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  try {
    if (req.method !== "POST") return json({ error: "POST만 됩니다" }, 405);
    const { card, ticket, sha } = await req.json().catch(() => ({}));
    if (!UUID.test(card ?? "") || !UUID.test(ticket ?? "") || !/^[0-9a-f]{64}$/.test(sha ?? "")) return json({ error: "값이 올바르지 않습니다" }, 400);
    const found = await fetch(`${SB_URL}/rest/v1/sns_card?id=eq.${card}&select=t:body->preview_ticket`, { headers: H });
    if (!found.ok) throw new Error(`DB ${found.status}`);
    const t = (await found.json())[0]?.t;
    const age = Date.now() - Date.parse(t?.at ?? "");
    if (!t || t.token !== ticket || !(age >= -60_000 && age < 600_000)) return json({ error: "표가 없거나 10분이 지났습니다" }, 401);
    const path = `preview/${card}/${sha.slice(0, 16)}.mp4`;
    const res = await fetch(`${SB_URL}/storage/v1/object/upload/sign/sns-edit/${path}`, { method: "POST", headers: { ...H, "x-upsert": "true" }, body: "{}" });
    if (!res.ok) throw new Error(`보관함 ${res.status}`);
    return json({ path, url: `${SB_URL}/storage/v1${(await res.json()).url}` });
  } catch (e) {
    console.error(e);
    return json({ error: "서버 오류" }, 500);
  }
});
