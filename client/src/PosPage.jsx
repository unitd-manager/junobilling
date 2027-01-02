import { useEffect, useRef, useState } from 'react';
import axios from 'axios';

const rupee = n => Number(n || 0).toFixed(2);
const api = async (url, body) => (await (body === undefined ? axios.get('/api/pos/' + url) : axios.post('/api/pos/' + url, body))).data;
const message = e => e.response?.data?.message || 'Request failed. Please try again.';
const key = () => crypto.randomUUID();
const blank = () => ({ name:'', kind:'service', price:'', gst_percent:0, commission_percent:0, stock:0, minimum_stock:0, item_code:'', category:'', description:'', unit:'pcs', service_id:'', sessions:5, active:true });

export default function PosPage() {
  const initialClient = new URLSearchParams(window.location.search).get('client_id') || '';
  const [tab,setTab] = useState(initialClient ? 'History' : 'Checkout');
  const [catalog,setCatalog] = useState([]), [staff,setStaff] = useState([]);
  const [counters,setCounters]=useState([]), [counterId,setCounterId]=useState(''), [shift,setShift]=useState(null), [openingCash,setOpeningCash]=useState('0');
  const [selected,setSelected] = useState(null), [error,setError] = useState('');
  const [online,setOnline]=useState(navigator.onLine);
  const [stockNotice,setStockNotice]=useState('');
  const [historyVersion,setHistoryVersion] = useState(0);
  const catalogSnapshot=useRef([]);
  const role = JSON.parse(localStorage.getItem('crm_staff') || '{}').role;
  const manager = ['admin','manager','supervisor'].includes(role);
  const load = () => Promise.all([api('catalog'),api('staff')]).then(([c,s])=>{catalogSnapshot.current=c;setCatalog(c);setStaff(s);}).catch(e=>setError(message(e)));
  useEffect(()=>{load();},[]);
  useEffect(()=>{const onlineNow=()=>setOnline(navigator.onLine);window.addEventListener('online',onlineNow);window.addEventListener('offline',onlineNow);const timer=setInterval(()=>{api('catalog').then(next=>{const previous=new Map(catalogSnapshot.current.map(item=>[item.id,item]));const changed=next.find(item=>{const old=previous.get(item.id);return old&&(Number(old.stock)!==Number(item.stock)||Number(old.price)!==Number(item.price)||!!old.active!==!!item.active);});if(changed){const old=previous.get(changed.id);setStockNotice(!changed.active?`${changed.name} is now inactive.`:Number(old.stock)!==Number(changed.stock)?`${changed.name} stock is now ${changed.stock}.`: `${changed.name} price changed to ${Number(changed.price).toFixed(2)}.`);setTimeout(()=>setStockNotice(''),5000);}catalogSnapshot.current=next;setCatalog(next);}).catch(()=>{});api('counters').then(setCounters).catch(()=>{});},5000);return()=>{clearInterval(timer);window.removeEventListener('online',onlineNow);window.removeEventListener('offline',onlineNow);};},[]);
  useEffect(()=>{api('counters').then(list=>{setCounters(list);const staffId=JSON.parse(localStorage.getItem('crm_staff')||'{}').id;const saved=localStorage.getItem(`pos-counter-${staffId}`);const enabled=list.filter(c=>!!c.enabled);const match=enabled.find(c=>String(c.id)===String(saved))||enabled.find(c=>!c.shift_id)||enabled[0];if(match)setCounterId(String(match.id));}).catch(e=>setError(message(e)));},[]);
  useEffect(()=>{if(counterId&&counters.length){const selectedCounter=counters.find(c=>String(c.id)===String(counterId));if(selectedCounter&&!selectedCounter.enabled){setCounterId('');setShift(null);}}},[counters,counterId]);
  useEffect(()=>{if(!counterId){setShift(null);return;}localStorage.setItem(`pos-counter-${JSON.parse(localStorage.getItem('crm_staff')||'{}').id}`,counterId);api('shifts/current?counter_id='+counterId).then(setShift).catch(e=>{setShift(null);setError(message(e));});},[counterId]);
  const openShift=async()=>{try{setError('');const result=await api('shifts/open',{counter_id:counterId,opening_cash:Number(openingCash||0)});setShift(result);}catch(e){setError(message(e));}};
  const closeShift=async actualCash=>{try{const result=await api(`shifts/${shift.id}/close`,{actual_cash:Number(actualCash)});setShift(null);return result;}catch(e){setError(message(e));throw e;}};
  const show = i => {setSelected(i);setError('');};
  return <div>
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3"><div><h1 className="text-3xl font-bold">Juno POS</h1><p className="text-slate-500">Billing, payments and invoices</p></div><span className={`rounded-full px-3 py-1 text-sm ${online?'bg-emerald-50 text-emerald-700':'bg-red-50 text-red-700'}`}>{online?'Connected':'Offline · transactions paused'}</span></div>
    <section className="card mb-5 flex flex-wrap items-end gap-3 p-4"><div className="min-w-64 flex-1"><label className="label">POS counter</label><select className="input" value={counterId} onChange={e=>setCounterId(e.target.value)}><option value="">Select counter</option>{counters.filter(c=>!!c.enabled).map(c=><option key={c.id} value={c.id} disabled={c.network_status==='offline'||(!!c.shift_id&&String(c.operator_id)!==String(JSON.parse(localStorage.getItem('crm_staff')||'{}').id))}>{c.counter_code} · {c.name}{c.shift_id?` · In use by ${c.operator_name}`:c.network_status==='offline'?' · Offline':' · Available'}</option>)}</select></div><div className="text-sm text-slate-700">Counter ID <b>{counterId||'—'}</b></div>{shift?<><div className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">Shift open · {shift.opened_at}</div><div className="rounded-lg bg-blue-50 px-3 py-2 text-sm text-blue-800">Opening cash · <b>{Number(shift.opening_cash||0).toFixed(2)}</b></div><button className="btn-secondary" onClick={()=>{const cash=window.prompt('Enter counted cash to close this shift');if(cash!==null)closeShift(cash).then(r=>window.alert(`Expected ${r.expected_cash} · Difference ${r.cash_difference}`)).catch(()=>{});}}>Close shift</button></>:<><div><label className="label">Opening cash</label><input className="input w-40" type="number" min="0" step="0.01" value={openingCash} onChange={e=>setOpeningCash(e.target.value)}/></div><button className="btn-primary" disabled={!counterId} onClick={openShift}>Open shift</button></>}</section>
    <div className="mb-5 flex flex-wrap gap-2">{['Checkout','History','Catalog',...(manager?['Reports']:[])].map(t=><button data-pos-tab={t} key={t} className={tab===t?'btn-primary':'btn-secondary'} onClick={()=>{setTab(t);setError('');}}>{t}</button>)}</div>
    {error && <div className="mb-4 rounded-lg bg-red-50 p-3 text-red-700">{error}</div>}
    {stockNotice&&<div className="mb-4 rounded-lg bg-amber-50 p-3 text-amber-800">{stockNotice}</div>}
    {tab==='Checkout' && (shift?<Checkout key={`${counterId}-${shift.id}`} catalog={catalog} staff={staff} counterId={counterId} shift={shift} manager={manager} onError={setError} onComplete={i=>{show(i);setTab('History');load();}}/>:<div className="card p-6 text-slate-600">Select an available counter and open a shift before billing.</div>)}
    {tab==='History' && <History key={historyVersion} initialClient={initialClient} onError={setError} onSelect={show}/>}
    {tab==='Catalog' && <Catalog catalog={catalog} manager={manager} onError={setError} reload={load}/>}
    {tab==='Reports' && <Reports onError={setError}/>}
    {selected && <Receipt invoice={selected} manager={manager} onClose={()=>setSelected(null)} onUpdate={i=>{setSelected(i);setHistoryVersion(v=>v+1);load();}} onError={setError}/>}
  </div>;
}

function ClientPicker({value,onChange,onError=()=>{},allowCreate=false}) {
  const [search,setSearch]=useState(''),[clients,setClients]=useState([]),[selected,setSelected]=useState(null),[newName,setNewName]=useState(''),[phone,setPhone]=useState(''),[searching,setSearching]=useState(false),[saving,setSaving]=useState(false);
  useEffect(()=>{
    if(!value)return;
    if(String(selected?.id)===String(value))return;
    let live=true;
    axios.get('/api/clients/'+value).then(r=>{if(live){setSelected(r.data);setSearch(r.data.name||'');setNewName(r.data.name||'');setPhone(r.data.phone||'');}}).catch(e=>{if(live)onError(e.response?.data?.message||'Unable to load customer');});
    return()=>{live=false;};
  },[value]);
  useEffect(()=>{
    if(selected||search.trim().length<1){setClients([]);setSearching(false);return;}
    let live=true;setSearching(true);
    const timer=setTimeout(()=>axios.get('/api/clients',{params:{search:search.trim(),limit:20,status:'active'}}).then(r=>{if(live)setClients(r.data.data||[]);}).catch(()=>{if(live)setClients([]);}).finally(()=>{if(live)setSearching(false);}),220);
    return()=>{live=false;clearTimeout(timer);};
  },[search,selected]);
  const choose=customer=>{setSelected(customer);setSearch(customer.name||'');setNewName(customer.name||'');setPhone(customer.phone||'');setClients([]);onChange(String(customer.id));};
  const editSearch=event=>{const value=event.target.value;setSearch(value);if(selected){setSelected(null);onChange('');}setClients([]);const looksLikePhone=/^[+()0-9\s-]+$/.test(value.trim())&&/\d/.test(value);setNewName(looksLikePhone?'':value);setPhone(looksLikePhone?value:'');};
  const createCustomer=async()=>{
    const name=newName.trim(),phoneValue=phone.trim();
    if(!/[A-Za-z]/.test(name)){onError('Enter the customer name');return;}
    if(!phoneValue){onError('Enter the customer phone number');return;}
    if(!/^\+?[0-9 ()-]{7,20}$/.test(phoneValue)){onError('Enter a valid customer phone number');return;}
    setSaving(true);
    try{const {data}=await axios.post('/api/clients',{name,phone:phoneValue,client_type:'individual',status:'active'});choose(data);}
    catch(e){onError(e.response?.data?.message||'Unable to create customer');}
    finally{setSaving(false);}
  };
  const searchDigits=search.replace(/\D/g,'');
  const exactMatch=clients.some(customer=>String(customer.name||'').trim().toLocaleLowerCase()===search.trim().toLocaleLowerCase()||(searchDigits.length>=7&&String(customer.phone||'').replace(/\D/g,'')===searchDigits));
  return <div className="relative">
    <label className="label">Customer <span className="text-red-600">*</span></label>
    <input className="input" autoComplete="off" placeholder="Search customer name or phone" value={search} onChange={editSearch}/>
    {selected&&<div className="mt-1 flex items-center justify-between text-xs text-slate-600"><span>{selected.client_code} · Phone: {selected.phone||'—'}</span><button type="button" className="text-primary hover:underline" onClick={()=>{setSelected(null);setSearch('');onChange('');}}>Change</button></div>}
    {!selected&&search.trim()&&<div className="absolute z-30 mt-1 max-h-72 w-full overflow-y-auto rounded-lg border border-blue-100 bg-white shadow-xl">
      {searching&&<div className="px-3 py-2 text-sm text-slate-500">Searching customers…</div>}
      {clients.map(customer=><button type="button" key={customer.id} className="block w-full border-b px-3 py-2 text-left hover:bg-blue-50" onClick={()=>choose(customer)}><b>{customer.name}</b><span className="ml-2 text-xs text-slate-500">{customer.client_code}</span><div className="text-sm text-slate-600">Phone: {customer.phone||'—'}</div></button>)}
      {!searching&&!clients.length&&<div className="px-3 py-2 text-sm text-slate-500">No matching customer found.</div>}
      {allowCreate&&!searching&&!exactMatch&&<div className="space-y-2 border-t bg-blue-50 p-3"><p className="text-sm font-medium">Create customer</p><input className="input bg-white" autoComplete="name" placeholder="Customer name" value={newName} onChange={e=>setNewName(e.target.value)}/><input className="input bg-white" type="tel" inputMode="tel" autoComplete="tel" maxLength="20" placeholder="Customer phone number" value={phone} onChange={e=>setPhone(e.target.value)}/><button type="button" className="btn-primary w-full" disabled={saving||!/[A-Za-z]/.test(newName.trim())||!phone.trim()} onClick={createCustomer}>{saving?'Saving customer…':'Create and select customer'}</button></div>}
    </div>}
  </div>;
}

function Checkout({catalog,staff,counterId,shift,manager,onError,onComplete}) {
  const [client,setClient]=useState(''), [appointment,setAppointment]=useState('');
  const [appointments,setAppointments]=useState([]), [entitlements,setEntitlements]=useState([]);
  const [items,setItems]=useState([]), [discount,setDiscount]=useState(0), [filter,setFilter]=useState('');
  const [preview,setPreview]=useState(null), [payments,setPayments]=useState([{method:'cash',amount:''}]);
  const [busy,setBusy]=useState(false), [cartId,setCartId]=useState(null), [cartRef,setCartRef]=useState(''), [cartVersion,setCartVersion]=useState(0), [cartReady,setCartReady]=useState(false);
  const [heldBills,setHeldBills]=useState([]), [showHeld,setShowHeld]=useState(false),[targets,setTargets]=useState([]),[heldSearch,setHeldSearch]=useState('');
  const [creditEnabled,setCreditEnabled]=useState(false);
  const cartIdRef=useRef(null), cartRefRef=useRef(''), versionRef=useRef(0), saveQueue=useRef(Promise.resolve()), saveTimer=useRef(null), latestCart=useRef(null),editSequence=useRef(0);
  const installCart=cart=>{let saved=null;try{saved=JSON.parse(localStorage.getItem(`pos-pending-${cart.id}`)||'null');}catch{};const serverVersion=Number(cart.version),restore=saved&&saved.version===serverVersion;const serverItems=(cart.items||[]).map(item=>({catalog_id:item.catalog_id,quantity:item.quantity,staff_id:item.staff_id?String(item.staff_id):'',entitlement_id:item.entitlement_id?String(item.entitlement_id):''}));if(saved&&saved.version!==serverVersion){const same=JSON.stringify(saved.items)===JSON.stringify(serverItems)&&String(saved.client_id||'')===String(cart.client_id||'')&&String(saved.appointment_id||'')===String(cart.appointment_id||'')&&Number(saved.discount||0)===Number(cart.discount||0);if(same){localStorage.removeItem(`pos-pending-${cart.id}`);}else{localStorage.removeItem(`pos-pending-${cart.id}`);onError('Server cart changed while this terminal was offline. The saved server version was restored.');}}cartIdRef.current=cart.id;cartRefRef.current=cart.cart_ref;versionRef.current=serverVersion;setCartId(cart.id);setCartRef(cart.cart_ref);setCartVersion(serverVersion);setClient(restore?saved.client_id||'':cart.client_id?String(cart.client_id):'');setAppointment(restore?saved.appointment_id||'':cart.appointment_id?String(cart.appointment_id):'');setDiscount(restore?saved.discount||0:Number(cart.discount||0));setItems(restore?saved.items:serverItems);setCartReady(true);};
  useEffect(()=>{let live=true;setCartReady(false);api('carts/current?counter_id='+counterId).then(cart=>{if(live)installCart(cart);}).catch(e=>{if(live)onError(message(e));});return()=>{live=false;};},[counterId,shift.id]);
  useEffect(()=>{axios.get('/api/pos/payment-policy').then(r=>setCreditEnabled(!!r.data.credit_payments_enabled)).catch(()=>setCreditEnabled(false));},[]);
  latestCart.current={client_id:client||null,appointment_id:appointment||null,discount,items};
  const queueSave=()=>{const snapshot=latestCart.current;if(!cartIdRef.current)return Promise.resolve();const sequence=editSequence.current;const task=saveQueue.current.catch(()=>{}).then(()=>axios.put(`/api/pos/carts/${cartIdRef.current}`,{...snapshot,version:versionRef.current}));saveQueue.current=task.then(({data})=>{versionRef.current=data.version;setCartVersion(data.version);try{const saved=JSON.parse(localStorage.getItem(`pos-pending-${cartIdRef.current}`)||'null');if(saved?.sequence===sequence)localStorage.removeItem(`pos-pending-${cartIdRef.current}`);}catch{}}).catch(e=>{onError(e.response?.data?.message||'Unable to save billing cart');throw e;});return saveQueue.current;};
  const flushSave=async()=>{if(saveTimer.current){clearTimeout(saveTimer.current);saveTimer.current=null;await queueSave();}else await saveQueue.current;};
  useEffect(()=>{if(!cartReady||!cartId)return;editSequence.current+=1;try{localStorage.setItem(`pos-pending-${cartId}`,JSON.stringify({version:versionRef.current,sequence:editSequence.current,client_id:client||null,appointment_id:appointment||null,discount,items}));}catch{}saveTimer.current=setTimeout(()=>{saveTimer.current=null;queueSave().catch(()=>{});},300);return()=>{if(saveTimer.current){clearTimeout(saveTimer.current);saveTimer.current=null;}};},[cartReady,cartId,client,appointment,discount,items]);
  useEffect(()=>{const reconnect=()=>{if(cartReady&&cartIdRef.current)queueSave().catch(()=>{});};window.addEventListener('online',reconnect);return()=>window.removeEventListener('online',reconnect);},[cartReady]);
  useEffect(()=>{setAppointment('');setAppointments([]);setEntitlements([]);if(!client)return;let live=true;Promise.all([api('appointments?client_id='+client),api('entitlements?client_id='+client)]).then(([a,e])=>{if(live){setAppointments(a);setEntitlements(e);}}).catch(e=>onError(message(e)));return()=>{live=false;};},[client]);
  useEffect(()=>{setPreview(null);if(!items.length)return;let live=true;const timer=setTimeout(()=>api('preview',{client_id:client,appointment_id:appointment,items,discount}).then(p=>{if(live){setPreview(p);if(payments.length===1)setPayments(old=>[{...old[0],amount:p.total}]);}}).catch(e=>{if(live)onError(message(e));}),200);return()=>{live=false;clearTimeout(timer);};},[client,appointment,items,discount,catalog]);
  const add=p=>{setItems(v=>[...v,{catalog_id:p.id,quantity:1,staff_id:'',entitlement_id:''}]);setFilter('');};
  const change=(i,k,v)=>setItems(old=>old.map((x,j)=>j===i?{...x,[k]:v}:x));
  const payment=(i,k,v)=>setPayments(old=>old.map((x,j)=>j===i?{...x,[k]:v}:x));
  const paid=payments.reduce((s,p)=>s+Math.round(Number(p.amount||0)*100),0);
  const submit=async()=>{setBusy(true);onError('');try{await flushSave();onComplete(await api('checkout',{request_key:cartRefRef.current,cart_id:cartIdRef.current,cart_version:versionRef.current,payments:payments.filter(p=>Number(p.amount)>0)}));}catch(e){onError(message(e));}finally{setBusy(false);}};
  const refreshCart=async()=>{try{installCart(await api('carts/current?counter_id='+counterId));}catch(e){onError(message(e));}};
  const holdCart=async()=>{try{await flushSave();const note=window.prompt('Optional hold note')||'';await api(`carts/${cartId}/hold`,{version:versionRef.current,note});await refreshCart();}catch(e){onError(message(e));}};
  const cancelCart=async()=>{if(!window.confirm('Cancel this billing cart?'))return;try{await flushSave();await api(`carts/${cartId}/cancel`,{note:'Cancelled by cashier'});await refreshCart();}catch(e){onError(message(e));}};
  const loadHeld=async()=>{try{const [held,counters]=await Promise.all([api('carts/held?search='+encodeURIComponent(heldSearch)),api('counters')]);setHeldBills(held);setTargets(counters.filter(c=>c.shift_id&&c.operator_id).map(c=>({id:c.id,staff_id:c.operator_id,label:`${c.name} · ${c.operator_name}`})));setShowHeld(true);}catch(e){onError(message(e));}};
  const searchHeld=async value=>{setHeldSearch(value);try{setHeldBills(await api('carts/held?search='+encodeURIComponent(value)));}catch(e){onError(message(e));}};
  const resumeCart=async id=>{try{if(items.length){onError('Hold the current bill before resuming another held bill.');return;}await flushSave();installCart(await api(`carts/${id}/resume`,{}));setShowHeld(false);}catch(e){onError(message(e));}};
  const transferCart=async(id,target)=>{try{const [counter_id,staff_id]=target.split(':');await api(`carts/${id}/transfer`,{counter_id:Number(counter_id),staff_id:Number(staff_id),reason:'Manager transfer'});setHeldBills(await api('carts/held'));}catch(e){onError(message(e));}};
  const visible=catalog.filter(p=>p.active&&p.name.toLowerCase().includes(filter.toLowerCase()));
  const subtotal=Number(preview?.subtotal||0),tax=Number(preview?.tax||0),total=Number(preview?.total||0);
  return <div className="space-y-4">
    <div className="flex flex-wrap items-center gap-3 rounded-xl border border-blue-100 bg-white p-4 shadow-sm"><button id="pos-history-tab" className="btn-secondary" onClick={()=>document.querySelector('[data-pos-tab="History"]')?.click()}>View All Orders</button><button className="btn-secondary" onClick={loadHeld}>Held Bills</button><button className="btn-secondary" disabled={!items.length||!cartReady} onClick={holdCart}>Hold Bill</button><span className="rounded-lg bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-700">Counter {counterId} · Shift {shift.id}</span>{/* <span className="text-sm text-slate-600">Draft <b>{cartRef||'Loading…'}</b></span> */}<span className="text-sm text-slate-600">Products <b>{items.reduce((n,x)=>n+Number(x.quantity||0),0)}</b></span><button className="btn-danger ml-auto" disabled={!cartReady||!items.length} onClick={cancelCart}>Cancel Bill</button></div>
    <section className="card space-y-4 p-4 md:p-5"><div className="grid gap-4 lg:grid-cols-[minmax(260px,1.2fr)_220px_1fr] lg:items-end">
      <div className="relative"><label className="label">Search products and services</label><input id="pos-product-search" disabled={!cartReady} className="input" placeholder="Please type product name" value={filter} onChange={e=>setFilter(e.target.value)} onKeyDown={e=>e.key==='Enter'&&visible[0]&&add(visible[0])}/>{filter&&cartReady&&<div className="absolute z-20 mt-1 max-h-64 w-full overflow-y-auto rounded-lg border bg-white shadow-lg">{visible.map(p=><button key={p.id} className="block w-full border-b px-3 py-2 text-left hover:bg-blue-50" onClick={()=>add(p)}><b>{p.name}</b><span className="float-right">{rupee(p.price)}</span><div className="text-xs text-slate-500">{p.kind}{p.kind==='product'?` · Stock ${p.stock}`:''}</div></button>)}{!visible.length&&<div className="p-3 text-sm text-slate-500">No matching items</div>}</div>}</div>
      <div><label className="label">Payment mode</label><select className="input" value={payments[0]?.method||'cash'} onChange={e=>setPayments(old=>old.map((x,i)=>i===0?{...x,method:e.target.value}:x))}>{['cash','upi','card','bank_transfer'].map(m=><option key={m} value={m}>{m.replace('_',' ').toUpperCase()}</option>)}</select></div><ClientPicker value={client} allowCreate onError={onError} onChange={v=>{setClient(v);setItems(old=>old.map(x=>({...x,entitlement_id:''})));}}/></div>
      {client&&<div className="max-w-md"><label className="label">Appointment</label><select className="input" value={appointment} onChange={e=>setAppointment(e.target.value)}><option value="">No appointment</option>{appointments.map(a=><option key={a.id} value={a.id}>{a.appointment_no} · {a.purpose||'Visit'}</option>)}</select></div>}
      <div className="table-wrap"><table className="min-w-[850px]"><thead><tr><th>Sr No.</th><th>Product Name</th><th>Unit Price</th><th>Qty</th><th>GST</th><th>Amount</th><th>Employee / Package</th><th>Action</th></tr></thead><tbody>{items.map((x,i)=>{const p=catalog.find(c=>c.id===x.catalog_id);const line=preview?.lines?.[i];return <tr key={i}><td>{i+1}</td><td><b>{p?.name}</b><div className="text-xs text-slate-500">{p?.kind}</div></td><td>{rupee(p?.price)}</td><td><input aria-label="Quantity" className="input w-20" type="number" min="1" max="1000" value={x.quantity} onChange={e=>change(i,'quantity',e.target.value)}/></td><td>{p?.gst_percent||0}%</td><td>{rupee(line?.total||Number(p?.price||0)*Number(x.quantity||0))}</td><td className="min-w-52"><select className="input mb-1" value={x.staff_id} onChange={e=>change(i,'staff_id',e.target.value)}><option value="">Unassigned</option>{staff.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select>{p?.kind==='service'&&entitlements.some(e=>e.service_id===p.id)&&<select className="input" value={x.entitlement_id} onChange={e=>change(i,'entitlement_id',e.target.value)}><option value="">Charge normally</option>{entitlements.filter(e=>e.service_id===p.id).map(e=><option key={e.id} value={e.id}>Package #{e.id} ({e.remaining} left)</option>)}</select>}</td><td><button className="btn-danger" onClick={()=>setItems(old=>old.filter((_,j)=>j!==i))}>Delete</button></td></tr>;})}{!items.length&&<tr><td colSpan="8" className="py-8 text-center text-slate-500">Search above and choose an item to add it to this order.</td></tr>}</tbody></table></div>
      <div className="grid gap-5 xl:grid-cols-[1.25fr_1fr]"><div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-slate-200 bg-slate-200 text-sm"><Summary label="Subtotal" value={rupee(subtotal)}/><Summary label="Total Qty" value={items.reduce((n,x)=>n+Number(x.quantity||0),0)}/><Summary label="GST" value={rupee(tax)}/><div className="bg-white p-3"><label className="label">Discount</label><input className="input" type="number" min="0" step="0.01" value={discount} onChange={e=>setDiscount(e.target.value)}/></div><Summary label="Net Total" value={rupee(total)} strong/><div className="bg-white p-3"><label className="label">Amount Paid</label><b>{rupee(paid/100)}</b><div className="text-xs text-slate-500">Change {rupee(Math.max(0,paid/100-total))}</div></div></div>
      <div className="space-y-3 rounded-lg border p-4"><div className="flex items-center justify-between"><h3 className="font-semibold">Payment breakdown</h3><button className="btn-secondary" onClick={()=>setPayments(old=>[...old,{method:'upi',amount:''}])}>Add split payment</button></div>{payments.map((p,i)=><div key={i} className="grid grid-cols-[1fr_1fr_auto] gap-2"><select aria-label="Payment method" className="input" value={p.method} onChange={e=>payment(i,'method',e.target.value)}>{['cash','upi','card','bank_transfer'].map(m=><option key={m} value={m}>{m.replace('_',' ').toUpperCase()}</option>)}</select><input aria-label="Payment amount" className="input" type="number" min="0" step="0.01" placeholder="Amount" value={p.amount} onChange={e=>payment(i,'amount',e.target.value)}/>{payments.length>1&&<button className="btn-secondary" onClick={()=>setPayments(old=>old.filter((_,j)=>j!==i))}>Remove</button>}</div>)}<p className="text-sm">Balance due <b>{rupee(total-paid/100)}</b></p>{creditEnabled&&paid<Math.round(total*100)&&<p className="text-xs text-amber-700">Credit enabled · {rupee(total-paid/100)} will remain due.</p>}<button className="btn-primary w-full" disabled={busy||!client||!preview||paid>Math.round(total*100)||(!creditEnabled&&paid!==Math.round(total*100))} onClick={submit}>{busy?'Saving…':!client?'Select or create customer':creditEnabled&&paid<Math.round(total*100)?'Save order with balance due':'Submit / Complete Order'}</button></div></div>
    </section>
    {showHeld&&<div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"><section className="card max-h-[85vh] w-full max-w-5xl overflow-y-auto p-5"><div className="mb-4 flex items-center justify-between"><div><h2 className="text-xl font-semibold">Held bills</h2><p className="text-sm text-slate-500">Your held carts and manager-visible carts</p></div><button className="btn-secondary" onClick={()=>setShowHeld(false)}>Close</button></div><input className="input mb-3" placeholder="Search bill reference, customer or staff" value={heldSearch} onChange={e=>searchHeld(e.target.value)}/><div className="table-wrap"><table><thead><tr><th>Bill reference</th><th>Customer</th><th>Staff</th><th>Counter</th><th>Items</th><th>Note</th><th>Action</th></tr></thead><tbody>{heldBills.map(bill=><tr key={bill.id}><td>{bill.cart_ref}</td><td>{bill.client_name||'Walk-in'}</td><td>{bill.staff_name}</td><td>{bill.counter_name}</td><td>{bill.item_count}</td><td>{bill.note||'—'}</td><td><div className="flex flex-wrap gap-2"><button className="btn-primary" onClick={()=>resumeCart(bill.id)}>Resume</button>{manager&&targets.length>0&&<select aria-label="Transfer held bill" className="input min-w-48" defaultValue="" onChange={e=>e.target.value&&transferCart(bill.id,e.target.value)}><option value="">Transfer to…</option>{targets.map(target=><option key={`${target.id}:${target.staff_id}`} value={`${target.id}:${target.staff_id}`}>{target.label}</option>)}</select>}</div></td></tr>)}{!heldBills.length&&<tr><td colSpan="7" className="py-6 text-center text-slate-500">No held bills</td></tr>}</tbody></table></div></section></div>}
  </div>;
}
function Summary({label,value,strong=false}) { return <div className="flex items-center justify-between bg-white p-3"><span>{label}</span><b className={strong?'text-lg text-primary':''}>{value}</b></div>; }
function History({initialClient,onError,onSelect}) {
  const [client,setClient]=useState(initialClient), [list,setList]=useState([]);
  useEffect(()=>{api('invoices'+(client?'?client_id='+client:'')).then(setList).catch(e=>onError(message(e)));},[client]);
  const open=async id=>{try{onSelect(await api('invoices/'+id));}catch(e){onError(message(e));}};
  return <section className="card space-y-4 p-5"><h2 className="text-xl font-semibold">Invoice history</h2>
    <ClientPicker key={client||'all-customers'} value={client} onChange={setClient}/>
    {client && <button className="btn-secondary" onClick={()=>setClient('')}>Show all invoices</button>}
    <div className="table-wrap"><table><thead><tr><th>Invoice</th><th>Customer</th><th>Date</th><th>Total</th><th>Status</th><th></th></tr></thead>
      <tbody>{list.map(i=><tr key={i.id}><td>{i.invoice_no}</td><td>{i.client_name}</td><td>{String(i.created_at).slice(0,10)}</td><td>{rupee(i.total)}</td><td>{i.status}</td><td><button className="btn-secondary" onClick={()=>open(i.id)}>View</button></td></tr>)}</tbody></table></div>
    {!list.length && <p>No invoices found.</p>}
  </section>;
}

function Catalog({catalog,onError,reload}) {
  const [form,setForm]=useState(blank()), [editing,setEditing]=useState(null);
  const [page,setPage]=useState(1), pageSize=25;
  const pageCount=Math.max(1,Math.ceil(catalog.length/pageSize));
  const currentPage=Math.min(page,pageCount);
  const visibleCatalog=catalog.slice((currentPage-1)*pageSize,currentPage*pageSize);
  const field=(k,v)=>setForm(old=>({...old,[k]:v}));
  const save=async e=>{
    e.preventDefault();
    try {
      if(editing) await axios.patch('/api/pos/catalog/'+editing,form);
      else await api('catalog',form);
      setForm(blank());setEditing(null);reload();
    }catch(err){onError(message(err));}
  };
  const remove=async item=>{
    if(!window.confirm(`Remove ${item.name} from active catalog? Existing invoices will be kept.`)) return;
    try { await axios.delete('/api/pos/catalog/'+item.id); reload(); }
    catch(err){onError(message(err));}
  };
  return <div className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-xl font-semibold">Catalog items</h2><button className="btn-primary" onClick={()=>{setEditing(null);setForm(blank());}}>Add item</button></div>
    <form className="card grid gap-3 p-5 md:grid-cols-3" onSubmit={save}>
      <h2 className="font-semibold md:col-span-3">{editing?'Edit catalog item':'Add catalog item'}</h2>
      <input className="input" placeholder="Item name" required value={form.name} onChange={e=>field('name',e.target.value)}/>
      <select className="input" disabled={!!editing} value={form.kind} onChange={e=>field('kind',e.target.value)}>{['service','product','package'].map(k=><option key={k}>{k}</option>)}</select>
      {['price','gst_percent','commission_percent',...(form.kind==='product'?['stock','minimum_stock']:[])].map(k=><div key={k}><label className="label">{k.replaceAll('_',' ')}</label><input className="input" type="number" required min="0" step={['stock','minimum_stock'].includes(k)?'1':'0.01'} value={form[k]} onChange={e=>field(k,e.target.value)}/></div>)}
      {form.kind==='product'&&<><div><label className="label">Item code</label><input className="input" value={form.item_code||''} onChange={e=>field('item_code',e.target.value)}/></div><div><label className="label">Category</label><input className="input" value={form.category||''} onChange={e=>field('category',e.target.value)}/></div><div><label className="label">Unit of measure</label><input className="input" placeholder="pcs, bottle, box" value={form.unit||'pcs'} onChange={e=>field('unit',e.target.value)}/></div><div><label className="label">Description</label><input className="input" value={form.description||''} onChange={e=>field('description',e.target.value)}/></div></>}
      {form.kind==='package'&&!editing&&<><select className="input" required value={form.service_id} onChange={e=>field('service_id',e.target.value)}><option value="">Package service</option>{catalog.filter(p=>p.kind==='service'&&p.active).map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select><input className="input" type="number" min="1" required value={form.sessions} onChange={e=>field('sessions',e.target.value)}/></>}
      {editing&&<label className="flex items-center gap-2"><input type="checkbox" checked={!!form.active} onChange={e=>field('active',e.target.checked)}/> Active</label>}
      <div className="flex gap-2"><button className="btn-primary">{editing?'Save changes':'Add item'}</button>{editing&&<button type="button" className="btn-secondary" onClick={()=>{setEditing(null);setForm(blank());}}>Cancel</button>}</div>
    </form>
    <div className="table-wrap"><table><thead><tr><th>Name</th><th>Type</th><th>Price</th><th>GST %</th><th>Stock</th><th>Active</th><th>Actions</th></tr></thead><tbody>
      {visibleCatalog.map(p=><tr key={p.id}><td>{p.name}</td><td>{p.kind}</td><td>{rupee(p.price)}</td><td>{p.gst_percent}</td><td>{p.kind==='product'?p.stock:'—'}</td><td>{p.active?'Yes':'No'}</td><td><div className="flex gap-2"><button className="btn-secondary" onClick={()=>{setEditing(p.id);setForm({...p,item_code:p.item_code||'',category:p.category||'',description:p.description||'',unit:p.unit||'pcs',minimum_stock:p.minimum_stock||0,active:!!p.active});}}>Edit</button>{p.active&&<button className="btn-danger" onClick={()=>remove(p)}>Delete</button>}</div></td></tr>)}
      {!catalog.length&&<tr><td colSpan="7" className="py-8 text-center text-slate-500">No catalog items found.</td></tr>}
    </tbody></table></div>
    {catalog.length>0&&<div className="flex flex-wrap items-center justify-between gap-3 text-sm text-slate-600"><span>Showing {(currentPage-1)*pageSize+1}–{Math.min(currentPage*pageSize,catalog.length)} of {catalog.length} items</span><div className="flex items-center gap-2"><button className="btn-secondary" disabled={currentPage===1} onClick={()=>setPage(currentPage-1)}>Previous</button><span>Page {currentPage} of {pageCount}</span><button className="btn-secondary" disabled={currentPage===pageCount} onClick={()=>setPage(currentPage+1)}>Next</button></div></div>}
  </div>;
}
function Receipt({invoice:i,manager,onClose,onUpdate,onError}) {
  const [reason,setReason]=useState(''), [refund,setRefund]=useState(false);
  const [paymentAmount,setPaymentAmount]=useState(String(i.balance_due||'')),[paymentMethod,setPaymentMethod]=useState('cash'),[savingPayment,setSavingPayment]=useState(false);
  const doRefund=async()=>{
    try{onUpdate(await api('invoices/'+i.id+'/refund',{reason}));setRefund(false);}
    catch(e){onError(message(e));}
  };
  const collectPayment=async()=>{setSavingPayment(true);try{const updated=await api('invoices/'+i.id+'/payments',{request_key:crypto.randomUUID(),amount:Number(paymentAmount),method:paymentMethod});onUpdate(updated);setPaymentAmount(String(updated.balance_due||''));}catch(e){onError(message(e));}finally{setSavingPayment(false);}};
  const share='Juno Salon\nInvoice: '+i.invoice_no+'\nCustomer: '+i.client_name+'\n'+i.lines.map(l=>l.name+' Ã— '+l.quantity+' '+rupee(l.total)).join('\n')+'\nTotal: '+rupee(i.total)+'\nStatus: '+i.status;
  return <div className="pos-overlay fixed inset-0 z-50 overflow-y-auto bg-slate-900/50 p-4">
    <div className="pos-receipt mx-auto max-w-xl rounded-xl bg-white p-6">
      <div className="flex justify-between"><h2 className="text-2xl font-bold">Juno Salon</h2><button className="pos-actions btn-secondary" onClick={onClose}>Close</button></div>
      <p>{i.invoice_no} Â· {i.status.toUpperCase()}</p><p>Order record #{i.order_id}</p><p>{i.client_name}</p><p className="text-sm text-slate-500">{String(i.created_at).slice(0,10)}</p>
      <div className="my-4 space-y-2 border-y py-3">{i.lines.map(l=><div key={l.id} className="flex justify-between"><span>{l.name} Ã— {l.quantity}</span><b>{rupee(l.total)}</b></div>)}</div>
      {[['Subtotal',i.subtotal],['Discount',i.discount],['GST',i.tax],['Total',i.total]].map(([k,v])=><div key={k} className="flex justify-between"><span>{k}</span><b>{rupee(v)}</b></div>)}
      <div className="mt-3">{i.payments.map(p=><p key={p.id}>{p.method}: {rupee(p.amount)}</p>)}</div>
      {['partial','unpaid'].includes(i.status)&&<div className="pos-actions mt-4 space-y-2 rounded-lg border p-3"><b>Balance due {rupee(i.balance_due)}</b><div className="grid grid-cols-[1fr_1fr] gap-2"><select className="input" value={paymentMethod} onChange={e=>setPaymentMethod(e.target.value)}>{['cash','upi','card','bank_transfer'].map(m=><option key={m} value={m}>{m.replace('_',' ').toUpperCase()}</option>)}</select><input className="input" type="number" min="0.01" max={i.balance_due} step="0.01" value={paymentAmount} onChange={e=>setPaymentAmount(e.target.value)}/></div><button className="btn-primary" disabled={savingPayment||!Number(paymentAmount)||Number(paymentAmount)>Number(i.balance_due)} onClick={collectPayment}>{savingPayment?'Saving…':'Record payment'}</button></div>}
      {i.refund && <p className="mt-3">Credit note {i.refund.credit_note_no}: {rupee(i.refund.amount)} Â· {i.refund.reason}</p>}
      <div className="pos-actions mt-5 flex flex-wrap gap-2">
        <button className="btn-primary" onClick={()=>window.print()}>Print / Save PDF</button>
        <a className="btn-secondary" target="_blank" rel="noreferrer" href={'https://wa.me/?text='+encodeURIComponent(share)}>Share WhatsApp</a>
        {manager && i.status==='paid' && <button className="btn-secondary" onClick={()=>setRefund(true)}>Full refund</button>}
        {refund && <div className="w-full space-y-2"><input className="input" placeholder="Refund reason" value={reason} onChange={e=>setReason(e.target.value)}/>
          <button className="btn-primary" disabled={!reason.trim()} onClick={doRefund}>Record full refund</button></div>}
      </div>
    </div>
  </div>;
}

function Reports({onError}) {
  const [data,setData]=useState(null);
  useEffect(()=>{api('report').then(setData).catch(e=>onError(message(e)));},[]);
  if(!data)return <p>Loading reportsâ€¦</p>;
  return <section className="card space-y-4 p-5"><h2 className="text-xl font-semibold">All time net sales</h2>
    <p>Paid invoices: {data.summary.sales_count} Â· Sales: {rupee(data.summary.net_sales)} Â· GST: {rupee(data.summary.net_tax)}</p>
    <h3 className="font-semibold">Payments</h3>{data.payments.map(p=><p key={p.method}>{p.method}: {rupee(p.amount)}</p>)}
    <h3 className="font-semibold">Employee commission</h3>{data.commissions.map(s=><p key={s.id}>{s.name}: {rupee(s.commission)}</p>)}
  </section>;
}
