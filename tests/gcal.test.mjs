import test from 'node:test';
import assert from 'node:assert/strict';
import { deleteNoteFromGoogleCalendar, fetchGoogleEvents, syncNoteToGoogleCalendar } from '../js/gcal.js';
import { FakeStorage, makeNote } from './helpers.mjs';

const TODAY = '2026-12-25';
const FAMILY = 'fam@group.calendar.google.com';

/** Google Calendar giả lập: đủ các thao tác mà app dùng, mỗi trang trả về tối đa pageSize sự kiện */
class FakeGoogleCalendar {
  events = new Map([[FAMILY, []]]);
  pageSize = 5;
  nextId = 1;

  add(event) {
    const saved = { id: `ev${this.nextId++}`, status: 'confirmed', ...event };
    this.events.get(FAMILY).push(saved);
    return saved;
  }

  get list() {
    return this.events.get(FAMILY);
  }

  get dates() {
    return this.list.map((ev) => ev.start.date || ev.start.dateTime).sort();
  }

  fetch = async (rawUrl, { method = 'GET', body } = {}) => {
    const url = new URL(rawUrl);
    const [, calendarId, eventId] = /\/calendars\/([^/]+)\/events(?:\/(.+))?$/.exec(url.pathname).map((x) => x && decodeURIComponent(x));
    const reply = (status, json) => ({ status, ok: status < 400, json: async () => json });
    const events = this.events.get(calendarId);
    if (!events) return reply(404, { error: { message: 'Not Found' } });

    const index = events.findIndex((ev) => ev.id === eventId);
    if (eventId && index < 0) return reply(404, { error: { message: 'Not Found' } });
    if (method === 'POST') return reply(200, this.add(JSON.parse(body)));
    if (method === 'PATCH') return reply(200, Object.assign(events[index], JSON.parse(body)));
    if (method === 'DELETE') {
      events.splice(index, 1);
      return reply(204);
    }
    if (eventId) return reply(200, events[index]);

    const prop = url.searchParams.get('privateExtendedProperty');
    const q = url.searchParams.get('q');
    const found = events.filter((ev) => {
      if (prop) return Object.entries(ev.extendedProperties?.private || {}).some(([k, v]) => `${k}=${v}` === prop);
      return !q || ev.summary.includes(q);
    });
    const offset = Number(url.searchParams.get('pageToken') || 0);
    const next = offset + this.pageSize;
    return reply(200, {
      items: structuredClone(found.slice(offset, next)),
      ...(next < found.length ? { nextPageToken: String(next) } : {})
    });
  };
}

let google;

test.beforeEach(() => {
  globalThis.localStorage = new FakeStorage();
  globalThis.sessionStorage = new FakeStorage();
  sessionStorage.setItem('amlich_gcal_token_session_v1', JSON.stringify({ accessToken: 't', expiresAt: Date.now() + 3_600_000 }));
  google = new FakeGoogleCalendar();
  globalThis.fetch = google.fetch;
});

test('Đẩy sinh nhật và ngày rằm chỉ tạo sự kiện sắp tới', async () => {
  const birthday = makeNote({ id: 'a', solarDate: '2026-03-20', repeat: 'yearly_solar' });
  const result = await syncNoteToGoogleCalendar(FAMILY, birthday, TODAY);
  assert.deepEqual(google.dates, ['2027-03-20', '2028-03-20', '2029-03-20']);
  assert.equal(result.syncedUntil, '2029-03-20');

  google.list.length = 0;
  await syncNoteToGoogleCalendar(FAMILY, makeNote({ id: 'b', solarDate: '2026-12-23', repeat: 'monthly_lunar' }), TODAY);
  assert.ok(google.list.length >= 12);
  assert.ok(google.dates.every((d) => d >= TODAY));
});

test('Đẩy lại nhiều lần không sinh sự kiện trùng, kể cả khi Google trả về nhiều trang', async () => {
  const note = makeNote({ solarDate: '2026-12-23', repeat: 'monthly_lunar' });
  const first = await syncNoteToGoogleCalendar(FAMILY, note, TODAY);
  const second = await syncNoteToGoogleCalendar(FAMILY, note, TODAY);
  assert.ok(first.eventIds.length > google.pageSize);
  assert.deepEqual(second.eventIds, first.eventIds);
  assert.equal(google.list.length, first.eventIds.length);
});

test('Sửa ghi chú thì sự kiện trên Google đổi theo, không để lại bản cũ', async () => {
  const note = makeNote({ title: 'Khám', solarDate: '2026-12-28' });
  await syncNoteToGoogleCalendar(FAMILY, note, TODAY);
  await syncNoteToGoogleCalendar(FAMILY, { ...note, title: 'Khám răng' }, TODAY);
  assert.deepEqual(google.list.map((ev) => ev.summary), ['Khám răng']);

  await syncNoteToGoogleCalendar(FAMILY, makeNote({ title: 'Khám răng', solarDate: '2026-12-30', time: '08:30' }), TODAY);
  assert.equal(google.list.length, 1);
  assert.equal(new Date(google.list[0].start.dateTime).getTime(), new Date(2026, 11, 30, 8, 30).getTime());
});

test('Ghi chú lặp giữ lại sự kiện đã qua khi cập nhật', async () => {
  const note = makeNote({ solarDate: '2026-03-20', repeat: 'yearly_solar' });
  await syncNoteToGoogleCalendar(FAMILY, note, '2026-01-01');
  await syncNoteToGoogleCalendar(FAMILY, note, TODAY);
  assert.deepEqual(google.dates, ['2026-03-20', '2027-03-20', '2028-03-20', '2029-03-20']);
});

test('Xóa ghi chú chỉ gỡ sự kiện của chính ghi chú đó', async () => {
  await syncNoteToGoogleCalendar(FAMILY, makeNote({ id: 'a', solarDate: '2026-04-26', repeat: 'yearly_lunar' }), TODAY);
  await syncNoteToGoogleCalendar(FAMILY, makeNote({ id: 'b', solarDate: '2026-12-28' }), TODAY);
  google.add({ summary: 'Sự kiện tự tạo', start: { date: '2026-12-29' } });

  await deleteNoteFromGoogleCalendar({ calendarId: FAMILY, noteId: 'a', eventId: null });
  assert.deepEqual(google.dates, ['2026-12-28', '2026-12-29']);
  await deleteNoteFromGoogleCalendar({ calendarId: 'lich-da-xoa', noteId: 'b', eventId: null });
});

test('Nhận lại sự kiện do bản 1.0 đẩy lên (chưa gắn mã ghi chú)', async () => {
  const legacy = (date, summary) => google.add({ summary, description: 'Tạo từ Lịch Âm Dương PWA', start: { date }, end: { date } });
  const first = legacy('2026-04-26', 'Giỗ (ÂL 10/3)');
  legacy('2027-04-16', 'Giỗ (ÂL 10/3)');
  legacy('2028-04-04', 'Giỗ (ÂL 10/3)');
  google.add({ summary: 'Giỗ (ÂL 10/3)', description: 'Do người khác tự tạo', start: { date: '2027-04-16' } });

  const note = makeNote({ title: 'Giỗ', solarDate: '2026-04-26', repeat: 'yearly_lunar', gcalEventId: first.id });
  await syncNoteToGoogleCalendar(FAMILY, note, TODAY);
  assert.deepEqual(google.dates, ['2026-04-26', '2027-04-16', '2027-04-16', '2028-04-04', '2029-04-23']);

  // Ghi chú một lần trùng tên với ghi chú khác: chỉ đụng tới đúng sự kiện đã lưu ID
  const mine = legacy('2026-12-28', 'Khám');
  legacy('2026-12-29', 'Khám');
  await deleteNoteFromGoogleCalendar({ calendarId: FAMILY, noteId: 'x', eventId: mine.id });
  assert.deepEqual(google.list.filter((ev) => ev.summary === 'Khám').map((ev) => ev.start.date), ['2026-12-29']);
});

test('Giờ 00:30 giữ nguyên, ghi chú cả ngày nhắc 20:00 tối hôm trước', async () => {
  await syncNoteToGoogleCalendar(FAMILY, makeNote({ id: 'a', solarDate: '2026-12-31', time: '00:30' }), TODAY);
  assert.equal(new Date(google.list[0].start.dateTime).getTime(), new Date(2026, 11, 31, 0, 30).getTime());

  await syncNoteToGoogleCalendar(FAMILY, makeNote({ id: 'b', solarDate: '2026-12-31' }), TODAY);
  assert.deepEqual(google.list[1].reminders.overrides, [{ method: 'popup', minutes: 240 }]);
});

test('Tải sự kiện lấy đủ mọi trang và kèm mã ghi chú', async () => {
  for (let i = 1; i <= 12; i++) google.add({ summary: `Việc ${i}`, start: { date: '2026-12-28' }, end: { date: '2026-12-29' } });
  await syncNoteToGoogleCalendar(FAMILY, makeNote({ id: 'n9', solarDate: '2026-12-30' }), TODAY);
  const events = await fetchGoogleEvents([{ id: FAMILY, summary: 'Gia đình' }], [FAMILY], 2026, 12);
  assert.equal(events.length, 13);
  assert.equal(events.at(-1).noteId, 'n9');
});
