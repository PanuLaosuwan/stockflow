import assert from 'node:assert/strict';
import { calculateCountUsage } from '../apps/api/dist/modules/team/count-usage.js';
const observation = (round, dryUnits, extra = {}) => ({ pointId:'bar', productId:'beer', round, dryUnits, wetUnits:0, wetMl:0, updatedAt:new Date(), ...extra });
const flow = (time, quantity) => ({pointId:'bar',productId:'beer',quantity,at:new Date(`2027-04-13T${time}:00+07:00`)});
const current = [observation('H21',60),observation('H23',50),observation('H01',40),observation('CLOSE',30)];
const flows = [flow('20:00',20),flow('20:30',-5),flow('21:30',30),flow('00:30',-10),flow('02:00',5)];
const calculate = (rows=current, volumes=new Map()) => calculateCountUsage(rows,flows,volumes).map(row=>row.usageUnits);
assert.deepEqual(calculate(),[null,null,null,10]);
assert.equal(calculateCountUsage([observation('CLOSE',0)],[],new Map())[0].usageUnits,0);
assert.deepEqual(calculate([observation('CLOSE',150)]),[-110]);
assert.deepEqual(calculate([observation('CLOSE',60,{wetUnits:2,wetMl:350})],new Map([['beer',700]])),[-22.5]);
assert.equal(calculate([observation('CLOSE',60,{wetMl:350})])[0],null);
assert.deepEqual(calculate([]),[]);
assert.deepEqual(calculate([observation('OPEN',100)]),[null]);
console.log('PASS count usage: same-day flows, close only, missing close, wet/ml, missing data, zero and negatives');

// Regression: a delivery at any time belongs to the closing-day calculation.
assert.equal(calculateCountUsage([observation('CLOSE',300)],[flow('23:59',300)],new Map())[0].usageUnits,0);
assert.equal(calculateCountUsage([observation('OPEN',300)],[flow('23:59',300)],new Map())[0].usageUnits,null);

const firstDay = new Date('2027-04-13T00:00:00Z');
const secondDay = new Date('2027-04-14T00:00:00Z');
const thirdDay = new Date('2027-04-15T00:00:00Z');
const dailyRows = calculateCountUsage([
  {...observation('CLOSE',80),businessDate:firstDay},
  {...observation('CLOSE',50),businessDate:secondDay},
], [
  {...flow('23:59',300),businessDate:firstDay},
  {...flow('09:00',100),businessDate:secondDay},
  {...flow('10:00',-5),businessDate:secondDay},
  {...flow('12:00',999),businessDate:thirdDay},
],new Map());
assert.deepEqual(dailyRows.map(row=>row.usageUnits),[220,45]);
assert.equal(dailyRows.reduce((sum,row)=>sum+row.usageUnits,0),265);
console.log('PASS multi-day usage: independent day calculations, no unclosed-day flow leakage');
