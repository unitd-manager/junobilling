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
  const [selected,setSelected] = useState(null), [error,setError] = useState('');
  const [historyVersion,setHistoryVersion] = useState(0);
  const role = JSON.parse(localStorage.getItem('crm_staff') || '{}').role;
  const manager = ['admin','manager'].includes(role);
  const load = () => Promise.all([api('catalog'),api('staff')]).then(([c,s])=>{setCatalog(c);setStaff(s);}).catch(e=>setError(message(e)));
  useEffect(()=>{load();},[]);
  const show = i => {setSelected(i);setError('');};
  return <div>
    <div className="mb-5"><h1 className="text-3xl font-bold">Juno POS</h1><p className="text-slate-500">Billing, payments and invoices</p></div>
    <div className="mb-5 flex flex-wrap gap-2">{['Checkout','History','Catalog',...(manager?['Reports']:[])].map(t=><button data-pos-tab={t} key={t} className={tab===t?'btn-primary':'btn-secondary'} onClick={()=>{setTab(t);setError('');}}>{t}</button>)}</div>
    {error && <div className="mb-4 rounded-lg bg-red-50 p-3 text-red-700">{error}</div>}
    {tab==='Checkout' && <Checkout catalog={catalog} staff={staff} onError={setError} onComplete={i=>{show(i);setTab('History');load();}}/>}
    {tab==='History' && <History key={historyVersion} initialClient={initialClient} onError={setError} onSelect={show}/>}
    {tab==='Catalog' && <Catalog catalog={catalog} manager={manager} onError={setError} reload={load}/>}
    {tab==='Reports' && <Reports onError={setError}/>}
    {selected && <Receipt invoice={selected} manager={manager} onClose={()=>setSelected(null)} onUpdate={i=>{setSelected(i);setHistoryVersion(v=>v+1);load();}} onError={setError}/>}
  </div>;
}

function ClientPicker({value,onChange}) {
  const [search,setSearch]=useState(''), [clients,setClients]=useState([]);
  useEffect(()=>{
    let live=true;
    const timer=setTimeout(()=>axios.get('/api/clients',{params:{search,limit:30,status:'active'}}).then(r=>{if(live)setClients(r.data.data);}).catch(()=>{}),250);
    return ()=>{live=false;clearTimeout(timer);};
  },[search]);
  return <div><label className="label">Find customer</label>
    <input className="input mb-2" placeholder="Search name or client code" value={search} onChange={e=>setSearch(e.target.value)}/>
    <select className="input" value={value} onChange={e=>onChange(e.target.value)}>
      <option value="">Walk-in customer</option>
      {value && !clients.some(c=>String(c.id)===String(value)) && <option value={value}>Client #{value}</option>}
      {clients.map(c=><option key={c.id} value={c.id}>{c.name} Â· {c.client_code}</option>)}
    </select></div>;
}

function Checkout({catalog,staff,onError,onComplete}) {
  const [client,setClient]=useState(''), [appointment,setAppointment]=useState('');
  const [appointments,setAppointments]=useState([]), [entitlements,setEntitlements]=useState([]);
  const [items,setItems]=useState([]), [discount,setDiscount]=useState(0), [filter,setFilter]=useState('');
  const [preview,setPreview]=useState(null), [payments,setPayments]=useState([{method:'cash',amount:''}]);
  const [busy,setBusy]=useState(false), [started,setStarted]=useState(true);
  const requestKey=useRef(key());
  useEffect(()=>{setAppointment('');setAppointments([]);setEntitlements([]);if(!client)return;let live=true;Promise.all([api('appointments?client_id='+client),api('entitlements?client_id='+client)]).then(([a,e])=>{if(live){setAppointments(a);setEntitlements(e);}}).catch(e=>onError(message(e)));return()=>{live=false;};},[client]);
  useEffect(()=>{setPreview(null);if(!items.length)return;let live=true;const timer=setTimeout(()=>api('preview',{client_id:client,appointment_id:appointment,items,discount}).then(p=>{if(live){setPreview(p);if(payments.length===1)setPayments(old=>[{...old[0],amount:p.total}]);}}).catch(e=>{if(live)onError(message(e));}),200);return()=>{live=false;clearTimeout(timer);};},[client,appointment,items,discount]);
  const add=p=>{setItems(v=>[...v,{catalog_id:p.id,quantity:1,staff_id:'',entitlement_id:''}]);setFilter('');};
  const change=(i,k,v)=>setItems(old=>old.map((x,j)=>j===i?{...x,[k]:v}:x));
  const payment=(i,k,v)=>setPayments(old=>old.map((x,j)=>j===i?{...x,[k]:v}:x));
  const paid=payments.reduce((s,p)=>s+Math.round(Number(p.amount||0)*100),0);
  const submit=async()=>{setBusy(true);onError('');try{onComplete(await api('checkout',{request_key:requestKey.current,client_id:client,appointment_id:appointment,items,discount,payments:payments.filter(p=>Number(p.amount)>0)}));}catch(e){onError(message(e));}finally{setBusy(false);}};
  const visible=catalog.filter(p=>p.active&&p.name.toLowerCase().includes(filter.toLowerCase()));
  const subtotal=Number(preview?.subtotal||0),tax=Number(preview?.tax||0),total=Number(preview?.total||0);
  const cancel=()=>{setItems([]);setDiscount(0);setAppointment('');setPayments([{method:'cash',amount:''}]);setPreview(null);setStarted(false);};
  return <div className="space-y-4">
    <div className="flex flex-wrap items-center gap-3 rounded-xl border border-blue-100 bg-white p-4 shadow-sm"><button id="pos-history-tab" className="btn-secondary" onClick={()=>document.querySelector('[data-pos-tab="History"]')?.click()}>View All Orders</button>{!started?<button className="btn-primary bg-emerald-600" onClick={()=>setStarted(true)}>Start Order</button>:<span className="rounded-lg bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-700">Order Active</span>}<button className="btn-secondary" disabled={!items.length||!started} onClick={()=>setStarted(false)}>End Order</button><span className="text-sm text-slate-600">Bill No. <b>New</b></span><span className="text-sm text-slate-600">Products <b>{items.reduce((n,x)=>n+Number(x.quantity||0),0)}</b></span><button className="btn-danger ml-auto" onClick={cancel}>Cancel Order</button></div>
    <section className="card space-y-4 p-4 md:p-5"><div className="grid gap-4 lg:grid-cols-[minmax(260px,1.2fr)_220px_1fr] lg:items-end">
      <div className="relative"><label className="label">Search products and services</label><input id="pos-product-search" disabled={!started} className="input" placeholder="Please type product name" value={filter} onChange={e=>setFilter(e.target.value)} onKeyDown={e=>e.key==='Enter'&&visible[0]&&add(visible[0])}/>{filter&&started&&<div className="absolute z-20 mt-1 max-h-64 w-full overflow-y-auto rounded-lg border bg-white shadow-lg">{visible.map(p=><button key={p.id} className="block w-full border-b px-3 py-2 text-left hover:bg-blue-50" onClick={()=>add(p)}><b>{p.name}</b><span className="float-right">{rupee(p.price)}</span><div className="text-xs text-slate-500">{p.kind}{p.kind==='product'?` · Stock ${p.stock}`:''}</div></button>)}{!visible.length&&<div className="p-3 text-sm text-slate-500">No matching items</div>}</div>}</div>
      <div><label className="label">Payment mode</label><select className="input" value={payments[0]?.method||'cash'} onChange={e=>setPayments(old=>old.map((x,i)=>i===0?{...x,method:e.target.value}:x))}>{['cash','upi','card'].map(m=><option key={m} value={m}>{m.toUpperCase()}</option>)}</select></div><ClientPicker value={client} onChange={v=>{setClient(v);setItems(old=>old.map(x=>({...x,entitlement_id:''})));}}/></div>
      {client&&<div className="max-w-md"><label className="label">Appointment</label><select className="input" value={appointment} onChange={e=>setAppointment(e.target.value)}><option value="">No appointment</option>{appointments.map(a=><option key={a.id} value={a.id}>{a.appointment_no} · {a.purpose||'Visit'}</option>)}</select></div>}
      <div className="table-wrap"><table className="min-w-[850px]"><thead><tr><th>Sr No.</th><th>Product Name</th><th>Unit Price</th><th>Qty</th><th>GST</th><th>Amount</th><th>Employee / Package</th><th>Action</th></tr></thead><tbody>{items.map((x,i)=>{const p=catalog.find(c=>c.id===x.catalog_id);const line=preview?.lines?.[i];return <tr key={i}><td>{i+1}</td><td><b>{p?.name}</b><div className="text-xs text-slate-500">{p?.kind}</div></td><td>{rupee(p?.price)}</td><td><input aria-label="Quantity" className="input w-20" type="number" min="1" max="1000" value={x.quantity} onChange={e=>change(i,'quantity',e.target.value)}/></td><td>{p?.gst_percent||0}%</td><td>{rupee(line?.total||Number(p?.price||0)*Number(x.quantity||0))}</td><td className="min-w-52"><select className="input mb-1" value={x.staff_id} onChange={e=>change(i,'staff_id',e.target.value)}><option value="">Unassigned</option>{staff.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select>{p?.kind==='service'&&entitlements.some(e=>e.service_id===p.id)&&<select className="input" value={x.entitlement_id} onChange={e=>change(i,'entitlement_id',e.target.value)}><option value="">Charge normally</option>{entitlements.filter(e=>e.service_id===p.id).map(e=><option key={e.id} value={e.id}>Package #{e.id} ({e.remaining} left)</option>)}</select>}</td><td><button className="btn-danger" onClick={()=>setItems(old=>old.filter((_,j)=>j!==i))}>Delete</button></td></tr>;})}{!items.length&&<tr><td colSpan="8" className="py-8 text-center text-slate-500">Search above and choose an item to add it to this order.</td></tr>}</tbody></table></div>
      <div className="grid gap-5 xl:grid-cols-[1.25fr_1fr]"><div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-slate-200 bg-slate-200 text-sm"><Summary label="Subtotal" value={rupee(subtotal)}/><Summary label="Total Qty" value={items.reduce((n,x)=>n+Number(x.quantity||0),0)}/><Summary label="GST" value={rupee(tax)}/><div className="bg-white p-3"><label className="label">Discount</label><input className="input" type="number" min="0" step="0.01" value={discount} onChange={e=>setDiscount(e.target.value)}/></div><Summary label="Net Total" value={rupee(total)} strong/><div className="bg-white p-3"><label className="label">Amount Paid</label><b>{rupee(paid/100)}</b><div className="text-xs text-slate-500">Change {rupee(Math.max(0,paid/100-total))}</div></div></div>
      <div className="space-y-3 rounded-lg border p-4"><div className="flex items-center justify-between"><h3 className="font-semibold">Payment breakdown</h3><button className="btn-secondary" onClick={()=>setPayments(old=>[...old,{method:'upi',amount:''}])}>Add split payment</button></div>{payments.map((p,i)=><div key={i} className="grid grid-cols-[1fr_1fr_auto] gap-2"><select aria-label="Payment method" className="input" value={p.method} onChange={e=>payment(i,'method',e.target.value)}>{['cash','upi','card'].map(m=><option key={m} value={m}>{m.toUpperCase()}</option>)}</select><input aria-label="Payment amount" className="input" type="number" min="0" step="0.01" placeholder="Amount" value={p.amount} onChange={e=>payment(i,'amount',e.target.value)}/>{payments.length>1&&<button className="btn-secondary" onClick={()=>setPayments(old=>old.filter((_,j)=>j!==i))}>Remove</button>}</div>)}<p className="text-sm">Balance due <b>{rupee(total-paid/100)}</b></p><button className="btn-primary w-full" disabled={busy||!preview||paid!==Math.round(total*100)} onClick={submit}>{busy?'Saving…':'Submit / Complete Order'}</button></div></div>
    </section>
  </div>;
}
function Summary({label,value,strong=false}) { return <div className="flex items-center justify-between bg-white p-3"><span>{label}</span><b className={strong?'text-lg text-primary':''}>{value}</b></div>; }
function History({initialClient,onError,onSelect}) {
  const [client,setClient]=useState(initialClient), [list,setList]=useState([]);
  useEffect(()=>{api('invoices'+(client?'?client_id='+client:'')).then(setList).catch(e=>onError(message(e)));},[client]);
  const open=async id=>{try{onSelect(await api('invoices/'+id));}catch(e){onError(message(e));}};
  return <section className="card space-y-4 p-5"><h2 className="text-xl font-semibold">Invoice history</h2>
    <ClientPicker value={client} onChange={setClient}/>
    {client && <button className="btn-secondary" onClick={()=>setClient('')}>Show all invoices</button>}
    <div className="table-wrap"><table><thead><tr><th>Invoice</th><th>Customer</th><th>Date</th><th>Total</th><th>Status</th><th></th></tr></thead>
      <tbody>{list.map(i=><tr key={i.id}><td>{i.invoice_no}</td><td>{i.client_name}</td><td>{String(i.created_at).slice(0,10)}</td><td>{rupee(i.total)}</td><td>{i.status}</td><td><button className="btn-secondary" onClick={()=>open(i.id)}>View</button></td></tr>)}</tbody></table></div>
    {!list.length && <p>No invoices found.</p>}
  </section>;
}

function Catalog({catalog,onError,reload}) {
  const [form,setForm]=useState(blank()), [editing,setEditing]=useState(null);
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
      {catalog.map(p=><tr key={p.id}><td>{p.name}</td><td>{p.kind}</td><td>{rupee(p.price)}</td><td>{p.gst_percent}</td><td>{p.kind==='product'?p.stock:'—'}</td><td>{p.active?'Yes':'No'}</td><td><div className="flex gap-2"><button className="btn-secondary" onClick={()=>{setEditing(p.id);setForm({...p,item_code:p.item_code||'',category:p.category||'',description:p.description||'',unit:p.unit||'pcs',minimum_stock:p.minimum_stock||0,active:!!p.active});}}>Edit</button>{p.active&&<button className="btn-danger" onClick={()=>remove(p)}>Delete</button>}</div></td></tr>)}
      {!catalog.length&&<tr><td colSpan="7" className="py-8 text-center text-slate-500">No catalog items found.</td></tr>}
    </tbody></table></div>
  </div>;
}
function Receipt({invoice:i,manager,onClose,onUpdate,onError}) {
  const [reason,setReason]=useState(''), [refund,setRefund]=useState(false);
  const doRefund=async()=>{
    try{onUpdate(await api('invoices/'+i.id+'/refund',{reason}));setRefund(false);}
    catch(e){onError(message(e));}
  };
  const share='Juno Salon\nInvoice: '+i.invoice_no+'\nCustomer: '+i.client_name+'\n'+i.lines.map(l=>l.name+' Ã— '+l.quantity+' '+rupee(l.total)).join('\n')+'\nTotal: '+rupee(i.total)+'\nStatus: '+i.status;
  return <div className="pos-overlay fixed inset-0 z-50 overflow-y-auto bg-slate-900/50 p-4">
    <div className="pos-receipt mx-auto max-w-xl rounded-xl bg-white p-6">
      <div className="flex justify-between"><h2 className="text-2xl font-bold">Juno Salon</h2><button className="pos-actions btn-secondary" onClick={onClose}>Close</button></div>
      <p>{i.invoice_no} Â· {i.status.toUpperCase()}</p><p>Order record #{i.order_id}</p><p>{i.client_name}</p><p className="text-sm text-slate-500">{String(i.created_at).slice(0,10)}</p>
      <div className="my-4 space-y-2 border-y py-3">{i.lines.map(l=><div key={l.id} className="flex justify-between"><span>{l.name} Ã— {l.quantity}</span><b>{rupee(l.total)}</b></div>)}</div>
      {[['Subtotal',i.subtotal],['Discount',i.discount],['GST',i.tax],['Total',i.total]].map(([k,v])=><div key={k} className="flex justify-between"><span>{k}</span><b>{rupee(v)}</b></div>)}
      <div className="mt-3">{i.payments.map(p=><p key={p.id}>{p.method}: {rupee(p.amount)}</p>)}</div>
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


