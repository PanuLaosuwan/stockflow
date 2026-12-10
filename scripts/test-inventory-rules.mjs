import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';

export async function testInventoryRules(call, eq, manager, base) {
  const today = new Intl.DateTimeFormat('en-CA', {timeZone:'Asia/Bangkok'}).format(new Date());
  const event = (await call('/events','POST',{name:'Inventory reservation test',venue:'Test',startDate:today,endDate:today},manager,201)).data;
  const root = '/events/'+event.id;
  const me = (await call('/auth/me','GET',undefined,manager)).data;
  await call(root+'/members','PUT',{userId:me.id,role:'ASSISTANT',pointIds:[]},manager);
  const point = async (name,kind) => (await call(root+'/points','POST',{name,kind},manager,201)).data;
  const stock = await point('Stock','STOCK'), bar = await point('Bar A','BAR'), other = await point('Bar B','BAR');
  const createProduct = async name => (await call(root+'/products/new','POST',{name,category:'เบียร์',primaryUnit:'ถาด',secondaryUnit:'กระป๋อง',unitsPerPrimary:10,volumeMl:330},manager,201)).data;
  const product = await createProduct('Received product'), never = await createProduct('Never received');
  const line = (primaryQuantity,secondaryQuantity=0,productId=product.id) => ({productId,primaryQuantity,secondaryQuantity,unitsPerPrimary:10});
  const receipt = async (primary,secondary=0) => call(root+'/receipts','POST',{requestId:randomUUID(),stockPointId:stock.id,receivedAt:new Date().toISOString(),note:'',lines:[line(primary,secondary)]},manager,201);
  const body = (sourceId,destinationId,primary,kind='TRANSFER') => ({sourceId,destinationId,kind,businessDate:today,occurredAt:new Date().toISOString(),lines:[line(primary)],requestId:randomUUID()});
  const movements = root+'/movements';
  const report = async () => (await call(movements,'GET',undefined,manager)).data;
  const available = async id => (await report()).available[id][product.id];
  const erase = (id,version=1) => call(movements+'/'+id,'DELETE',{version},manager);
  const confirm = (id,version=1,status=201) => call(movements+'/'+id+'/confirm','POST',{version},manager,status);
  await call(movements,'POST',body(stock.id,bar.id,1),manager,400);
  eq((await report()).receivedProductIds[stock.id],[]);
  await receipt(10);
  eq(await available(stock.id),100);
  eq((await report()).receivedProductIds[stock.id],[product.id]);
  const firstBody = body(stock.id,bar.id,6);
  const first = (await call(movements,'POST',firstBody,manager,201)).data;
  eq(await available(stock.id),40);
  eq((await call(movements,'POST',firstBody,manager,201)).data.id,first.id);
  eq(await available(stock.id),40);
  // Parallel requests must serialize the availability check and reservation.
  const contenders = await Promise.all([1,2].map(async () => {
    const response = await fetch(base+movements,{method:'POST',headers:{cookie:manager,'content-type':'application/json','x-stockflow':'1'},body:JSON.stringify(body(stock.id,other.id,3))});
    return {status:response.status,data:await response.json()};
  }));
  eq(contenders.map(r=>r.status).sort(),[201,400]);
  eq(await available(stock.id),10);
  await erase(contenders.find(r=>r.status===201).data.id);
  eq(await available(stock.id),40);
  // A failed multi-line transfer writes no lines or reservation.
  await call(movements,'POST',{...body(stock.id,bar.id,1),lines:[line(1),line(1,0,never.id)]},manager,400);
  eq(await available(stock.id),40);
  const edit = body(stock.id,bar.id,4); delete edit.requestId;
  await call(movements+'/'+first.id,'PUT',{...edit,version:1},manager);
  eq(await available(stock.id),60);
  await call(movements+'/'+first.id,'PUT',{...edit,lines:[line(11)],version:2},manager,400);
  eq((await report()).history.find(m=>m.id===first.id).version,2);
  await confirm(first.id,2);
  await confirm(first.id,2);
  eq(await available(stock.id),60);
  eq(await available(bar.id),40);
  // A real count replaces the previous ledger; later receipts and losses apply once.
  await sleep(5);
  const countBody = {pointId:stock.id,productId:product.id,businessDate:today,round:'OPEN',countedAt:new Date().toISOString(),version:0,unitsPerPrimary:10,dryPrimary:1,wetPrimary:0,wetSecondary:2,wetMl:0};
  await call(root+'/counts','PUT',countBody,manager);
  eq(await available(stock.id),12);
  await sleep(5);
  await receipt(0,5);
  eq(await available(stock.id),17);
  const loss = body(stock.id,null,0,'LOSS'); loss.lines=[line(0,2)];
  await call(movements,'POST',loss,manager,201);
  eq(await available(stock.id),15);
  const pending = (await call(movements,'POST',body(stock.id,bar.id,1),manager,201)).data;
  eq(await available(stock.id),5);
  // A lower count does not erase a pending reservation. Confirmation rechecks it.
  await call(root+'/counts','PUT',{...countBody,version:1,countedAt:new Date().toISOString(),dryPrimary:0,wetSecondary:8},manager);
  eq(await available(stock.id),-2);
  await confirm(pending.id,1,400);
  await erase(pending.id);
  eq(await available(stock.id),8);
  await call(root+'/counts','PUT',{...countBody,version:2,countedAt:new Date().toISOString(),dryPrimary:2,wetSecondary:0},manager);
  eq(await available(stock.id),20);
  // A reservation survives a later count and converts to one outgoing flow on confirmation.
  const delayed = (await call(movements,'POST',body(stock.id,bar.id,1),manager,201)).data;
  await call(root+'/counts','PUT',{...countBody,version:3,countedAt:new Date().toISOString(),dryPrimary:2,wetSecondary:0},manager);
  eq(await available(stock.id),10);
  await sleep(5);
  await confirm(delayed.id);
  eq(await available(stock.id),10);
  eq(await available(bar.id),50);
  // Received-and-zero stays visible, never-received remains absent.
  await call(movements,'POST',body(bar.id,null,5,'ISSUE'),manager,201);
  eq(await available(bar.id),0);
  const final = await report();
  eq(final.receivedProductIds[bar.id],[product.id]);
  eq(final.receivedProductIds[other.id],[]);
  eq(final.receivedProductIds[bar.id].includes(never.id),false);
  const countReport = (await call(root+'/counts','GET',undefined,manager)).data;
  eq(countReport.receivedProductIds[bar.id],[product.id]);
  eq(countReport.receivedProductIds[other.id],[]);
  // 03:00 belongs after 23:00 in the selected business day, not before it.
  await call(root+'/counts','PUT',{...countBody,businessDate:'2027-01-01',round:'H03',version:0,countedAt:'2027-01-01T03:00:00+07:00',dryPrimary:5,wetSecondary:0},manager);
  for (const [receivedAt,secondary] of [['2027-01-01T23:00:00+07:00',70],['2027-01-02T04:00:00+07:00',3]]) {
    await call(root+'/receipts','POST',{requestId:randomUUID(),stockPointId:stock.id,receivedAt,note:'',lines:[line(0,secondary)]},manager,201);
  }
  eq(await available(stock.id),53);
  // Partial liquor bottles do not authorize a full-bottle transfer.
  const liquor = (await call(root+'/products/new','POST',{name:'Partial liquor',category:'เหล้า',primaryUnit:'ขวด',secondaryUnit:'ขวด',unitsPerPrimary:1,volumeMl:700},manager,201)).data;
  const liquorLine = {productId:liquor.id,primaryQuantity:1,secondaryQuantity:0,unitsPerPrimary:1};
  await call(root+'/receipts','POST',{requestId:randomUUID(),stockPointId:stock.id,receivedAt:new Date().toISOString(),note:'',lines:[liquorLine]},manager,201);
  await sleep(5);
  await call(root+'/counts','PUT',{...countBody,productId:liquor.id,version:0,countedAt:new Date().toISOString(),unitsPerPrimary:1,dryPrimary:0,wetSecondary:0,wetMl:350},manager);
  eq((await report()).available[stock.id][liquor.id],0.5);
  await call(movements,'POST',{...body(stock.id,bar.id,1),lines:[liquorLine]},manager,400);
  // Primary-only products work through receipts, movements and count entry.
  const primaryInput = {name:'Primary only',category:'merchandise',primaryUnit:'ชิ้น',volumeMl:null};
  const primaryOnly = (await call(root+'/products/new','POST',primaryInput,manager,201)).data;
  eq(primaryOnly.secondaryUnit,''); eq(primaryOnly.unitsPerPrimary,1);
  await call('/products','POST',{...primaryInput,secondaryUnit:'ชิ้น'},manager,400);
  await call('/products','POST',{...primaryInput,unitsPerPrimary:12},manager,400);
  await call('/products/'+primaryOnly.id,'PUT',{...primaryInput,secondaryUnit:null},manager);
  const primaryLine = {productId:primaryOnly.id,primaryQuantity:3,secondaryQuantity:0,unitsPerPrimary:1};
  const primaryReceipt = {requestId:randomUUID(),stockPointId:stock.id,receivedAt:new Date().toISOString(),note:'',lines:[primaryLine]};
  await call(root+'/receipts','POST',{...primaryReceipt,lines:[{...primaryLine,secondaryQuantity:1}]},manager,400);
  await call(root+'/receipts','POST',primaryReceipt,manager,201);
  await call(movements,'POST',{...body(stock.id,null,1,'ISSUE'),lines:[{...primaryLine,secondaryQuantity:1}]},manager,400);
  const primaryTransfer = (await call(movements,'POST',{...body(stock.id,bar.id,1),lines:[primaryLine]},manager,201)).data;
  await confirm(primaryTransfer.id);
  eq((await report()).available[bar.id][primaryOnly.id],3);
  const primaryCount = {...countBody,pointId:bar.id,productId:primaryOnly.id,version:0,unitsPerPrimary:1,dryPrimary:1,wetPrimary:1,wetSecondary:0,countedAt:new Date().toISOString()};
  await call(root+'/counts','PUT',{...primaryCount,wetSecondary:1},manager,400);
  await call(root+'/counts/batch','PUT',{pointId:bar.id,businessDate:today,round:'OPEN',countedAt:primaryCount.countedAt,lines:[{productId:primaryOnly.id,version:0,unitsPerPrimary:1,dryPrimary:1,wetPrimary:1,wetSecondary:0,wetMl:0}]},manager);
  const primaryCountReport=(await call(root+'/counts?pointId='+bar.id+'&round=OPEN','GET',undefined,manager)).data;
  eq(primaryCountReport.counts.find(c=>c.productId===primaryOnly.id).wetUnits,1);
  await call('/events/'+event.id,'DELETE',undefined,manager);
  for (const p of [product,never,liquor,primaryOnly]) await call('/products/'+p.id,'DELETE',undefined,manager);
}
