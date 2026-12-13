-- AI 협업방 잠금 2차: 공개 키만으로 읽기·쓰기·삭제·첨부하던 규칙 삭제 (2026-12-13)
drop policy room_rw on public.room_messages;
drop policy "room attachments upload 5m18zi_0" on storage.objects;
