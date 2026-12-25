import test from 'node:test';
import assert from 'node:assert/strict';
import { checkAndTriggerNotifications } from '../js/notifications.js';
import { FakeStorage, makeNote } from './helpers.mjs';

const sent = [];

class FakeNotification {
  static permission = 'granted';
  constructor(title) {
    sent.push(title);
  }
}

test.beforeEach(() => {
  sent.length = 0;
  globalThis.localStorage = new FakeStorage();
  globalThis.window = { Notification: FakeNotification };
  globalThis.Notification = FakeNotification;
});

async function openAppAt(t, date, notes) {
  t.mock.timers.reset();
  t.mock.timers.enable({ apis: ['Date'], now: date });
  await checkAndTriggerNotifications({
    notes,
    externalEvents: [],
    settings: { notifyEnabled: true, notifyMung1Ram: false }
  });
}

test('Nhắc trước 1 ngày báo từ hôm trước và chỉ báo 1 lần', async (t) => {
  const notes = [makeNote({ title: 'Khám', solarDate: '2026-12-26', time: '09:00', remindMinutes: 1440 })];
  await openAppAt(t, new Date(2026, 11, 25, 8, 55), notes);
  assert.deepEqual(sent, [], 'chưa tới 24 giờ trước');
  await openAppAt(t, new Date(2026, 11, 25, 9, 5), notes);
  assert.deepEqual(sent, ['Ngày mai 09:00: Khám']);
  await openAppAt(t, new Date(2026, 11, 26, 8, 50), notes);
  assert.equal(sent.length, 1);
});

test('Nhắc trước 30 phút, tính đúng cả khi qua nửa đêm', async (t) => {
  const notes = [makeNote({ title: 'Ra sân bay', solarDate: '2026-12-26', time: '00:15', remindMinutes: 30 })];
  await openAppAt(t, new Date(2026, 11, 25, 23, 30), notes);
  assert.deepEqual(sent, []);
  await openAppAt(t, new Date(2026, 11, 25, 23, 50), notes);
  assert.deepEqual(sent, ['Ngày mai 00:15: Ra sân bay']);
});
