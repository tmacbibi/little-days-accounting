import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateEvent, HSR_STATION_MILEAGE, isDoubleTaipei } from '../js/rules.js';

const taxiRows = [
  { type: '計程車', amount: 393, note: 'Uber 去程' },
  { type: '計程車', amount: 638, note: 'Uber 回程' }
];

for (const eventType of ['雙北內開會或洽公', '一般請款']) {
  test(`${eventType}: taxi expense rows are counted once`, () => {
    const c = calculateEvent({ eventType, transport: '無交通費', expenses: taxiRows });
    assert.equal(c.claimTotal, 1031);
    assert.equal(c.generalAmount, 1031);
    assert.deepEqual(c.generalRows, [{ summary: '計程車', amount: 1031 }]);
  });
}

test('雙北內: taxi rows plus meal and parking keep their own rows without doubling', () => {
  const c = calculateEvent({ eventType: '雙北內開會或洽公', transport: '無交通費', expenses: [
    ...taxiRows, { type: '停車費', amount: 270 }, { type: '會議餐食', amount: 230 }
  ] });
  assert.equal(c.claimTotal, 1031 + 270 + 230);
});

test('國內出差: taxi row is still counted once in travel traffic', () => {
  const c = calculateEvent({ eventType: '國內出差', transport: '高鐵', highSpeedRailFare: 2100,
    mealMode: '定額膳費', lunch: true, dinner: true,
    expenses: [{ type: '停車費', amount: 200 }, { type: '里程補助', km: 20 }, { type: '計程車', amount: 165 }] });
  assert.equal(c.claimTotal, 2985);
});

test('HSR station mileage presets are 20 km and 40 km', () => {
  assert.deepEqual(HSR_STATION_MILEAGE.map(x => x.km), [20, 40]);
});

test('double-Taipei detection for meal warning', () => {
  assert.equal(isDoubleTaipei('臺北大巨蛋'), true);
  assert.equal(isDoubleTaipei('', '新北市政府'), true);
  assert.equal(isDoubleTaipei('嘉義縣', '嘉義縣政府'), false);
  assert.equal(isDoubleTaipei('高雄市', '高雄市政府交通局'), false);
});
