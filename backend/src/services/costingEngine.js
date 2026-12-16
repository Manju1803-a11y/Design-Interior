/**
 * DEZINE STREET STUDIO LLP — Central Project Costing Engine
 * Implements Estimate vs Actual accounting without double-counting labour or material expenses.
 */

import { round2 } from './quantityEngine.js';

export function computeProjectCosting({
  project,
  boqItems = [],
  bomItems = [],
  labourRequirements = [],
  labourPayments = [],
  purchaseOrders = [],
  vendorPayments = [],
  expenses = [],
  invoices = [],
  config = {},
  gstType = 'CGST_SGST',
  overheadPct = 4,
  contingencyPct = 3,
  discount = 0
}) {
  const boqMatTotal = round2(boqItems.reduce((s, r) => s + Number(r.quantity || 0) * Number(r.matRate || 0), 0));
  const bomMatTotal = round2(bomItems.reduce((s, r) => s + Number(r.totalCost || 0), 0));
  const materialCost = boqMatTotal > 0 ? boqMatTotal : bomMatTotal;

  const boqLabTotal = round2(boqItems.reduce((s, r) => s + Number(r.quantity || 0) * Number(r.labRate || 0), 0));
  const plannedLabTotal = round2(labourRequirements.reduce((s, r) => s + Number(r.estimatedCost || 0), 0));
  const estimatedLabourCost = boqLabTotal > 0 ? boqLabTotal : plannedLabTotal;

  const equipmentCost = round2(boqItems.reduce((s, r) => s + Number(r.quantity || 0) * Number(r.equipRate || 0), 0));
  const transportCost = round2(boqItems.reduce((s, r) => s + Number(r.quantity || 0) * Number(r.transportRate || 0), 0));

  const designFeePct = Number(config.designFeePct ?? 6);
  const pmFeePct = Number(config.pmFeePct ?? 5);
  const baseWorkCost = round2(materialCost + estimatedLabourCost + equipmentCost + transportCost);

  const designFee = round2(baseWorkCost * (designFeePct / 100));
  const pmFee = round2(baseWorkCost * (pmFeePct / 100));
  const contractorCost = round2(vendorPayments.filter((vp) => vp.referenceType === 'WORK_ORDER').reduce((s, vp) => s + Number(vp.amount || 0), 0));
  const otherDirectCost = round2(expenses.reduce((s, e) => s + Number(e.amount || 0), 0));

  const overheadCost = round2(baseWorkCost * (Number(overheadPct) / 100));
  const contingencyCost = round2(baseWorkCost * (Number(contingencyPct) / 100));
  const discountVal = round2(Math.max(0, Number(discount || 0)));

  const taxableValue = round2(Math.max(0, baseWorkCost + designFee + pmFee + overheadCost + contingencyCost - discountVal));
  const gstPct = Number(config.defaultGstPct ?? 18);
  const gstAmount = round2(taxableValue * (gstPct / 100));
  const cgstAmount = gstType === 'IGST' ? 0 : round2(gstAmount / 2);
  const sgstAmount = gstType === 'IGST' ? 0 : round2(gstAmount - cgstAmount);
  const igstAmount = gstType === 'IGST' ? gstAmount : 0;
  const finalValue = round2(taxableValue + gstAmount);

  // Actual Accounting (separate from Estimated — never summed together)
  const actualMaterialProcurement = round2(purchaseOrders.filter((po) => po.status !== 'CANCELLED').reduce((s, po) => s + Number(po.totalAmount || 0), 0));
  const actualLabourPaid = round2(labourPayments.filter((lp) => lp.paymentType === 'WAGE').reduce((s, lp) => s + Number(lp.netPaid || 0), 0));
  const actualVendorPaid = round2(vendorPayments.reduce((s, vp) => s + Number(vp.amount || 0), 0));
  const actualExpenses = otherDirectCost;
  const actualTotalSpend = round2(actualMaterialProcurement + actualLabourPaid + actualVendorPaid + actualExpenses);

  const approvedBudget = round2(project?.budget || finalValue);
  const amountPaid = round2(invoices.filter((i) => i.status === 'PAID').reduce((s, i) => s + Number(i.totalAmount || 0), 0));
  const outstandingAmount = round2(invoices.filter((i) => i.status !== 'PAID').reduce((s, i) => s + Number(i.totalAmount || 0), 0));

  const grossProfit = round2(approvedBudget - actualTotalSpend);
  const profitMarginPct = approvedBudget > 0 ? round2((grossProfit / approvedBudget) * 100) : 0;
  const costVariance = round2(finalValue - actualTotalSpend);

  return {
    estimated: {
      materialCost,
      labourCost: estimatedLabourCost,
      equipmentCost,
      transportCost,
      designFee,
      pmFee,
      overheadCost,
      contingencyCost,
      discount: discountVal,
      taxableValue,
      gstType,
      gstPct,
      cgstAmount,
      sgstAmount,
      igstAmount,
      gstAmount,
      finalValue
    },
    actual: {
      actualMaterialProcurement,
      actualLabourPaid,
      actualVendorPaid,
      actualExpenses,
      contractorCost,
      actualTotalSpend
    },
    financials: {
      approvedBudget,
      amountPaid,
      outstandingAmount,
      grossProfit,
      profitMarginPct,
      costVariance
    }
  };
}
