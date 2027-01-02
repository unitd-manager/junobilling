import { useEffect, useState } from 'react';
import { Link, Navigate, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom';
import axios from 'axios';
import PosPage from './PosPage';
import ProcurementPage from './ProcurementPage';
import InventoryPage from './InventoryPage';
import PosControlPage from './PosControlPage';
import {
  LayoutDashboard, Users, UserRound, Search, PhoneCall, CalendarDays,
  CalendarCheck, ClipboardList, BadgeIndianRupee, IdCard, Menu, X, LogOut,
  Plus, Pencil, Eye, Trash2, ChevronLeft, ChevronRight, BriefcaseBusiness,
  DoorOpen, Clock3, Boxes, ChevronDown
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
      localStorage.removeItem('crm_session_id');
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
  ['Calendar', '/calendar', CalendarDays],
  ['Services', '/services', BriefcaseBusiness],
  ['Rooms', '/rooms', DoorOpen],
  ['Staff Timing', '/staff-timing', Clock3],
  ['Bookings', '/bookings', CalendarCheck],
  ['Orders', '/orders', ClipboardList],
  ['POS Billing', '/pos', BadgeIndianRupee],
  ['POS Counter Control', '/pos-control', Boxes],
  ['Purchase Orders', '/purchase-orders', ClipboardList],
  ['Supplier Payments', '/supplier-payments', BadgeIndianRupee],
  ['Inventory', '/inventory', Boxes],
  ['Memberships', '/memberships', BadgeIndianRupee],
  ['Employees', '/staff', IdCard]
];

const menuGroups = [
  { title:'Overview', items:['Dashboard'] },
  { title:'CRM', items:['Enquiries','Clients','Contacts'] },
  { title:'Appointments', items:['Appointments','Calendar','Services','Rooms','Staff Timing','Bookings'] },
  { title:'Sales', items:['Orders','Memberships'] },
  { title:'POS', items:['POS Billing','POS Counter Control'] },
  { title:'Inventory & Procurement', items:['Purchase Orders','Supplier Payments','Inventory'] },
  { title:'Administration', items:['Employees'] }
];

const statusOptions = {
  enquiries: ['new','contacted','follow_up','converted','lost'],
  clients: ['active','inactive'],
  staff: ['active','inactive'],
  appointments: ['scheduled','completed','cancelled','no_show'],
  services: ['active','inactive'],
  rooms: ['active','inactive'],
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
    ['client_id','Client','client','required'], ['contact_id','Contact','contact'], ['staff_id','Staff','staff','required'],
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
    ['phone','Phone','text'], ['password','Password','password'], ['role','Role','select','admin|manager|supervisor|cashier|staff'],
    ['designation','Designation','text'], ['department','Department','text'], ['joining_date','Joining Date','date'],
    ['status','Status','select','active|inactive']
  ],
  rooms: [
    ['name','Name','text','required'], ['capacity','Capacity','number','required'], ['status','Status','select','active|inactive']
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
      localStorage.setItem('crm_session_id',data.session_id);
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
  const location=useLocation();
  const staff=JSON.parse(localStorage.getItem('crm_staff')||'{}');
  const [expanded,setExpanded]=useState(()=>{try{return JSON.parse(localStorage.getItem('crm_menu_expanded')||'{}');}catch{return{};}});
  const allowedMenu=menu.filter(([name])=>(name!=='Employees'||staff.role==='admin')&&(name!=='POS Counter Control'||['admin','manager','supervisor'].includes(staff.role)));
  const linksByName=new Map(allowedMenu.map(item=>[item[0],item]));
  useEffect(()=>{localStorage.setItem('crm_menu_expanded',JSON.stringify(expanded));},[expanded]);
  useEffect(()=>{const group=menuGroups.find(section=>section.items.some(name=>{const path=linksByName.get(name)?.[1];return path&&(location.pathname===path||location.pathname.startsWith(path+'/'));}));if(group&&expanded[group.title]===false)setExpanded(old=>({...old,[group.title]:true}));},[location.pathname]);
  const toggleGroup=title=>setExpanded(old=>({...old,[title]:old[title]===false?true:false}));
  const logout=async()=>{ try{await axios.post('/api/auth/logout');}catch{}finally{localStorage.removeItem('crm_token');localStorage.removeItem('crm_staff');localStorage.removeItem('crm_session_id');window.dispatchEvent(new Event(AUTH_CHANGE_EVENT));navigate('/login');} };
  return <div className="min-h-screen bg-light">
    <aside className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col bg-sidebar text-white transition-transform ${open?'translate-x-0':'-translate-x-full'} lg:translate-x-0`}>
      <div className="flex h-16 items-center justify-between px-5">
        <b className="text-xl">CRM</b><button className="lg:hidden" onClick={()=>setOpen(false)}><X /></button>
      </div>
      <nav className="min-h-0 flex-1 space-y-2 overflow-y-auto px-3 pb-5" aria-label="Main navigation">
        {menuGroups.map(group=>{
          const items=group.items.map(name=>linksByName.get(name)).filter(Boolean);
          if(!items.length)return null;
          const isExpanded=expanded[group.title]!==false;
          return <section key={group.title}>
            <button type="button" aria-expanded={isExpanded} onClick={()=>toggleGroup(group.title)} className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-blue-200 hover:bg-blue-800">
              <span>{group.title}</span><ChevronDown size={16} className={`transition-transform duration-200 ${isExpanded?'rotate-180':''}`}/>
            </button>
            {isExpanded&&<div className="space-y-1">{items.map(([name,path,Icon])=><Link key={path} to={path} onClick={()=>setOpen(false)} className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-blue-100 hover:bg-blue-800 ${location.pathname===path?'bg-blue-800 text-white':''}`}><Icon size={18}/>{name}</Link>)}</div>}
          </section>;
        })}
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

function Modal({title,onClose,children,wide=false}) {
  return <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
    <div className={`card max-h-[90vh] w-full overflow-y-auto p-5 ${wide?'max-w-7xl':'max-w-2xl'}`}>
      <div className="mb-5 flex items-center justify-between"><h2 className="text-lg font-bold">{title}</h2><button onClick={onClose}><X /></button></div>
      {children}
    </div>
  </div>;
}

function formatDate(value) {
  if (!value) return '-';
  const text = String(value);
  const datePart = /^\d{4}-\d{2}-\d{2}/.test(text) ? text.slice(0,10) : text;
  const [year,month,day] = datePart.split('-').map(Number);
  if (!year || !month || !day) return text;
  return `${String(day).padStart(2,'0')}-${String(month).padStart(2,'0')}-${year}`;
}

function plainDateToLocalDate(value) {
  const match=String(value||'').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if(!match) return null;
  return new Date(Number(match[1]),Number(match[2])-1,Number(match[3]));
}

function formatDateDMY(value) {
  if(value instanceof Date) return localDateKey(value).split('-').reverse().join('-');
  const match=String(value||'').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if(!match) return String(value||'-');
  return `${match[3]}-${match[2]}-${match[1]}`;
}

function istTodayKey() {
  const ist=new Date(Date.now()+5.5*60*60*1000);
  const year=ist.getUTCFullYear();
  const month=String(ist.getUTCMonth()+1).padStart(2,'0');
  const day=String(ist.getUTCDate()).padStart(2,'0');
  return `${year}-${month}-${day}`;
}

function formatBlockDateTime(value) {
  const match=String(value||'').match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/);
  if(!match) return String(value||'-');
  const [,year,month,day,hour,minute]=match;
  const hourNumber=Number(hour);
  const period=hourNumber>=12?'PM':'AM';
  const displayHour=hourNumber%12||12;
  return `${day}-${month}-${year} ${String(displayHour).padStart(2,'0')}:${minute} ${period} IST`;
}

function toDateTimeLocal(value) {
  const match=String(value||'').match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/);
  return match?`${match[1]}-${match[2]}-${match[3]}T${match[4]}:${match[5]}`:'';
}

function toDatabaseDateTime(value) {
  return String(value||'').replace('T',' ');
}

function Field({field,value,onChange,options,disabledReadOnly}) {
  const [key,label,type,extra]=field;
  if (type==='select') return <div><label className="label">{label}</label><select className="input" value={value??''} onChange={e=>onChange(key,e.target.value)} required={extra?.includes('required')}>
    <option value="">Select</option>{(extra||'').split('|').filter(Boolean).map(v=><option key={v} value={v}>{v}</option>)}</select></div>;
  if (type==='staff'||type==='client'||type==='plan'||type==='contact') {
    const list = type==='staff'?options.staff:type==='client'?options.clients:type==='plan'?options.plans:options.contacts||[];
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
  const [options,setOptions]=useState({staff:[],clients:[],plans:[],contacts:[],services:[],rooms:[]});
  const [search,setSearch]=useState('');
  const [status,setStatus]=useState('');
  const [page,setPage]=useState(1);
  const [total,setTotal]=useState(0);
  const [modal,setModal]=useState(null);
  const [form,setForm]=useState({});
  const [error,setError]=useState('');
  const [scheduleEmployee,setScheduleEmployee]=useState(null);
  const navigate=useNavigate();
  const limit=10;
  const load=async()=>{
    const endpoint=module==='appointments'?'/api/appointments-list':`/api/${module}`;
    const {data}=await axios.get(endpoint,{params:{search,status,page,limit}});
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
    :module==='staff'? ['staff_code','name','email','designation','phone','role','status']
    :module==='enquiries'? ['enquiry_no','name','phone','subject','follow_up_date','status']
    :module==='rooms'? ['name','capacity','status']
    :module==='appointments'? ['appointment_no','client_name','staff_name','service_name','room_name','is_walk_in','appointment_date','start_time','status']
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
    <div className="table-wrap"><table><thead><tr>{first.map(k=><th key={k}>{k.replaceAll('_',' ')}</th>)}<th>Actions</th></tr></thead><tbody>
      {rows.map(row=><tr key={row.id}>{first.map(k=><td key={k}>{k==='is_primary'? (row[k]? 'Yes':'No') : String(row[k]??'-')}</td>)}
        <td><div className="flex gap-2">
          {module==='enquiries' && row.status!=='converted' && <button className="btn-secondary" onClick={()=>convert(row)}>Convert</button>}
          {module==='clients' && <button className="btn-secondary" onClick={()=>navigate(`/clients/${row.id}`)}><Eye size={15}/></button>}
          {module==='appointments' && row.status!== 'cancelled' && <button className="btn-secondary" onClick={()=>openEdit(row)}>Reschedule</button>}
          {module==='staff' && <button className="btn-secondary" title={`Schedule ${row.name}`} onClick={()=>setScheduleEmployee(row)}><Clock3 size={15}/></button>}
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
    {scheduleEmployee&&<Modal title={`Schedule - ${scheduleEmployee.name}`} onClose={()=>setScheduleEmployee(null)} wide>
      <StaffTimingPage staffFilterId={scheduleEmployee.id} embedded/>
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

function PublicBookingPage() {
  const [services,setServices]=useState([]);
  const [staff,setStaff]=useState([]);
  const [slots,setSlots]=useState([]);
  const [form,setForm]=useState({service_id:'',staff_id:'',date:'',time:'',name:'',phone:''});
  const [message,setMessage]=useState('');
  const [error,setError]=useState('');
  const [loading,setLoading]=useState(false);
  const loadSlots=()=>{
    if(!form.service_id||!form.date) return Promise.resolve();
    return axios.get('/api/public/slots',{params:{service_id:form.service_id,staff_id:form.staff_id||undefined,date:form.date}})
      .then(r=>setSlots(r.data))
      .catch(()=>setError('Unable to load slots'));
  };
  useEffect(()=>{axios.get('/api/public/services').then(r=>setServices(r.data)).catch(()=>setError('Unable to load services'));},[]);
  useEffect(()=>{
    setStaff([]);setSlots([]);setForm(v=>({...v,staff_id:'',time:''}));
    if(form.service_id) axios.get(`/api/public/services/${form.service_id}/staff`).then(r=>setStaff(r.data)).catch(()=>setError('Unable to load staff'));
  },[form.service_id]);
  useEffect(()=>{
    setSlots([]);setForm(v=>({...v,time:''}));
    if(form.service_id&&form.date) loadSlots();
  },[form.service_id,form.staff_id,form.date]);
  const change=(key,value)=>setForm(v=>({...v,[key]:value}));
  const submit=async(e)=>{
    e.preventDefault();
    setError('');setMessage('');
    setLoading(true);
    try {
      const {data}=await axios.post('/api/public/bookings',form);
      setMessage(data.whatsapp?.status==='sent'
        ? `${data.message}. WhatsApp confirmation sent.`
        : `${data.message}. ${data.whatsapp?.message||'WhatsApp confirmation was not sent.'}`);
      setForm(v=>({...v,time:''}));
      await loadSlots();
    } catch(err){setError(err.response?.data?.message||'Unable to complete booking');}
    finally{setLoading(false);}
  };
  return <div className="min-h-screen bg-light p-4 md:p-8">
    <div className="mx-auto max-w-2xl">
      <div className="card p-5 md:p-8">
        <h1 className="mb-2 text-2xl font-bold text-sidebar">Online Booking</h1>
        <p className="mb-6 text-sm text-slate-600">Choose a service and an available time.</p>
        {message&&<div className="mb-4 rounded-lg bg-green-50 p-3 text-sm text-green-700">{message}</div>}
        {error&&<div className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</div>}
        <form onSubmit={submit} className="space-y-4">
          <div><label className="label">Service</label><select className="input" value={form.service_id} onChange={e=>change('service_id',e.target.value)} required><option value="">Select service</option>{services.map(x=><option key={x.id} value={x.id}>{x.name} · {x.duration_minutes} min · ₹{Number(x.price).toLocaleString()}</option>)}</select></div>
          <div><label className="label">Staff (optional)</label><select className="input" value={form.staff_id} onChange={e=>change('staff_id',e.target.value)}><option value="">Any available staff</option>{staff.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></div>
          <div><label className="label">Date</label><input className="input" type="date" min={istTodayKey()} value={form.date} onChange={e=>change('date',e.target.value)} required/></div>
          {form.date&&form.service_id&&<div><label className="label">Available 1-hour slots</label><div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{slots.map(slot=><button type="button" key={slot.time} onClick={()=>change('time',slot.time)} className={form.time===slot.time?'btn-primary':'btn-secondary'}><span>{slot.time}</span><small className="ml-1">({slot.remaining} left)</small></button>)}</div>{!slots.length&&<p className="text-sm text-slate-500">No available slots for this date.</p>}</div>}
          <div className="grid gap-4 sm:grid-cols-2"><div><label className="label">Name</label><input className="input" value={form.name} onChange={e=>change('name',e.target.value)} required/></div><div><label className="label">Phone</label><input className="input" type="tel" value={form.phone} onChange={e=>change('phone',e.target.value)} required/></div></div>
          <button type="submit" className="btn-primary w-full" disabled={loading||!form.time}>{loading?'Booking...':'Book appointment'}</button>
        </form>
      </div>
    </div>
  </div>;
}

function localDateKey(date) {
  const year=date.getFullYear();
  const month=String(date.getMonth()+1).padStart(2,'0');
  const day=String(date.getDate()).padStart(2,'0');
  return `${year}-${month}-${day}`;
}

function CalendarPage() {
  const [view,setView]=useState('Week');
  const [anchor,setAnchor]=useState(()=>new Date());
  const [appointments,setAppointments]=useState([]);
  const [error,setError]=useState('');
  const startOfWeek=date=>{
    const result=new Date(date);
    result.setDate(date.getDate()-date.getDay());
    result.setHours(0,0,0,0);
    return result;
  };
  const range=()=>{
    const start=new Date(anchor);
    const end=new Date(anchor);
    if(view==='Day') {
      start.setHours(0,0,0,0);end.setHours(0,0,0,0);
    } else if(view==='Week') {
      const weekStart=startOfWeek(anchor);
      start.setTime(weekStart.getTime());
      end.setTime(weekStart.getTime());
      end.setDate(end.getDate()+6);
    } else {
      start.setDate(1);start.setHours(0,0,0,0);
      end.setMonth(start.getMonth()+1,0);end.setHours(0,0,0,0);
    }
    return {start,end};
  };
  const load=async()=>{
    const {start,end}=range();
    try {
      const {data}=await axios.get('/api/calendar',{params:{start:localDateKey(start),end:localDateKey(end)}});
      setAppointments(data);setError('');
    } catch(err){setError(err.response?.data?.message||'Unable to load calendar');}
  };
  useEffect(()=>{load();},[view,anchor]);
  const move=direction=>{
    const next=new Date(anchor);
    if(view==='Day') next.setDate(next.getDate()+direction);
    else if(view==='Week') next.setDate(next.getDate()+direction*7);
    else next.setMonth(next.getMonth()+direction);
    setAnchor(next);
  };
  const {start,end}=range();
  const days=[];
  if(view==='Day') days.push(new Date(start));
  else if(view==='Week') {
    for(let i=0;i<7;i++){const day=new Date(start);day.setDate(start.getDate()+i);days.push(day);}
  } else {
    const cursor=new Date(start);
    cursor.setDate(1);
    const gridStart=startOfWeek(cursor);
    const gridEnd=new Date(end);
    gridEnd.setDate(end.getDate()+6-gridEnd.getDay());
    for(const day=new Date(gridStart);day<=gridEnd;day.setDate(day.getDate()+1)) days.push(new Date(day));
  }
  const itemsForDay=day=>appointments.filter(item=>String(item.appointment_date).slice(0,10)===localDateKey(day));
  return <div>
    <div className="mb-5 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
      <h1 className="text-2xl font-bold">Calendar</h1>
      <div className="flex flex-wrap gap-2">
        {['Day','Week','Month'].map(item=><button key={item} className={view===item?'btn-primary':'btn-secondary'} onClick={()=>setView(item)}>{item}</button>)}
        <button className="btn-secondary" onClick={()=>move(-1)}><ChevronLeft size={16}/></button>
        <button className="btn-secondary" onClick={()=>setAnchor(new Date())}>Today</button>
        <button className="btn-secondary" onClick={()=>move(1)}><ChevronRight size={16}/></button>
      </div>
    </div>
    {error&&<div className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</div>}
    <div className="card p-4">
      <h2 className="mb-4 font-bold">{formatDate(localDateKey(start))} – {formatDate(localDateKey(end))}</h2>
      {view==='Day'?<div className="space-y-2">{itemsForDay(start).map(item=><CalendarItem key={item.id} item={item}/>)}</div>:
        <div className={view==='Month'?'grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7':'grid gap-2 md:grid-cols-7'}>
          {days.map(day=>{
            const items=itemsForDay(day);
            return <div key={localDateKey(day)} className="min-h-32 rounded-lg border border-slate-200 p-2">
              <div className="mb-2 text-xs font-semibold text-slate-600">{day.toLocaleDateString(undefined,{weekday:'short'})} {day.getDate()}</div>
              <div className="space-y-1">{items.map(item=><CalendarItem key={item.id} item={item} compact/>)}</div>
            </div>;
          })}
        </div>}
    </div>
  </div>;
}

function CalendarItem({item,compact=false}) {
  return <div className={`rounded-md border-l-4 border-primary bg-blue-50 p-2 ${compact?'text-xs':'text-sm'}`}>
    <b>{item.start_time}</b> {item.client_name||'Client'}
    <div className="truncate text-slate-600">{item.service_name||item.purpose||item.appointment_no} · {item.staff_name||'No staff'}</div>
  </div>;
}

function ServicesPage() {
  const [rows,setRows]=useState([]);
  const [staff,setStaff]=useState([]);
  const [search,setSearch]=useState('');
  const [status,setStatus]=useState('');
  const [page,setPage]=useState(1);
  const [total,setTotal]=useState(0);
  const [modal,setModal]=useState(false);
  const [form,setForm]=useState({});
  const [error,setError]=useState('');
  const limit=10;
  const load=async()=>{
    const {data}=await axios.get('/api/services',{params:{search,status,page,limit}});
    setRows(data.data||[]); setTotal(data.total||0);
  };
  useEffect(()=>{load();},[page,status]);
  useEffect(()=>{axios.get('/api/options').then(r=>setStaff(r.data.staff||[])).catch(()=>{});},[]);
  const openAdd=()=>{setForm({duration_minutes:'',price:'',status:'active',staff_ids:[]});setError('');setModal(true);};
  const openEdit=async row=>{
    setError('');
    const {data}=await axios.get(`/api/services/${row.id}/staff`);
    setForm({...row,staff_ids:data.staff_ids||[]});setModal(true);
  };
  const save=async(e)=>{
    e.preventDefault();
    try {
      if(form.id) await axios.put(`/api/services/${form.id}`,form);
      else await axios.post('/api/services',form);
      setModal(false);load();
    } catch(err){setError(err.response?.data?.message||'Save failed');}
  };
  const remove=async row=>{
    if(!window.confirm(`Delete ${row.name}?`)) return;
    await axios.delete(`/api/services/${row.id}`);load();
  };
  const toggleStaff=id=>{
    setForm(v=>({...v,staff_ids:(v.staff_ids||[]).includes(id)?v.staff_ids.filter(x=>x!==id):[...(v.staff_ids||[]),id]}));
  };
  return <div>
    <div className="mb-5 flex items-center justify-between"><h1 className="text-2xl font-bold">Services</h1><button className="btn-primary" onClick={openAdd}><Plus size={16} className="mr-1"/>Add Service</button></div>
    <div className="card mb-4 flex flex-col gap-3 p-4 md:flex-row">
      <div className="relative flex-1"><Search className="absolute left-3 top-2.5 text-slate-400" size={18}/><input className="input pl-9" placeholder="Search..." value={search} onChange={e=>setSearch(e.target.value)} onKeyDown={e=>e.key==='Enter'&&load()}/></div>
      <select className="input md:w-48" value={status} onChange={e=>{setStatus(e.target.value);setPage(1)}}><option value="">All statuses</option><option value="active">active</option><option value="inactive">inactive</option></select>
    </div>
    <div className="table-wrap"><table><thead><tr><th>Name</th><th>Duration</th><th>Price</th><th>Status</th><th>Actions</th></tr></thead><tbody>
      {rows.map(row=><tr key={row.id}><td>{row.name}</td><td>{row.duration_minutes} min</td><td>₹{Number(row.price).toLocaleString()}</td><td>{row.status}</td><td><div className="flex gap-2"><button className="btn-secondary" onClick={()=>openEdit(row)}><Pencil size={15}/></button><button className="btn-secondary text-red-600" onClick={()=>remove(row)}><Trash2 size={15}/></button></div></td></tr>)}
      {!rows.length&&<tr><td colSpan="5" className="py-8 text-center text-slate-500">No records found</td></tr>}
    </tbody></table></div>
    <div className="mt-4 flex items-center justify-end gap-2"><button className="btn-secondary" disabled={page===1} onClick={()=>setPage(p=>p-1)}><ChevronLeft size={16}/></button><span className="text-sm">Page {page} of {Math.max(1,Math.ceil(total/limit))}</span><button className="btn-secondary" disabled={page*limit>=total} onClick={()=>setPage(p=>p+1)}><ChevronRight size={16}/></button></div>
    {modal&&<Modal title={form.id?'Edit Service':'Add Service'} onClose={()=>setModal(false)}>
      {error&&<div className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</div>}
      <form onSubmit={save} className="grid gap-4 md:grid-cols-2">
        <div><label className="label">Name</label><input className="input" value={form.name||''} onChange={e=>setForm({...form,name:e.target.value})} required/></div>
        <div><label className="label">Duration (minutes)</label><input className="input" type="number" min="1" value={form.duration_minutes||''} onChange={e=>setForm({...form,duration_minutes:e.target.value})} required/></div>
        <div><label className="label">Price</label><input className="input" type="number" min="0" step="0.01" value={form.price||''} onChange={e=>setForm({...form,price:e.target.value})} required/></div>
        <div><label className="label">Status</label><select className="input" value={form.status||'active'} onChange={e=>setForm({...form,status:e.target.value})}><option value="active">active</option><option value="inactive">inactive</option></select></div>
        <div className="md:col-span-2"><label className="label">Staff</label><div className="grid gap-2 rounded-lg border border-slate-300 p-3 sm:grid-cols-2">{staff.map(person=><label key={person.id} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={(form.staff_ids||[]).includes(person.id)} onChange={()=>toggleStaff(person.id)}/>{person.name}</label>)}</div></div>
        <div className="md:col-span-2 flex justify-end gap-2"><button type="button" className="btn-secondary" onClick={()=>setModal(false)}>Cancel</button><button type="submit" className="btn-primary">Save</button></div>
      </form>
    </Modal>}
  </div>;
}

function StaffTimingView({staff,staffFilterId=null}) {
  const [weekAnchor,setWeekAnchor]=useState(()=>new Date());
  const [weeklyAvailability,setWeeklyAvailability]=useState([]);
  const [weeklyBlocks,setWeeklyBlocks]=useState([]);
  const [error,setError]=useState('');
  const weekStart=()=>{
    const date=new Date(weekAnchor);
    date.setHours(0,0,0,0);
    const day=date.getDay();
    date.setDate(date.getDate()-((day+6)%7));
    return date;
  };
  const weekDates=Array.from({length:7},(_,i)=>{
    const date=weekStart();
    date.setDate(date.getDate()+i);
    return date;
  });
  useEffect(()=>{
    const start=weekDates[0];
    const end=weekDates[6];
    axios.get('/api/staff-timing-week',{params:{start:localDateKey(start),end:localDateKey(end)}})
      .then(({data})=>{setWeeklyAvailability(data.availability||[]);setWeeklyBlocks(data.blocks||[]);setError('');})
      .catch(err=>setError(err.response?.data?.message||'Unable to load weekly timing'));
  },[weekAnchor]);
  const moveWeek=offset=>{
    const date=new Date(weekAnchor);
    date.setDate(date.getDate()+offset*7);
    setWeekAnchor(date);
  };
  const timeText=value=>String(value||'').slice(0,5);
  const formatBlockDate=value=>{
    const match=String(value||'').match(/[ T](\d{2}):(\d{2})/);
    return match?`${match[1]}:${match[2]}`:'';
  };
  const blocksFor=(staffId,date)=>{
    const dayKey=localDateKey(date);
    return weeklyBlocks.filter(block=>{
      const blockDate=String(block.from_datetime||'').slice(0,10);
      const blockEndDate=String(block.to_datetime||'').slice(0,10);
      return String(block.staff_id)===String(staffId)&&(blockDate<=dayKey&&blockEndDate>=dayKey);
    }).map(block=>({
      from:formatBlockDate(block.from_datetime),
      to:formatBlockDate(block.to_datetime),
      reason:block.reason,
      full:formatBlockDate(block.from_datetime)==='00:00'&&formatBlockDate(block.to_datetime)==='23:59'
    }));
  };
  const weeklyDayNames=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
  const visibleStaff=staffFilterId?staff.filter(person=>String(person.id)===String(staffFilterId)):staff;
  return <>
    <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
      <button className="btn-secondary" onClick={()=>moveWeek(-1)}><ChevronLeft size={16}/> Previous week</button>
      <b>{formatDateDMY(weekDates[0])} – {formatDateDMY(weekDates[6])}</b>
      <button className="btn-secondary" onClick={()=>moveWeek(1)}>Next week <ChevronRight size={16}/></button>
    </div>
    {error&&<div className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</div>}
    <div className="table-wrap"><table><thead><tr><th>Staff</th>{weekDates.map((date,i)=><th key={i}>{weeklyDayNames[i]}<br/>{formatDateDMY(date)}</th>)}</tr></thead><tbody>
      {visibleStaff.map(person=>{
        const weekly=weeklyAvailability.filter(item=>String(item.staff_id)===String(person.id));
        return <tr key={person.id}><td>{person.name}</td>{weekDates.map((date,i)=>{
          const entries=weekly.filter(item=>Number(item.day_of_week)===date.getDay());
          const blocks=blocksFor(person.id,date);
          const fullLeave=blocks.some(block=>block.full);
          return <td key={i}>{entries.length?<>
            {fullLeave?<b>Leave</b>:entries.map((entry,j)=><div key={j}><b>{timeText(entry.start_time)}-{timeText(entry.end_time)}</b></div>)}
            {blocks.filter(block=>!block.full).map((block,j)=><div key={j} className="text-xs text-slate-500">Block {block.from}-{block.to}{block.reason?` · ${block.reason}`:''}</div>)}
          </>:<span className="text-slate-500">Off</span>}</td>;
        })}</tr>;
      })}
    </tbody></table></div>
  </>;
}

function StaffTimingPage({staffFilterId=null,embedded=false}) {
  const [section,setSection]=useState('availability');
  const [rows,setRows]=useState([]);
  const [staff,setStaff]=useState([]);
  const [search,setSearch]=useState('');
  const [page,setPage]=useState(1);
  const [total,setTotal]=useState(0);
  const [modal,setModal]=useState(false);
  const [form,setForm]=useState({});
  const [error,setError]=useState('');
  const limit=10;
  const load=async()=>{
    if(section==='weekly') return;
    const {data}=await axios.get(`/api/${section==='availability'?'staff_availability':'staff_blocks'}`,{params:{search,page,limit,staff_id:staffFilterId||undefined}});
    setRows(data.data||[]);setTotal(data.total||0);
  };
  useEffect(()=>{setPage(1);setSearch('');load();},[section]);
  useEffect(()=>{load();},[page]);
  useEffect(()=>{axios.get('/api/options').then(r=>setStaff(r.data.staff||[])).catch(()=>{});},[]);
  const openAdd=()=>{setForm(section==='availability'?{staff_id:staffFilterId||'',day_of_week:'',start_time:'',end_time:''}:{staff_id:staffFilterId||'',from_datetime:'',to_datetime:'',reason:''});setError('');setModal(true);};
  const openEdit=row=>{setForm({
    ...row,
    ...(section==='blocks'?{
      from_datetime:toDateTimeLocal(row.from_datetime),
      to_datetime:toDateTimeLocal(row.to_datetime)
    }:{})
  });setError('');setModal(true);};
  const save=async(e)=>{
    e.preventDefault();
    try {
      const path=`/api/${section==='availability'?'staff_availability':'staff_blocks'}`;
      const payload={...form};
      if(section==='blocks') {
        payload.from_datetime=toDatabaseDateTime(payload.from_datetime);
        payload.to_datetime=toDatabaseDateTime(payload.to_datetime);
      }
      if(form.id) await axios.put(`${path}/${form.id}`,payload);
      else await axios.post(path,payload);
      setModal(false);load();
    } catch(err){setError(err.response?.data?.message||'Save failed');}
  };
  const remove=async row=>{
    if(!window.confirm('Delete this timing record?')) return;
    const path=`/api/${section==='availability'?'staff_availability':'staff_blocks'}`;
    await axios.delete(`${path}/${row.id}`);load();
  };
  const change=(key,value)=>setForm(v=>({...v,[key]:value}));
  const staffName=id=>staff.find(x=>String(x.id)===String(id))?.name||id;
  const dayNames=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
  return <div>
    {!embedded&&<div className="mb-5 flex items-center justify-between"><h1 className="text-2xl font-bold">Staff Timing</h1>{section!=='weekly'&&<button className="btn-primary" onClick={openAdd}><Plus size={16} className="mr-1"/>Add {section==='availability'?'Working Hours':'Blocked Time'}</button>}</div>}
    {embedded&&section!=='weekly'&&<div className="mb-4 flex justify-end"><button className="btn-primary" onClick={openAdd}><Plus size={16} className="mr-1"/>Add {section==='availability'?'Working Hours':'Leave and Blocked Time'}</button></div>}
    <div className="mb-4 flex flex-wrap gap-2">
      <button className={section==='availability'?'btn-primary':'btn-secondary'} onClick={()=>setSection('availability')}>Working Hours</button>
      <button className={section==='blocks'?'btn-primary':'btn-secondary'} onClick={()=>setSection('blocks')}>Leave and Blocked Time</button>
      <button className={section==='weekly'?'btn-primary':'btn-secondary'} onClick={()=>setSection('weekly')}>Weekly View</button>
    </div>
    {section==='weekly'?<StaffTimingView staff={staff} staffFilterId={staffFilterId}/>:<>
    <div className="card mb-4 p-4"><div className="relative"><Search className="absolute left-3 top-2.5 text-slate-400" size={18}/><input className="input pl-9" placeholder="Search..." value={search} onChange={e=>setSearch(e.target.value)} onKeyDown={e=>e.key==='Enter'&&load()}/></div></div>
    <div className="table-wrap"><table><thead><tr>{section==='availability'?<><th>Staff</th><th>Day</th><th>Start</th><th>End</th></>:<><th>Staff</th><th>From</th><th>To</th><th>Reason</th></>}<th>Actions</th></tr></thead><tbody>
      {rows.map(row=><tr key={row.id}>{section==='availability'?<><td>{staffName(row.staff_id)}</td><td>{dayNames[row.day_of_week]}</td><td>{row.start_time}</td><td>{row.end_time}</td></>:<><td>{staffName(row.staff_id)}</td><td>{formatBlockDateTime(row.from_datetime)}</td><td>{formatBlockDateTime(row.to_datetime)}</td><td>{row.reason||'-'}</td></>}<td><div className="flex gap-2"><button className="btn-secondary" onClick={()=>openEdit(row)}><Pencil size={15}/></button><button className="btn-secondary text-red-600" onClick={()=>remove(row)}><Trash2 size={15}/></button></div></td></tr>)}
      {!rows.length&&<tr><td colSpan="5" className="py-8 text-center text-slate-500">No records found</td></tr>}
    </tbody></table></div>
    <div className="mt-4 flex items-center justify-end gap-2"><button className="btn-secondary" disabled={page===1} onClick={()=>setPage(p=>p-1)}><ChevronLeft size={16}/></button><span className="text-sm">Page {page} of {Math.max(1,Math.ceil(total/limit))}</span><button className="btn-secondary" disabled={page*limit>=total} onClick={()=>setPage(p=>p+1)}><ChevronRight size={16}/></button></div>
    {modal&&<Modal title={`${form.id?'Edit':'Add'} ${section==='availability'?'Working Hours':'Blocked Time'}`} onClose={()=>setModal(false)}>
      {error&&<div className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</div>}
      <form onSubmit={save} className="grid gap-4 md:grid-cols-2">
        <div><label className="label">Staff</label>{staffFilterId?<input className="input bg-slate-100" value={staffName(staffFilterId)} readOnly/>:<select className="input" value={form.staff_id||''} onChange={e=>change('staff_id',e.target.value)} required><option value="">Select</option>{staff.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select>}</div>
        {section==='availability'?<>
          <div><label className="label">Day</label><select className="input" value={form.day_of_week??''} onChange={e=>change('day_of_week',e.target.value)} required><option value="">Select</option>{dayNames.map((day,i)=><option key={day} value={i}>{day}</option>)}</select></div>
          <div><label className="label">Start Time</label><input className="input" type="time" value={form.start_time||''} onChange={e=>change('start_time',e.target.value)} required/></div>
          <div><label className="label">End Time</label><input className="input" type="time" value={form.end_time||''} onChange={e=>change('end_time',e.target.value)} required/></div>
        </>:<>
          <div><label className="label">From</label><input className="input" type="datetime-local" value={form.from_datetime||''} onChange={e=>change('from_datetime',e.target.value)} required/></div>
          <div><label className="label">To</label><input className="input" type="datetime-local" value={form.to_datetime||''} onChange={e=>change('to_datetime',e.target.value)} required/></div>
          <div className="md:col-span-2"><label className="label">Reason</label><input className="input" value={form.reason||''} onChange={e=>change('reason',e.target.value)}/></div>
        </>}
        <div className="md:col-span-2 flex justify-end gap-2"><button type="button" className="btn-secondary" onClick={()=>setModal(false)}>Cancel</button><button type="submit" className="btn-primary">Save</button></div>
      </form>
    </Modal>}
    </>}
  </div>;
}

export default function App() {
  const [token,setToken]=useState(()=>localStorage.getItem('crm_token'));
  useEffect(()=>{
    const syncAuth=()=>setToken(localStorage.getItem('crm_token'));
    window.addEventListener(AUTH_CHANGE_EVENT,syncAuth);
    return ()=>window.removeEventListener(AUTH_CHANGE_EVENT,syncAuth);
  },[]);
  if(window.location.pathname==='/'||window.location.pathname==='') return <Navigate to="/login" replace />;
  if(window.location.pathname==='/book') return <PublicBookingPage />;
  if(window.location.pathname==='/login') return <Routes><Route path="/login" element={<Login/>}/></Routes>;
  if(!token&&window.location.pathname!=='/login') return <Navigate to="/login" replace />;
  return <Routes>
    <Route path="/login" element={<Login/>}/>
    <Route path="/*" element={<Layout>
      <Routes>
        <Route path="/" element={<Navigate to="/dashboard"/>}/>
        <Route path="/dashboard" element={<Dashboard/>}/>
        {['enquiries','clients','contacts','appointments','bookings','orders','memberships','staff'].map(module=><Route key={module} path={`/${module}`} element={<>{module==='memberships'&&<MembershipPlans/>}<ModulePage module={module}/></>}/>)}
        <Route path="/services" element={<ServicesPage/>}/>
        <Route path="/rooms" element={<ModulePage module="rooms"/>}/>
        <Route path="/staff-timing" element={<StaffTimingPage/>}/>
        <Route path="/pos" element={<PosPage/>}/>
        <Route path="/pos-control" element={<PosControlPage/>}/>
        <Route path="/purchase-orders" element={<ProcurementPage initialTab="Purchase Orders"/>}/>
        <Route path="/supplier-payments" element={<ProcurementPage initialTab="Supplier Payments"/>}/>
        <Route path="/inventory" element={<InventoryPage/>}/>
        <Route path="/clients/:id" element={<ClientView/>}/>
      </Routes>
    </Layout>}/>
  </Routes>;
}
