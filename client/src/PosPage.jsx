import { useEffect, useRef, useState } from 'react';
import axios from 'axios';

const rupee = n => '₹' + Number(n || 0).toFixed(2);
const api = async (url, body) => (await (body === undefined ? axios.get('/api/pos/' + url) : axios.post('/api/pos/' + url, body))).data;
const message = e => e.response?.data?.message || 'Request failed. Please try again.';
const key = () => crypto.randomUUID();
const blank = () => ({ name:'', kind:'service', price:'', gst_percent:0, commission_percent:0, stock:0, service_id:'', sessions:5, active:true });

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
    <div className="mb-5 flex flex-wrap gap-2">{['Checkout','History','Catalog',...(manager?['Reports']:[])].map(t=><button key={t} className={tab===t?'btn-primary':'btn-secondary'} onClick={()=>{setTab(t);setError('');}}>{t}</button>)}</div>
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
      {clients.map(c=><option key={c.id} value={c.id}>{c.name} · {c.client_code}</option>)}
    </select></div>;
}

function Checkout({catalog,staff,onError,onComplete}) {
  const [client,setClient]=useState(''), [appointment,setAppointment]=useState('');
  const [appointments,setAppointments]=useState([]), [entitlements,setEntitlements]=useState([]);
  const [items,setItems]=useState([]), [discount,setDiscount]=useState(0), [filter,setFilter]=useState('');
  const [preview,setPreview]=useState(null), [payments,setPayments]=useState([{method:'cash',amount:''}]);
  const [busy,setBusy]=useState(false);
  const requestKey=useRef(key());
  useEffect(()=>{
    setAppointment('');setAppointments([]);setEntitlements([]);
    if(!client)return;
    let live=true;
    Promise.all([api('appointments?client_id='+client),api('entitlements?client_id='+client)])
      .then(([a,e])=>{if(live){setAppointments(a);setEntitlements(e);}}).catch(e=>onError(message(e)));
    return ()=>{live=false;};
  },[client]);
  useEffect(()=>{
    setPreview(null);
    if(!items.length)return;
    let live=true;
    const timer=setTimeout(()=>api('preview',{client_id:client,appointment_id:appointment,items,discount})
      .then(p=>{if(live){setPreview(p);if(payments.length===1)setPayments(old=>[{...old[0],amount:p.total}]);}})
      .catch(e=>{if(live)onError(message(e));}),200);
    return ()=>{live=false;clearTimeout(timer);};
  },[client,appointment,items,discount]);
  const add=p=>setItems(v=>[...v,{catalog_id:p.id,quantity:1,staff_id:'',entitlement_id:''}]);
  const change=(i,k,v)=>setItems(old=>old.map((x,j)=>j===i?{...x,[k]:v}:x));
  const payment=(i,k,v)=>setPayments(old=>old.map((x,j)=>j===i?{...x,[k]:v}:x));
  const paid=payments.reduce((s,p)=>s+Math.round(Number(p.amount||0)*100),0);
  const submit=async()=>{
    setBusy(true);onError('');
    try {onComplete(await api('checkout',{request_key:requestKey.current,client_id:client,appointment_id:appointment,items,discount,payments:payments.filter(p=>Number(p.amount)>0)}));}
    catch(e){onError(message(e));} finally{setBusy(false);}
  };
  return <div className="grid items-start gap-5 xl:grid-cols-2">
    <section className="card space-y-4 p-5">
      <h2 className="text-xl font-semibold">Customer & items</h2>
      <ClientPicker value={client} onChange={v=>{setClient(v);setItems(old=>old.map(x=>({...x,entitlement_id:''})));}}/>
      {client && <div><label className="label">Appointment (optional)</label><select className="input" value={appointment} onChange={e=>setAppointment(e.target.value)}>
        <option value="">No appointment</option>{appointments.map(a=><option key={a.id} value={a.id}>{a.appointment_no} · {a.purpose || 'Visit'}</option>)}</select></div>}
      <input className="input" placeholder="Search services, products, packages" value={filter} onChange={e=>setFilter(e.target.value)}/>
      <div className="grid max-h-64 grid-cols-2 gap-2 overflow-y-auto">{catalog.filter(p=>p.active && p.name.toLowerCase().includes(filter.toLowerCase())).map(p=>
        <button key={p.id} className="rounded-lg border p-3 text-left hover:bg-blue-50" onClick={()=>add(p)}>
          <b>{p.name}</b><div className="text-xs text-slate-500">{p.kind} · {rupee(p.price)}{p.kind==='product'?' · Stock '+p.stock:''}</div>
        </button>)}</div>
    </section>
    <section className="card space-y-4 p-5">
      <h2 className="text-xl font-semibold">Current bill</h2>
      {!items.length && <p className="text-slate-500">Add an item to start billing.</p>}
      {items.map((x,i)=>{
        const p=catalog.find(c=>c.id===x.catalog_id);
        return <div key={i} className="space-y-2 rounded-lg border p-3">
          <div className="flex justify-between"><b>{p?.name}</b><button className="text-sm text-red-700" onClick={()=>setItems(old=>old.filter((_,j)=>i!==j))}>Remove</button></div>
          <div className="grid grid-cols-2 gap-2">
            <div><label className="label">Quantity</label><input className="input" type="number" min="1" max="1000" value={x.quantity} onChange={e=>change(i,'quantity',e.target.value)}/></div>
            <div><label className="label">Employee</label><select className="input" value={x.staff_id} onChange={e=>change(i,'staff_id',e.target.value)}><option value="">Unassigned</option>{staff.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
          </div>
          {p?.kind==='service' && entitlements.some(e=>e.service_id===p.id) && <select className="input" value={x.entitlement_id} onChange={e=>change(i,'entitlement_id',e.target.value)}>
            <option value="">Charge normally</option>{entitlements.filter(e=>e.service_id===p.id).map(e=><option key={e.id} value={e.id}>Use package #{e.id} ({e.remaining} left)</option>)}</select>}
        </div>;
      })}
      <div><label className="label">Additional discount (₹)</label><input className="input" type="number" min="0" step="0.01" value={discount} onChange={e=>setDiscount(e.target.value)}/></div>
      {preview && <div className="space-y-1 rounded-lg bg-blue-50 p-4">
        {[['Subtotal',preview.subtotal],['Discount',preview.discount],['GST',preview.tax],['Total',preview.total]].map(([label,v])=><div key={label} className="flex justify-between"><span>{label}</span><b>{rupee(v)}</b></div>)}
        {preview.memberRate>0 && <p className="text-xs">Membership rate: {preview.memberRate}% on eligible items</p>}
      </div>}
      <h3 className="font-semibold">Payment breakdown</h3>
      {payments.map((p,i)=><div key={i} className="grid grid-cols-2 gap-2">
        <select className="input" value={p.method} onChange={e=>payment(i,'method',e.target.value)}>{['cash','upi','card'].map(m=><option key={m}>{m}</option>)}</select>
        <input className="input" type="number" min="0" step="0.01" placeholder="Amount" value={p.amount} onChange={e=>payment(i,'amount',e.target.value)}/>
        <input className="input" placeholder="Reference (optional)" value={p.reference||''} onChange={e=>payment(i,'reference',e.target.value)}/>
        {payments.length>1 && <button className="btn-secondary" onClick={()=>setPayments(old=>old.filter((_,j)=>i!==j))}>Remove payment</button>}
      </div>)}
      <button className="btn-secondary" onClick={()=>setPayments(old=>[...old,{method:'upi',amount:''}])}>Add split payment</button>
      <p>Paid: {rupee(paid/100)} · Balance: {rupee(Number(preview?.total||0)-paid/100)}</p>
      <button className="btn-primary w-full" disabled={busy || !preview || paid!==Math.round(Number(preview?.total)*100)} onClick={submit}>{busy?'Saving…':'Finalize invoice'}</button>
    </section>
  </div>;
}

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

function Catalog({catalog,manager,onError,reload}) {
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
  return <div className="space-y-4">
    {manager && <form className="card grid gap-3 p-5 md:grid-cols-3" onSubmit={save}>
      <h2 className="font-semibold md:col-span-3">{editing?'Edit catalog item':'Add catalog item'}</h2>
      <input className="input" placeholder="Item name" required value={form.name} onChange={e=>field('name',e.target.value)}/>
      <select className="input" disabled={!!editing} value={form.kind} onChange={e=>field('kind',e.target.value)}>{['service','product','package'].map(k=><option key={k}>{k}</option>)}</select>
      {['price','gst_percent','commission_percent',...(form.kind==='product'?['stock']:[])].map(k=><div key={k}><label className="label">{k.replaceAll('_',' ')}</label>
        <input className="input" type="number" required min="0" step={k==='stock'?'1':'0.01'} value={form[k]} onChange={e=>field(k,e.target.value)}/></div>)}
      {form.kind==='package' && !editing && <>
        <select className="input" required value={form.service_id} onChange={e=>field('service_id',e.target.value)}><option value="">Package service</option>{catalog.filter(p=>p.kind==='service'&&p.active).map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select>
        <input className="input" type="number" min="1" required value={form.sessions} onChange={e=>field('sessions',e.target.value)}/>
      </>}
      {editing && <label><input type="checkbox" checked={!!form.active} onChange={e=>field('active',e.target.checked)}/> Active</label>}
      <button className="btn-primary">{editing?'Save changes':'Add item'}</button>
      {editing && <button type="button" className="btn-secondary" onClick={()=>{setEditing(null);setForm(blank());}}>Cancel</button>}
    </form>}
    <div className="table-wrap"><table><thead><tr><th>Name</th><th>Type</th><th>Price</th><th>GST %</th><th>Stock</th><th>Active</th><th></th></tr></thead>
      <tbody>{catalog.map(p=><tr key={p.id}><td>{p.name}</td><td>{p.kind}</td><td>{rupee(p.price)}</td><td>{p.gst_percent}</td><td>{p.kind==='product'?p.stock:'—'}</td><td>{p.active?'Yes':'No'}</td>
        <td>{manager && <button className="btn-secondary" onClick={()=>{setEditing(p.id);setForm({...p,active:!!p.active});}}>Edit</button>}</td></tr>)}</tbody></table></div>
  </div>;
}

function Receipt({invoice:i,manager,onClose,onUpdate,onError}) {
  const [reason,setReason]=useState(''), [refund,setRefund]=useState(false);
  const doRefund=async()=>{
    try{onUpdate(await api('invoices/'+i.id+'/refund',{reason}));setRefund(false);}
    catch(e){onError(message(e));}
  };
  const share='Juno Salon\nInvoice: '+i.invoice_no+'\nCustomer: '+i.client_name+'\n'+i.lines.map(l=>l.name+' × '+l.quantity+' '+rupee(l.total)).join('\n')+'\nTotal: '+rupee(i.total)+'\nStatus: '+i.status;
  return <div className="pos-overlay fixed inset-0 z-50 overflow-y-auto bg-slate-900/50 p-4">
    <div className="pos-receipt mx-auto max-w-xl rounded-xl bg-white p-6">
      <div className="flex justify-between"><h2 className="text-2xl font-bold">Juno Salon</h2><button className="pos-actions btn-secondary" onClick={onClose}>Close</button></div>
      <p>{i.invoice_no} · {i.status.toUpperCase()}</p><p>{i.client_name}</p><p className="text-sm text-slate-500">{String(i.created_at).slice(0,10)}</p>
      <div className="my-4 space-y-2 border-y py-3">{i.lines.map(l=><div key={l.id} className="flex justify-between"><span>{l.name} × {l.quantity}</span><b>{rupee(l.total)}</b></div>)}</div>
      {[['Subtotal',i.subtotal],['Discount',i.discount],['GST',i.tax],['Total',i.total]].map(([k,v])=><div key={k} className="flex justify-between"><span>{k}</span><b>{rupee(v)}</b></div>)}
      <div className="mt-3">{i.payments.map(p=><p key={p.id}>{p.method}: {rupee(p.amount)}</p>)}</div>
      {i.refund && <p className="mt-3">Credit note {i.refund.credit_note_no}: {rupee(i.refund.amount)} · {i.refund.reason}</p>}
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
  if(!data)return <p>Loading reports…</p>;
  return <section className="card space-y-4 p-5"><h2 className="text-xl font-semibold">All time net sales</h2>
    <p>Paid invoices: {data.summary.sales_count} · Sales: {rupee(data.summary.net_sales)} · GST: {rupee(data.summary.net_tax)}</p>
    <h3 className="font-semibold">Payments</h3>{data.payments.map(p=><p key={p.method}>{p.method}: {rupee(p.amount)}</p>)}
    <h3 className="font-semibold">Employee commission</h3>{data.commissions.map(s=><p key={s.id}>{s.name}: {rupee(s.commission)}</p>)}
  </section>;
}
