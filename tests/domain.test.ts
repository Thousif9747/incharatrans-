
import {describe,expect,it} from 'vitest'
import {seed,demoAllocate,demoPayment,makeInvoice} from '../src/demo'
import {fiscalYear,getRate,invoiceMath,sum,today} from '../src/domain'
describe('Inchara AquaTrack',()=>{
 it('changes financial year on April first',()=>{
  expect(fiscalYear('2026-03-31')).toBe('2025-26')
  expect(fiscalYear('2026-04-01')).toBe('2026-27')
 })
 it('allocates state and interstate GST to the correct fields',()=>{
  const d=seed(), row=d.deliveries[0]
  const intra=invoiceMath([row],d.products,true)[0], inter=invoiceMath([row],d.products,false)[0]
  expect(intra.cgst).toBe(intra.sgst)
  expect(intra.igst).toBe(0)
  expect(inter.cgst+inter.sgst).toBe(0)
  expect(inter.igst).toBeGreaterThan(0)
 })
 it('preserves historical rates and computes demo totals from delivery records',()=>{
  const d=seed(), row=d.deliveries[0]
  expect(getRate(d,row.company_id,row.product_id,row.date)).toBe(row.rate_per_liter)
  d.company_product_rates.find(r=>r.company_id===row.company_id&&r.product_id===row.product_id)!.rate_per_liter=3
  expect(row.amount).toBe(row.liters*row.rate_per_liter)
  expect(sum(d.deliveries.filter(r=>r.date===today()),r=>r.liters)).toBeGreaterThan(0)
 })
 it('locks billed deliveries, records partial payments and prevents over-allocation',()=>{
  const d=seed(), row=d.deliveries.find(r=>!r.invoice_id)!
  const bill=makeInvoice(d,row.company_id,[row],today())
  expect(row.invoice_id).toBe(bill.id)
  expect(()=>makeInvoice(d,row.company_id,[row],today())).toThrow()
  demoPayment(d,row.company_id,null,today(),100,'UPI','test')
  const payment=d.payments[0]
  demoAllocate(d,payment.id,bill.id,60)
  expect(bill.status).toBe('Partial')
  expect(bill.outstanding_amount).toBeCloseTo(bill.total-60)
  expect(()=>demoAllocate(d,payment.id,bill.id,41)).toThrow()
 })
 it('keeps every seeded invoice consistent with its frozen lines and allocations',()=>{
  const d=seed()
  expect(d.companies).toHaveLength(22)
  expect(new Set(d.deliveries.map(r=>r.date)).size).toBe(90)
  for(const bill of d.invoices){
   expect(bill.total).toBeCloseTo(sum(d.invoice_items.filter(r=>r.invoice_id===bill.id),r=>r.total))
   expect(bill.paid_amount).toBeCloseTo(sum(d.payment_allocations.filter(r=>r.invoice_id===bill.id),r=>r.allocated_amount))
   expect(bill.outstanding_amount).toBeCloseTo(bill.total-bill.paid_amount)
  }
 })
})
