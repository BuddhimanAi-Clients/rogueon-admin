import { Img } from '../components/Img'
import { useState } from 'react'
import { ArrowRight, Boxes, CircleDollarSign, ClipboardList, Gift, HandCoins, Percent, ScanLine, Trophy, Truck, Warehouse, Undo2 } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useLive } from '../lib/live'
import type { CourierCashSummary, DashboardSales, LowStockVariant, StockValue } from '../types/admin'

const money=new Intl.NumberFormat('en-NP',{style:'currency',currency:'NPR',maximumFractionDigits:0})
/** How people in Nepal say a big amount: 10 lakh, 1.2 crore. */
function spoken(value:number){
  const short=(n:number)=>n.toFixed(n>=100?0:n>=10?1:2).replace(/\.?0+$/,'')
  if(value>=1e7)return `${short(value/1e7)} crore`
  if(value>=1e5)return `${short(value/1e5)} lakh`
  if(value>=1e3)return `${short(value/1e3)} thousand`
  return ''
}
const plural=(n:number,word:string)=>`${n.toLocaleString('en-IN')} ${word}${n===1?'':'s'}`

export function DashboardPage(){
  const[range,setRange]=useState('today'); const[from,setFrom]=useState(''); const[to,setTo]=useState('')
  const query=from&&to?`from=${from}&to=${to}`:`range=${range}`
  const sales=useLive<DashboardSales>(['dashboard-sales',query],`/api/v1/admin/dashboards/sales?${query}`)
  // Not loaded yet is not the same as nothing sold: never show a 0 the server did not send.
  const rs=(value?:number)=>value===undefined?'—':money.format(value)
  const count=(value:number|undefined,label:string)=>value===undefined?sales.isError?'Could not load. Trying again…':'Loading…':`${value} ${label}`
  const worth=useLive<StockValue>(['stock-value'],'/api/v1/admin/dashboards/stock-value')
  // An older server has no such route; the card then stays hidden.
  const cash=useLive<CourierCashSummary>(['courier-cash','summary'],'/api/v1/admin/courier-cash/summary').data
  const pr=sales.data?.prGiveaways; const discounts=sales.data?.discounts
  const stock=useLive<{threshold:number;count:number;data:LowStockVariant[]}>(['low-stock',10],'/api/v1/admin/dashboards/low-stock?threshold=10')
  return <main className="admin-page dashboard-page">
    <header className="admin-page-head"><div><p>UNIVERSAL SALES</p><h1>SALES OVERVIEW</h1><span>Overall, online and POS performance in one place.</span></div><div className="dashboard-filters"><div className="range-switch">{['today','week','month','year'].map(item=><button className={!from&&range===item?'active':''} onClick={()=>{setRange(item);setFrom('');setTo('')}} key={item}>{item}</button>)}</div><div><input aria-label="From date" type="date" value={from} onChange={e=>setFrom(e.target.value)}/><input aria-label="To date" type="date" value={to} onChange={e=>setTo(e.target.value)}/></div></div></header>
    <section className="metric-grid"><article className="metric-primary"><div><CircleDollarSign/><span>Total sales</span></div><strong>{rs(sales.data?.totalSales)}</strong><small>{sales.data?.range??(from&&to?`${from} to ${to}`:range)}{sales.isPlaceholderData?' · updating…':''}</small>{sales.data?.deliveryCharged&&<small>Clothes only, delivery charges left out</small>}</article><article><div><ClipboardList/><span>Online orders</span></div><strong>{rs(sales.data?.webSales)}</strong><small>{count(sales.data?.orderCount,'paid orders')}</small>{Boolean(sales.data?.socialOrderCount)&&<small>Website {rs(sales.data!.webSales-(sales.data!.socialSales??0))} · Social {rs(sales.data?.socialSales)}</small>}{Boolean(sales.data?.webToCollect)&&<small>{rs(sales.data?.webReceived)} received · {rs(sales.data?.webToCollect)} to collect, with delivery</small>}{Boolean(sales.data?.deliveryCharged?.amount)&&<small className="metric-delivery" title="What customers paid for delivery. It goes to Nepal Can Move, so it is not counted in sales."><Truck aria-hidden/>+ {rs(sales.data!.deliveryCharged!.amount)} delivery · goes to Nepal Can Move, not sales</small>}</article><article><div><ScanLine/><span>POS</span></div><strong>{rs(sales.data?.posSales)}</strong><small>{count(sales.data?.saleCount,'counter sales')}</small></article><article><div><Trophy/><span>Units sold</span></div><strong>{sales.data?.unitsSold??'—'}</strong><small>Paid product units</small></article></section>
    <section className="insight-strip" aria-label="Stock and giveaways">
      <article className="insight-worth"><div><Warehouse/><span>Stock worth · now</span></div><strong>{worth.data?money.format(worth.data.value):'—'}</strong>{worth.data&&<small>{spoken(worth.data.value)?<b>≈ {spoken(worth.data.value)} rupees</b>:null}{plural(worth.data.units,'unit')} on hand at selling price</small>}{worth.data&&worth.data.draft.value>0&&<em>Live {money.format(worth.data.live.value)} · Draft {money.format(worth.data.draft.value)}</em>}</article>
      {cash&&<article><div><HandCoins/><span>Cash with courier · now</span></div><strong>{money.format(cash.due.amount)}</strong><small>{cash.due.orders?`${plural(cash.due.orders,'delivered order')} waiting to be paid out`:'Nothing waiting to be paid out'}{cash.onTheWay.orders?` · ${money.format(cash.onTheWay.amount)} not delivered yet`:''}</small><Link to="/courier-cash">{cash.due.orders?'Tick off what you received':'See courier cash'} <ArrowRight/></Link></article>}
      <article><div><Gift/><span>PR giveaways</span></div><strong>{pr?plural(pr.units,'unit'):'—'}</strong>{pr&&<small>{pr.units?`${money.format(pr.value)} of stock · ${plural(pr.sales,'giveaway')} · sold at Rs. 0${pr.parcels?` · ${plural(pr.parcels,'parcel')} by courier, ${money.format(pr.deliveryFee??0)} fees`:''}`:'No stock given away in this period'}</small>}{pr&&pr.units>0&&<Link to="/pos-sales?kind=pr">See who got them <ArrowRight/></Link>}</article>
      {Boolean(sales.data?.returns?.count)&&<article><div><Undo2/><span>Items returned</span></div><strong>{plural(sales.data!.returns!.units,'unit')}</strong><small>{money.format(sales.data!.returns!.value)} taken off sales, and what was given instead added</small><Link to="/returns">See returns <ArrowRight/></Link></article>}
      <article><div><Percent/><span>Discounts given</span></div><strong>{discounts?money.format(discounts.manual+discounts.member):'—'}</strong>{discounts&&<small>Manual {money.format(discounts.manual)} ({plural(discounts.manualSales,'POS sale')}{discounts.manualOrders?`, ${plural(discounts.manualOrders,'online order')}`:''}) · Member {money.format(discounts.member)}</small>}{discounts&&discounts.manualSales>0&&<Link to="/pos-sales?kind=discount">Review POS discounts <ArrowRight/></Link>}</article>
    </section>
    <section className="admin-panel"><header><div><p>PRODUCT PERFORMANCE</p><h2>Best sellers</h2></div><Trophy/></header>{sales.data?.topProducts?.length?<div className="order-item-list">{sales.data.topProducts.map((product,index)=><article key={product.productName}>{product.productImageUrl?<Img size="thumb" src={product.productImageUrl} alt=""/>:<span className="item-placeholder">{index+1}</span>}<div><strong>{product.productName}</strong><small>POS {product.posUnits} · Online {product.webUnits} · {product.units} units</small></div><strong>{money.format(product.revenue)}</strong></article>)}</div>:<div className="admin-empty-inline">{sales.data?'No paid product sales in this period.':'Loading…'}</div>}</section>
    <section className="dashboard-grid"><article className="channel-card"><header><div><p>CHANNEL MIX</p><h2>Revenue split</h2></div><Boxes/></header><div className="split-bar"><span style={{width:`${sales.data?.totalSales?Math.max(2,sales.data.webSales/sales.data.totalSales*100):50}%`}}/><i/></div><dl><div><dt>Online</dt><dd>{rs(sales.data?.webSales)}</dd></div><div><dt>POS</dt><dd>{rs(sales.data?.posSales)}</dd></div></dl></article><article className="low-stock-card"><header><div><p>INVENTORY ATTENTION</p><h2>Low-stock variants</h2></div><Link to="/stock">View all <ArrowRight/></Link></header>{stock.data?.data.length?<div>{stock.data.data.slice(0,6).map(item=><Link to={`/products/${item.productId}`} key={item.id}><span><strong>{item.product.name}</strong><small>{item.sku} / {item.size} / {item.color}</small></span><em className={item.stockQty<=0?'empty':''}>{item.stockQty}</em></Link>)}</div>:<div className="admin-empty-inline">{stock.data?'No active variants are below the threshold.':'Loading…'}</div>}</article></section>
  </main>
}
