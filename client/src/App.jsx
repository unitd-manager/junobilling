import { useEffect, useState } from 'react';
import { Link, Navigate, Route, Routes, useNavigate, useParams } from 'react-router-dom';
import axios from 'axios';
import PosPage from './PosPage';
import {
  LayoutDashboard, Users, UserRound, Search, PhoneCall, CalendarDays,
  CalendarCheck, ClipboardList, BadgeIndianRupee, IdCard, Menu, X, LogOut,
  Plus, Pencil, Eye, Trash2, ChevronLeft, ChevronRight
} from 'lucide-react';

const AUTH_CHANGE_EVENT = 'crm:auth-change';

axios.defaults.baseURL = '';
axios.interceptors.request.use((config) => {
  const token = localStorage.getItem('crm_token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});
axios.interceptors.response.use(
  response => response,
  error => {
    if (error.response?.status === 401 && error.config?.url !== '/api/auth/login') {
      localStorage.removeItem('crm_token');
      localStorage.removeItem('crm_staff');
      window.dispatchEvent(new Event(AUTH_CHANGE_EVENT));
    }
    return Promise.reject(error);
  }
);

const menu = [
  ['Dashboard', '/dashboard', LayoutDashboard],
  ['Enquiries', '/enquiries', Search],
  ['Clients', '/clients', Users],
  ['Contacts', '/contacts', UserRound],
  ['Appointments', '/appointments', CalendarDays],
  ['Bookings', '/bookings', CalendarCheck],
  ['Orders', '/orders', ClipboardList],
  ['POS Billing', '/pos', BadgeIndianRupee],
  ['Memberships', '/memberships', BadgeIndianRupee],
  ['Employees', '/staff', IdCard]
];

const statusOptions = {
  enquiries: ['new','contacted','follow_up','converted','lost'],
  clients: ['active','inactive'],
  staff: ['active','inactive'],
  appointments: ['scheduled','completed','cancelled','no_show'],
  bookings: ['pending','confirmed','completed','cancelled'],
  orders: ['pending','processing','completed','cancelled'],
  memberships: ['active','expired','cancelled']
};

const fields = {
  clients: [
    ['name','Name','text','required'], ['client_type','Type','select','individual|company'], ['email','Email','email'],
    ['phone','Phone','text','required'], ['gst_no','GST No','text'], ['address','Address','textarea'],
    ['city','City','text'], ['state','State','text'], ['pincode','Pincode','text'],
    ['assigned_staff_id','Assigned Employee','staff'], ['status','Status','select','active|inactive'], ['notes','Notes','textarea']
  ],
  contacts: [
    ['client_id','Client','client','required'], ['name','Name','text','required'], ['designation','Designation','text'],
    ['email','Email','email'], ['phone','Phone','text'], ['whatsapp','WhatsApp','text'],
    ['date_of_birth','Date of Birth','date'], ['is_primary','Primary','boolean']
  ],
  enquiries: [
    ['name','Name','text','required'], ['phone','Phone','text','required'], ['email','Email','email'],
    ['source','Source','select','website|phone|walk_in|whatsapp|referral|social|other'],
    ['subject','Subject','text','required'], ['description','Description','textarea'],
    ['assigned_staff_id','Assigned Employee','staff'], ['follow_up_date','Follow-up Date','date'],
    ['status','Status','select','new|contacted|follow_up|converted|lost']
  ],
  appointments: [
    ['client_id','Client','client','required'], ['contact_id','Contact','contact'], ['staff_id','Employee','staff','required'],
    ['appointment_date','Date','date','required'], ['start_time','Start Time','time','required'], ['end_time','End Time','time','required'],
    ['purpose','Purpose','text'], ['mode','Mode','select','in_person|phone|online'],
    ['status','Status','select','scheduled|completed|cancelled|no_show'], ['notes','Notes','textarea']
  ],
  bookings: [
    ['client_id','Client','client','required'], ['staff_id','Employee','staff'], ['service_name','Service','text','required'],
    ['booking_date','Booking Date','date','required'], ['from_datetime','From','datetime-local','required'],
    ['to_datetime','To','datetime-local','required'], ['persons','Persons','number'], ['total_amount','Total','number'],
    ['advance_amount','Advance','number'], ['status','Status','select','pending|confirmed|completed|cancelled'], ['notes','Notes','textarea']
  ],
  orders: [
    ['client_id','Client','client','required'], ['staff_id','Employee','staff'], ['order_date','Order Date','date','required'],
    ['delivery_date','Delivery Date','date'], ['discount','Discount','number'], ['tax','Tax','number'],
    ['payment_status','Payment','select','unpaid|partial|paid'], ['status','Status','select','pending|processing|completed|cancelled']
  ],
  memberships: [
    ['client_id','Client','client','required'], ['plan_id','Plan','plan','required'], ['start_date','Start Date','date','required'],
    ['amount_paid','Amount Paid','number'], ['status','Status','select','active|expired|cancelled']
  ],
  staff: [
    ['staff_code','Employee Code','text','readOnly'], ['name','Name','text','required'], ['email','Email','email','required'],
    ['phone','Phone','text'], ['password','Password','password'], ['role','Role','select','admin|manager|staff'],
    ['department','Department','text'], ['joining_date','Joining Date','date'], ['status','Status','select','active|inactive']
  ]
};

function Login() {
  const [email,setEmail]=useState('');
  const [password,setPassword]=useState('');
  const [error,setError]=useState('');
  const navigate=useNavigate();
  const submit=async(e)=>{
    e.preventDefault();
    try {
      const {data}=await axios.post('/api/auth/login',{email,password});
      localStorage.setItem('crm_token',data.token);
      localStorage.setItem('crm_staff',JSON.stringify(data.staff));
      window.dispatchEvent(new Event(AUTH_CHANGE_EVENT));
      navigate('/dashboard');
    } catch (err) { setError(err.response?.data?.message || 'Login failed'); }
  };
  return <div className="flex min-h-screen items-center justify-center bg-light p-4">
    <form onSubmit={submit} className="card w-full max-w-md p-6">
      <h1 className="mb-6 text-2xl font-bold text-sidebar">CRM Login</h1>
      {error && <div className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</div>}
      <label className="label">Email</label><input className="input mb-4" type="email" value={email} onChange={e=>setEmail(e.target.value)} required />
      <label className="label">Password</label><input className="input mb-6" type="password" value={password} onChange={e=>setPassword(e.target.value)} required />
      <button className="btn-primary w-full" type="submit">Sign in</button>
    </form>
  </div>;
}

function Layout({children}) {
  const [open,setOpen]=useState(false);
  const navigate=useNavigate();
  const staff=JSON.parse(localStorage.getItem('crm_staff')||'{}');
  const logout=()=>{ localStorage.removeItem('crm_token'); localStorage.removeItem('crm_staff'); window.dispatchEvent(new Event(AUTH_CHANGE_EVENT)); navigate('/login'); };
  return <div className="min-h-screen bg-light">
    <aside className={`fixed inset-y-0 left-0 z-40 w-64 bg-sidebar text-white transition-transform ${open?'translate-x-0':'-translate-x-full'} lg:translate-x-0`}>
      <div className="flex h-16 items-center justify-between px-5">
        <b className="text-xl">CRM</b><button className="lg:hidden" onClick={()=>setOpen(false)}><X /></button>
      </div>
      <nav className="space-y-1 px-3">
        {menu.filter(([name])=>name!== 'Employees' || staff.role==='admin').map(([name,path,Icon])=>
          <Link key={path} to={path} onClick={()=>setOpen(false)} className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-blue-100 hover:bg-blue-800">
            <Icon size={18}/>{name}
          </Link>)}
      </nav>
    </aside>
    <div className="lg:pl-64">
      <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-blue-100 bg-white px-4 lg:px-8">
        <button className="lg:hidden" onClick={()=>setOpen(true)}><Menu /></button>
        <div className="ml-auto flex items-center gap-3">
          <span className="text-sm text-slate-600">{staff.name}</span>
          <button onClick={logout} className="btn-secondary" title="Logout"><LogOut size={16}/></button>
        </div>
      </header>
      <main className="p-4 lg:p-8">{children}</main>
    </div>
  </div>;
}

function Modal({title,onClose,children}) {
  return <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
    <div className="card max-h-[90vh] w-full max-w-2xl overflow-y-auto p-5">
      <div className="mb-5 flex items-center justify-between"><h2 className="text-lg font-bold">{title}</h2><button onClick={onClose}><X /></button></div>
      {children}
    </div>
  </div>;
}

function Field({field,value,onChange,options,disabledReadOnly}) {
  const [key,label,type,extra]=field;
  if (type==='select') return <div><label className="label">{label}</label><select className="input" value={value??''} onChange={e=>onChange(key,e.target.value)} required={extra?.includes('required')}>
    <option value="">Select</option>{(extra||'').split('|').filter(Boolean).map(v=><option key={v} value={v}>{key==='role'&&v==='staff'?'Employee':v}</option>)}</select></div>;
  if (type==='staff') return <div><label className="label">{label}</label><select className="input" value={value??''} onChange={e=>onChange(key,e.target.value ? Number(e.target.value) : '')} required={extra==='required'}>
    <option value="">Select</option>{options.staff.map(staff=><option key={staff.id} value={staff.id}>{staff.name}</option>)}</select></div>;
  if (type==='client'||type==='plan'||type==='contact') {
    const list = type==='client'?options.clients:type==='plan'?options.plans:options.contacts||[];
    return <div><label className="label">{label}</label><select className="input" value={value??''} onChange={e=>onChange(key,e.target.value)} required={extra==='required'}>
      <option value="">Select</option>{list.map(x=><option key={x.id} value={x.id}>{x.name||x.plan_name||x.staff_code||x.id}</option>)}</select></div>;
  }
  if (type==='textarea') return <div><label className="label">{label}</label><textarea className="input min-h-24" value={value??''} onChange={e=>onChange(key,e.target.value)} /></div>;
  if (type==='boolean') return <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!Number(value)} onChange={e=>onChange(key,e.target.checked?1:0)} />{label}</label>;
  if (extra==='readOnly') return <div><label className="label">{label}</label><input className="input bg-slate-100" value={value??''} readOnly /></div>;
  return <div><label className="label">{label}</label><input className="input" type={type} value={value??''} onChange={e=>onChange(key,e.target.value)} required={extra?.includes('required')} /></div>;
}

function ModulePage({module}) {
  const title=module==='staff'?'Employees':module[0].toUpperCase()+module.slice(1);
  const [rows,setRows]=useState([]);
  const [options,setOptions]=useState({staff:[],clients:[],plans:[],contacts:[]});
  const [search,setSearch]=useState('');
  const [status,setStatus]=useState('');
  const [page,setPage]=useState(1);
  const [total,setTotal]=useState(0);
  const [modal,setModal]=useState(null);
  const [form,setForm]=useState({});
  const [error,setError]=useState('');
  const navigate=useNavigate();
  const limit=10;
  const load=async()=>{
    const {data}=await axios.get(`/api/${module}`,{params:{search,status,page,limit}});
    setRows(data.data||[]); setTotal(data.total||0);
  };
  useEffect(()=>{ load(); },[module,page,status]);
  useEffect(()=>{
    axios.get('/api/options').then(r=>setOptions(r.data)).catch(()=>{});
  },[]);
  useEffect(()=>{ if (module==='contacts' && form.client_id) axios.get(`/api/contacts?client_id=${form.client_id}`).catch(()=>{}); },[form.client_id]);
  const openAdd=()=>{ setForm({}); setError(''); setModal('form'); };
  const openEdit=async row=>{
    setError('');
    if (module==='orders') {
      try { const {data}=await axios.get(`/api/orders/${row.id}`); setForm(data); }
      catch(err){ setError(err.response?.data?.message||'Unable to load order'); setForm(row); }
    } else setForm(row);
    setModal('form');
  };
  const save=async(e)=>{
    e.preventDefault();
    try {
      if (modal==='form') {
        if (form.id) await axios.put(`/api/${module}/${form.id}`,form);
        else await axios.post(`/api/${module}`,form);
      }
      setModal(null); load();
    } catch(err){ setError(err.response?.data?.message || 'Save failed'); }
  };
  const remove=async row=>{
    if (!window.confirm(`Delete ${row.name||row.service_name||row.membership_no||row.order_no||row.appointment_no||row.staff_code||'this record'}?`)) return;
    await axios.delete(`/api/${module}/${row.id}`); load();
  };
  const convert=async row=>{
    if (!window.confirm('Convert this enquiry to a client?')) return;
    await axios.post(`/api/enquiries/${row.id}/convert`);
    load();
  };
  const change=(key,value)=>setForm(v=>({...v,[key]:value}));
  const first=module==='orders'? ['order_no','client_id','order_date','total_amount','status']
    :module==='memberships'? ['membership_no','client_id','plan_id','start_date','end_date','status']
    :module==='clients'? ['client_code','name','phone','email','status']
    :module==='contacts'? ['name','client_id','designation','phone','is_primary']
    :module==='staff'? ['staff_code','name','email','role','department','status']
    :module==='enquiries'? ['enquiry_no','name','phone','subject','follow_up_date','status']
    :module==='appointments'? ['appointment_no','client_id','staff_id','appointment_date','start_time','status']
    :['booking_no','client_id','service_name','booking_date','status'];
  const displayCell=(row,key)=>{
    if (key==='is_primary') return row[key]?'Yes':'No';
    if (key==='staff_id') return options.staff.find(staff=>String(staff.id)===String(row[key]))?.name||'-';
    return String(row[key]??'-');
  };
  return <div>
    <div className="mb-5 flex items-center justify-between"><h1 className="text-2xl font-bold">{title}</h1><button className="btn-primary" onClick={openAdd}><Plus size={16} className="mr-1"/>Add {title.slice(0,-1)}</button></div>
    {module==='membership_plans' && null}
    <div className="card mb-4 flex flex-col gap-3 p-4 md:flex-row">
      <div className="relative flex-1"><Search className="absolute left-3 top-2.5 text-slate-400" size={18}/><input className="input pl-9" placeholder="Search..." value={search} onChange={e=>setSearch(e.target.value)} onKeyDown={e=>e.key==='Enter'&&load()} /></div>
      {statusOptions[module] && <select className="input md:w-48" value={status} onChange={e=>{setStatus(e.target.value);setPage(1)}}><option value="">All statuses</option>{statusOptions[module].map(v=><option key={v} value={v}>{v}</option>)}</select>}
    </div>
    <div className="table-wrap"><table><thead><tr>{first.map(k=><th key={k}>{k==='staff_id'?'Employee':k==='staff_code'?'Employee Code':k.replaceAll('_',' ')}</th>)}<th>Actions</th></tr></thead><tbody>
      {rows.map(row=><tr key={row.id}>{first.map(k=><td key={k}>{displayCell(row,k)}</td>)}
        <td><div className="flex gap-2">
          {module==='enquiries' && row.status!=='converted' && <button className="btn-secondary" onClick={()=>convert(row)}>Convert</button>}
          {module==='clients' && <button className="btn-secondary" onClick={()=>navigate(`/clients/${row.id}`)}><Eye size={15}/></button>}
          <button className="btn-secondary" onClick={()=>openEdit(row)}><Pencil size={15}/></button>
          <button className="btn-secondary text-red-600" onClick={()=>remove(row)}><Trash2 size={15}/></button>
        </div></td></tr>)}
      {!rows.length&&<tr><td colSpan={first.length+1} className="py-8 text-center text-slate-500">No records found</td></tr>}
    </tbody></table></div>
    <div className="mt-4 flex items-center justify-end gap-2"><button className="btn-secondary" disabled={page===1} onClick={()=>setPage(p=>p-1)}><ChevronLeft size={16}/></button><span className="text-sm">Page {page} of {Math.max(1,Math.ceil(total/limit))}</span><button className="btn-secondary" disabled={page*limit>=total} onClick={()=>setPage(p=>p+1)}><ChevronRight size={16}/></button></div>
    {modal==='form'&&<Modal title={form.id?`Edit ${title.slice(0,-1)}`:`Add ${title.slice(0,-1)}`} onClose={()=>setModal(null)}>
      {error&&<div className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</div>}
      {module==='orders' ? <OrderForm form={form} options={options} change={change} onSubmit={save}/> :
        <form onSubmit={save} className="grid gap-4 md:grid-cols-2">{(fields[module]||[]).map(f=><Field key={f[0]} field={f} value={form[f[0]]} onChange={change} options={options}/>)}
          <div className="md:col-span-2 flex justify-end gap-2"><button type="button" className="btn-secondary" onClick={()=>setModal(null)}>Cancel</button><button type="submit" className="btn-primary">Save</button></div>
        </form>}
    </Modal>}
  </div>;
}

function OrderForm({form,options,change,onSubmit}) {
  const [items,setItems]=useState(form.items||[{item_name:'',quantity:1,unit_price:0}]);
  const submit=e=>{
    e.preventDefault();
    const payload={...form,items};
    Object.assign(form,payload);
    onSubmit(e);
  };
  return <form onSubmit={submit} className="space-y-4">
    <div className="grid gap-4 md:grid-cols-2">{fields.orders.map(f=><Field key={f[0]} field={f} value={form[f[0]]} onChange={change} options={options}/>)}</div>
    <h3 className="font-semibold">Order Items</h3>{items.map((item,i)=><div key={i} className="grid gap-2 md:grid-cols-4">
      <input className="input" placeholder="Item name" value={item.item_name} onChange={e=>setItems(v=>v.map((x,j)=>j===i?{...x,item_name:e.target.value}:x))}/>
      <input className="input" type="number" min="0.01" step="0.01" placeholder="Qty" value={item.quantity} onChange={e=>setItems(v=>v.map((x,j)=>j===i?{...x,quantity:e.target.value}:x))}/>
      <input className="input" type="number" min="0" step="0.01" placeholder="Unit price" value={item.unit_price} onChange={e=>setItems(v=>v.map((x,j)=>j===i?{...x,unit_price:e.target.value}:x))}/>
      <button type="button" className="btn-secondary text-red-600" onClick={()=>setItems(v=>v.filter((_,j)=>j!==i))}>Remove</button>
    </div>)}
    <button type="button" className="btn-secondary" onClick={()=>setItems(v=>[...v,{item_name:'',quantity:1,unit_price:0}])}><Plus size={15}/> Add item</button>
    <div className="flex justify-end"><button className="btn-primary" type="submit">Save Order</button></div>
  </form>;
}

function ClientView() {
  const {id}=useParams();
  const [data,setData]=useState(null);
  useEffect(()=>{axios.get(`/api/clients/${id}/view`).then(r=>setData(r.data));},[id]);
  if(!data)return <div>Loading...</div>;
  const sections=[
    ['Contacts',data.contacts],['Appointments',data.appointments],['Bookings',data.bookings],['Orders',data.orders],['Memberships',data.memberships]
  ];
  return <div><h1 className="mb-5 text-2xl font-bold">{data.client.name}</h1>
    <Link className="btn-secondary mb-4" to={'/pos?client_id='+id}>View POS billing history</Link>
    <div className="card mb-5 grid gap-3 p-5 md:grid-cols-3"><div><b>Code:</b> {data.client.client_code}</div><div><b>Phone:</b> {data.client.phone}</div><div><b>Email:</b> {data.client.email||'-'}</div></div>
    {sections.map(([title,rows])=><div key={title} className="card mb-4 p-5"><h2 className="mb-3 font-bold">{title}</h2>{rows.length?<pre className="overflow-x-auto whitespace-pre-wrap text-sm">{JSON.stringify(rows,null,2)}</pre>:<p className="text-sm text-slate-500">No records</p>}</div>)}
  </div>;
}

function Dashboard() {
  const [data,setData]=useState(null);
  useEffect(()=>{axios.get('/api/dashboard').then(r=>setData(r.data)).catch(()=>{});},[]);
  if(!data)return <div>Loading...</div>;
  const cards=[
    ['Total clients',data.cards.totalClients],['New enquiries',data.cards.newEnquiries],["Today's appointments",data.cards.todayAppointments],
    ['Pending bookings',data.cards.pendingBookings],["This month's order value",`₹${Number(data.cards.monthOrderValue).toLocaleString()}`],
    ['Expiring memberships',data.cards.expiringMemberships]
  ];
  return <div><h1 className="mb-5 text-2xl font-bold">Dashboard</h1>
    <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{cards.map(([label,value])=><div className="card p-5" key={label}><p className="text-sm text-slate-500">{label}</p><p className="mt-2 text-2xl font-bold text-primary">{value}</p></div>)}</div>
    <div className="card p-5"><h2 className="mb-4 font-bold">Today's Follow-ups</h2>{data.followUps.length?<div className="table-wrap"><table><thead><tr><th>Name</th><th>Phone</th><th>Subject</th><th>Status</th></tr></thead><tbody>{data.followUps.map(x=><tr key={x.id}><td>{x.name}</td><td>{x.phone}</td><td>{x.subject}</td><td>{x.status}</td></tr>)}</tbody></table></div>:<p className="text-sm text-slate-500">No follow-ups today</p>}</div>
  </div>;
}
  
function MembershipPlans() {
  const [plans,setPlans]=useState([]);
  const [form,setForm]=useState({plan_name:'',duration_days:'',price:'',discount_percent:0,status:'active'});
  const load=()=>axios.get('/api/membership_plans').then(r=>setPlans(r.data.data||[]));
  useEffect(()=>{load()},[]);
  const save=async(e)=>{e.preventDefault();await axios.post('/api/membership_plans',form);setForm({plan_name:'',duration_days:'',price:'',discount_percent:0,status:'active'});load()};
  return <div className="mb-6 card p-5"><h2 className="mb-4 font-bold">Membership Plans</h2>
    <form onSubmit={save} className="mb-4 grid gap-3 md:grid-cols-5"><input className="input" placeholder="Plan name" value={form.plan_name} onChange={e=>setForm({...form,plan_name:e.target.value})} required/><input className="input" type="number" placeholder="Duration days" value={form.duration_days} onChange={e=>setForm({...form,duration_days:e.target.value})} required/><input className="input" type="number" placeholder="Price" value={form.price} onChange={e=>setForm({...form,price:e.target.value})} required/><input className="input" type="number" placeholder="Discount %" value={form.discount_percent} onChange={e=>setForm({...form,discount_percent:e.target.value})}/><button className="btn-primary">Add Plan</button></form>
    <div className="grid gap-2">{plans.map(p=><div className="flex justify-between rounded-lg border p-3 text-sm" key={p.id}><b>{p.plan_name}</b><span>{p.duration_days} days · ₹{p.price} · {p.status}</span></div>)}</div>
  </div>;
}

export default function App() {
  const [token,setToken]=useState(()=>localStorage.getItem('crm_token'));
  useEffect(()=>{
    const syncAuth=()=>setToken(localStorage.getItem('crm_token'));
    window.addEventListener(AUTH_CHANGE_EVENT,syncAuth);
    return ()=>window.removeEventListener(AUTH_CHANGE_EVENT,syncAuth);
  },[]);
  if(!token&&window.location.pathname!=='/login') return <Navigate to="/login" replace />;
  return <Routes>
    <Route path="/login" element={<Login/>}/>
    <Route path="/*" element={<Layout>
      <Routes>
        <Route path="/" element={<Navigate to="/dashboard"/>}/>
        <Route path="/dashboard" element={<Dashboard/>}/>
        <Route path="/pos" element={<PosPage/>}/>
        {['enquiries','clients','contacts','appointments','bookings','orders','memberships','staff'].map(module=><Route key={module} path={`/${module}`} element={<>{module==='memberships'&&<MembershipPlans/>}<ModulePage module={module}/></>}/>)}
        <Route path="/clients/:id" element={<ClientView/>}/>
      </Routes>
    </Layout>}/>
  </Routes>;
}
