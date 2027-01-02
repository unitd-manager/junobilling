import { useEffect, useMemo, useRef, useState } from 'react';
import axios from 'axios';

function parseCsvRow(line) {
  const result=[];let value='',quoted=false;
  for(let i=0;i<line.length;i++) {
    const char=line[i];
    if(char==='"'&&line[i+1]==='"'&&quoted){value+='"';i++;}
    else if(char==='"') quoted=!quoted;
    else if(char===','&&!quoted){result.push(value.trim());value='';}
    else value+=char;
  }
  result.push(value.trim());return result;
}

function parseInventoryCsv(text) {
  const lines=text.replace(/^\uFEFF/,'').split(/\r?\n/).filter(line=>line.trim());
  if(lines.length<2) throw new Error('The CSV needs a header row and at least one product.');
  const headers=parseCsvRow(lines[0]).map(value=>value.toLowerCase().replace(/[ _]/g,''));
  const index=label=>headers.indexOf(label.toLowerCase().replace(/[ _]/g,''));
  const code=index('ProductCode'),name=index('ProductName'),price=index('Price'),stock=index('Stock');
  if([code,name,price,stock].some(value=>value<0)) throw new Error('Required columns are ProductCode, ProductName, Price and Stock.');
  const get=(row,label)=>{const at=index(label);return at<0?'':row[at]||'';};
  return lines.slice(1).map(line=>{const row=parseCsvRow(line);return {ProductCode:row[code],ProductName:row[name],Price:row[price],Stock:row[stock],Unit:get(row,'Unit')||'pcs',Category:get(row,'Category'),Description:get(row,'Description')};});
}

export default function InventoryPage() {
  const [items,setItems]=useState([]), [search,setSearch]=useState(''), [error,setError]=useState(''), [notice,setNotice]=useState('');
  const [page,setPage]=useState(1), pageSize=25;
  const [adjust,setAdjust]=useState(null), [history,setHistory]=useState(null), [target,setTarget]=useState(''), [reason,setReason]=useState(''), [busy,setBusy]=useState(false);
  const fileInput=useRef(null);
  const load=async()=>{try{const {data}=await axios.get('/api/inventory');setItems(data);setError('');}catch(e){setError(e.response?.data?.message||'Unable to load inventory');}};
  useEffect(()=>{load();},[]);
  const filtered=useMemo(()=>items.filter(item=>[item.inventory_code,item.product_name,item.product_type,item.item_code,item.unit].some(value=>String(value||'').toLowerCase().includes(search.toLowerCase()))),[items,search]);
  const pageCount=Math.max(1,Math.ceil(filtered.length/pageSize));
  const currentPage=Math.min(page,pageCount);
  const visibleItems=filtered.slice((currentPage-1)*pageSize,currentPage*pageSize);
  const openAdjust=item=>{setAdjust(item);setTarget(String(item.stock));setReason('');setError('');};
  const saveStock=async e=>{e.preventDefault();if(!adjust)return;setBusy(true);setError('');try{await axios.put(`/api/inventory/${adjust.inventory_id}/stock`,{stock:Number(target),reason});setAdjust(null);await load();}catch(err){setError(err.response?.data?.message||'Unable to adjust stock');}finally{setBusy(false);}};
  const openHistory=async item=>{setError('');try{const {data}=await axios.get(`/api/inventory/${item.inventory_id}/history`);setHistory({item,rows:data});}catch(e){setError(e.response?.data?.message||'Unable to load stock history');}};
  const importCsv=async event=>{const file=event.target.files?.[0];if(!file)return;setError('');setNotice('');try{const items=parseInventoryCsv(await file.text());const {data}=await axios.post('/api/inventory/import',{items});setNotice(`Import complete · ${data.added} added · ${data.updated} updated`);await load();}catch(e){setError(e.response?.data?.message||e.message||'Unable to import inventory CSV');}finally{event.target.value='';}};
  const downloadSample=()=>{const csv='ProductCode,ProductName,Description,Price,Unit,Category,Stock\nSH-001,Shampoo,Daily shampoo,100,bottle,Hair care,12\n';const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));const link=document.createElement('a');link.href=url;link.download='Inventory-Sample.csv';link.click();URL.revokeObjectURL(url);};
  return <div>
    <div className="mb-5"><h1 className="text-2xl font-bold">Inventory</h1><p className="text-slate-500">Product stock, adjustments and stock history</p></div>
    {error&&!adjust&&!history&&<div className="mb-4 rounded-lg bg-red-50 p-3 text-red-700">{error}</div>}{notice&&<div className="mb-4 rounded-lg bg-emerald-50 p-3 text-emerald-700">{notice}</div>}
    <section className="card mb-4 flex flex-wrap items-center justify-between gap-3 p-4"><div><h2 className="font-semibold">Inventory list</h2><p className="text-sm text-slate-500">{filtered.length} product{filtered.length===1?'':'s'}</p></div><div className="flex flex-wrap gap-2"><input ref={fileInput} type="file" accept=".csv,text/csv" className="hidden" onChange={importCsv}/><button className="btn-primary" onClick={()=>fileInput.current?.click()}>Import CSV</button><button className="btn-secondary" onClick={downloadSample}>Sample CSV</button><input className="input max-w-xs" placeholder="Search code, product, type or unit" value={search} onChange={e=>{setSearch(e.target.value);setPage(1);}}/></div></section>
    <div className="table-wrap"><table><thead><tr><th>#</th><th>Inventory Code</th><th>Name</th><th>Product Type</th><th>Item Code</th><th>UOM</th><th>Stock</th><th>Adjust Stock</th><th>History</th><th>MOL</th></tr></thead><tbody>
      {visibleItems.map((item,index)=>{const low=Number(item.stock)<=Number(item.minimum_order_level);return <tr key={item.inventory_id}><td>{(currentPage-1)*pageSize+index+1}</td><td>{item.inventory_code}</td><td className="font-medium">{item.product_name}</td><td>{item.product_type}</td><td>{item.item_code||'—'}</td><td>{item.unit||'pcs'}</td><td><span className={low?'font-semibold text-amber-700':''}>{item.stock}</span>{low&&<span className="ml-2 rounded bg-amber-50 px-2 py-1 text-xs text-amber-700">Low</span>}</td><td><button className="btn-secondary" onClick={()=>openAdjust(item)}>Adjust stock</button></td><td><button className="btn-secondary" onClick={()=>openHistory(item)}>View</button></td><td>{item.minimum_order_level}</td></tr>;})}
      {!filtered.length&&<tr><td colSpan="10" className="py-8 text-center text-slate-500">No inventory products found. Add a product in POS Catalog to get started.</td></tr>}
    </tbody></table></div>
    {filtered.length>0&&<div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-sm text-slate-600"><span>Showing {(currentPage-1)*pageSize+1}–{Math.min(currentPage*pageSize,filtered.length)} of {filtered.length} products</span><div className="flex items-center gap-2"><button className="btn-secondary" disabled={currentPage===1} onClick={()=>setPage(currentPage-1)}>Previous</button><span>Page {currentPage} of {pageCount}</span><button className="btn-secondary" disabled={currentPage===pageCount} onClick={()=>setPage(currentPage+1)}>Next</button></div></div>}
    {adjust&&<div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"><form onSubmit={saveStock} className="card w-full max-w-lg space-y-4 p-5"><div className="flex items-center justify-between"><h2 className="text-lg font-semibold">Adjust stock · {adjust.product_name}</h2><button type="button" className="btn-secondary" onClick={()=>setAdjust(null)}>Close</button></div><p className="text-sm text-slate-600">Current stock <b>{adjust.stock} {adjust.unit||'pcs'}</b></p><div><label className="label">New stock quantity</label><input className="input" type="number" min="0" step="1" required value={target} onChange={e=>setTarget(e.target.value)}/></div><div><label className="label">Reason</label><input className="input" maxLength="250" placeholder="Stock count, damaged goods, correction" value={reason} onChange={e=>setReason(e.target.value)}/></div><p className="text-sm">Adjustment <b>{Number(target||0)-Number(adjust.stock)>=0?'+':''}{Number(target||0)-Number(adjust.stock)} {adjust.unit||'pcs'}</b></p>{error&&<p className="text-sm text-red-700">{error}</p>}<div className="flex justify-end gap-2"><button type="button" className="btn-secondary" onClick={()=>setAdjust(null)}>Cancel</button><button className="btn-primary" disabled={busy}>{busy?'Saving…':'Save adjustment'}</button></div></form></div>}
    {history&&<div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"><section className="card max-h-[85vh] w-full max-w-3xl overflow-y-auto p-5"><div className="mb-4 flex items-center justify-between"><div><h2 className="text-lg font-semibold">Stock adjustment history</h2><p className="text-sm text-slate-500">{history.item.inventory_code} · {history.item.product_name}</p></div><button className="btn-secondary" onClick={()=>setHistory(null)}>Close</button></div><div className="table-wrap"><table><thead><tr><th>Date</th><th>Previous stock</th><th>Adjustment</th><th>New stock</th><th>Reason</th><th>Updated by</th></tr></thead><tbody>{history.rows.map(row=><tr key={row.id}><td>{String(row.created_at).replace('T',' ').slice(0,19)}</td><td>{row.previous_stock}</td><td>{Number(row.adjustment)>0?'+':''}{row.adjustment}</td><td>{row.new_stock}</td><td>{row.reason||'—'}</td><td>{row.staff_name||'—'}</td></tr>)}{!history.rows.length&&<tr><td colSpan="6" className="py-6 text-center text-slate-500">No stock adjustments recorded.</td></tr>}</tbody></table></div>{error&&<p className="mt-3 text-sm text-red-700">{error}</p>}</section></div>}
  </div>;
}
