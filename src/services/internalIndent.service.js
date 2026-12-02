import { prisma } from "../lib/prisma.js";
import { NoRecordFound } from "../configs/Responses.js";
import {
  getYearShortCodeForFinYear,
  getYearShortCode,
  getDateFromDateTime,
} from "../utils/helper.js";
import { getFinYearStartTimeEndTime } from "../utils/finYearHelper.js";
import { getTableRecordWithId } from "../utils/helperQueries.js";
import fs from "fs";
import path from "path";
import {
  createApprovalLog,
  getModuleApprovalSetup,
  evaluateConfigTrigger,
  getTriggeredConfig,
  buildIncludeForModule,
} from "../utils/approvalHelper.js";

const REFERENCE_PAGE = "INTERNAL INDENT FORM";
const INDENT_TYPE = "INTERNAL";
const DOC_PREFIX = "INT";

async function getNextDocId(branchId, shortCode, startTime, endTime, saveType) {
  if (saveType) return "Draft Save";

  let lastObject = await prisma.Indent.findFirst({
    where: {
      branchId: parseInt(branchId),
      indentType: INDENT_TYPE,
      AND: [{ createdAt: { gte: startTime } }, { createdAt: { lte: endTime } }],
    },
    orderBy: { id: "desc" },
  });

  const branchObj = await getTableRecordWithId(branchId, "branch");
  let newDocId = `${branchObj.branchCode}/${shortCode}/${DOC_PREFIX}/1`;

  if (lastObject) {
    if (lastObject.docId === "Draft Save") {
      const records = await prisma.Indent.findMany({
        select: { docId: true },
        where: {
          branchId: parseInt(branchId),
          indentType: INDENT_TYPE,
          AND: [
            { createdAt: { gte: startTime } },
            { createdAt: { lte: endTime } },
          ],
        },
      });
      const maxDocId = records.reduce((max, current) => {
        const currentNo = Number(current.docId.split("/").pop());
        const maxNo = max ? Number(max.split("/").pop()) : 0;
        return currentNo > maxNo ? current.docId : max;
      }, null);
      newDocId = `${branchObj.branchCode}/${shortCode}/${DOC_PREFIX}/${parseInt(maxDocId.split("/").at(-1)) + 1}`;
    } else {
      newDocId = `${branchObj.branchCode}/${shortCode}/${DOC_PREFIX}/${parseInt(lastObject.docId.split("/").at(-1)) + 1}`;
    }
  }
  return newDocId;
}

async function get(req) {
  const {
    branchId,
    pagination,
    pageNumber,
    dataPerPage,
    searchDocDate,
    searchDocId,
    finYearId,
    searchIndentType,
    searchStatus,
  } = req.query;

  let finYearDate = await getFinYearStartTimeEndTime(finYearId);

  let data = await prisma.Indent.findMany({
    where: {
      branchId: branchId ? parseInt(branchId) : undefined,
      status: searchStatus ? searchStatus : undefined,
      docId: searchDocId ? { contains: searchDocId } : undefined,
      AND: finYearDate
        ? [
            { createdAt: { gte: finYearDate.startDateStartTime } },
            { createdAt: { lte: finYearDate.endDateEndTime } },
          ]
        : undefined,
    },
    include: {},
    orderBy: { docId: "desc" },
  });

  let totalCount = data.length;

  if (searchDocDate) {
    data = data?.filter((item) =>
      String(getDateFromDateTime(item.createdAt)).includes(searchDocDate),
    );
  }
  if (pagination) {
    data = data.slice(
      (pageNumber - 1) * parseInt(dataPerPage),
      pageNumber * dataPerPage,
    );
  }

  return {
    statusCode: 0,
    data: data,
    totalCount,
  };
}

async function getOne(id) {
  const data = await prisma.Indent.findUnique({
    where: { id: parseInt(id) },
    include: {
      IndentItems: {
        include: {
          Itemgroup: true,
          Item: true,
          Size: true,
          Color: true,
          Uom: true,
        },
      },
    },
  });

  if (!data) return NoRecordFound("Indent");

  let allowedActions = [];
  const status = data.status || "DRAFT";
  if (status === "DRAFT") {
    allowedActions = ["edit", "submit", "discard"];
  } else if (status === "SUBMITTED") {
    allowedActions = ["approve", "reject", "return"];
  } else if (status === "APPROVED") {
    allowedActions = ["cancel"];
  } else if (status === "REJECTED") {
    allowedActions = ["edit", "discard"];
  } else if (status === "RETURNED") {
    allowedActions = ["edit", "submit"];
  } else if (status === "CANCELLED") {
    allowedActions = [];
  }

  return {
    statusCode: 0,
    data: {
      ...data,
      allowedActions,
      childRecord: false,
    },
  };
}

async function getIndentItems(req) {
  const { status, excludeStatus, bidId, branchId } = req?.query || {};
  const currentBidId = parseInt(bidId, 10);

  const indentWhere = {};
  if (status) {
    indentWhere.status = status;
  } else if (excludeStatus) {
    indentWhere.status = {
      notIn: Array.isArray(excludeStatus) ? excludeStatus : [excludeStatus],
    };
  } else {
    // By default, exclude indents that are already in active bidding (PUBLISHED)
    indentWhere.status = { notIn: ["PUBLISHED"] };
  }

  const data = await prisma.IndentItems.findMany({
    // where: {
    //   Indent: indentWhere,
    // },
    where: {
      // Once an indent item is used in any bid (draft or published) it is never listed again.
      // It returns only when that bid is deleted or the item is removed from its lot.
      // The bid being edited (bidId) keeps showing its own items.
      BiddingIndent: {
        none: Number.isNaN(currentBidId)
          ? {}
          : { BiddingLots: { biddingId: { not: currentBidId } } },
      },
    },
    include: {
      Indent: {
        select: {
          id: true,
          docId: true,
          createdAt: true,
          remarks: true,
          Department: { select: { name: true } },
          Employee: { select: { name: true } },
          indentType: true,
          status: true,
        },
      },
      IndentItemVendors: true,
      Itemgroup: { select: { name: true } },
      Item: { select: { name: true } },
      Size: { select: { name: true } },
      Color: { select: { name: true } },
      Uom: { select: { name: true } },
      Hsn: { select: { name: true } },
      Yarn: { select: { name: true } },
      Fabric: { select: { name: true } },
      YarnBlend: { select: { name: true } },
      Counts: { select: { name: true } },
    },
  });
  if (!data) return NoRecordFound("Purchase Inward");

  // Bidding only sees approved indents. For an indent form that has an approval flow configured,
  // the indent must be fully APPROVED (approval log). Forms with no approval flow are not filtered.
  const approvedData = await keepApprovedIndentItems(data, branchId);
  return { statusCode: 0, data: approvedData };
}

// indentType stored on Indent -> the approval module (page) name of that indent form
const INDENT_FORM_PAGES = {
  YARN: "YARN INDENT FORM",
  FABRIC: "FABRIC INDENT FORM",
  "DYES & CHEMICALS": "DYES & CHEMICALS INDENT FORM",
  GENERAL: "GENERAL INDENT FORM",
  "MACHINE & SPARE": "MACHINE & SPARE INDENT FORM",
  INTERNAL: "INTERNAL INDENT FORM",
};

async function keepApprovedIndentItems(items, branchId) {
  if (!Array.isArray(items) || items.length === 0) return items;

  const typeOf = (item) => String(item.Indent?.indentType || "").trim().toUpperCase();
  const types = [...new Set(items.map(typeOf))];

  // Which of the indent forms involved have an approval flow switched on for this branch?
  const approvalPages = {};
  for (const type of types) {
    const page = INDENT_FORM_PAGES[type];
    if (!page) continue;
    const { hasApproval } = await getModuleApprovalSetup(page, branchId);
    if (hasApproval) approvalPages[type] = page;
  }
  if (Object.keys(approvalPages).length === 0) return items;

  const gatedItems = items.filter((i) => approvalPages[typeOf(i)]);
  const logs = await prisma.approvalLog.findMany({
    where: {
      status: "APPROVED",
      referencePage: { in: Object.values(approvalPages) },
      referenceId: { in: [...new Set(gatedItems.map((i) => i.Indent?.id).filter(Boolean))] },
    },
    select: { referencePage: true, referenceId: true },
  });
  const approved = new Set(logs.map((l) => `${l.referencePage}:${l.referenceId}`));

  return items.filter((item) => {
    const page = approvalPages[typeOf(item)];
    if (!page) return true; // no approval flow on this indent form
    return approved.has(`${page}:${item.Indent?.id}`);
  });
}

// ── CREATE ────────────────────────────────────────────────────────────────────
async function create(body) {
  const {
    userId,
    branchId,
    storeId,
    docDate,
    supplierId,
    inwardItems: rawInwardItems,
    finYearId,
    draftSave,
    productionType,
    netBillValue,
    orderId,
    departmentId,
    employeeId,
  } = await body;

  console.log(body, "body");

  let finYearDate = await getFinYearStartTimeEndTime(finYearId);
  const shortCode = finYearDate
    ? getYearShortCodeForFinYear(
        finYearDate?.startDateStartTime,
        finYearDate?.endDateEndTime,
      )
    : "";
  let newDocId = await getNextDocId(
    branchId,
    shortCode,
    finYearDate?.startDateStartTime,
    finYearDate?.endDateEndTime,
    draftSave,
  );

  let data;
  await prisma.$transaction(async (tx) => {
    data = await tx.Indent.create({
      data: {
        docId: newDocId,
        indentType: INDENT_TYPE,
        docDate: docDate ? new Date(docDate) : null,
        createdById: parseInt(userId),
        branchId: parseInt(branchId),
        indentType: INDENT_TYPE,
        locationId: parseInt(storeId),
        supplierId: parseInt(supplierId),
        productionType,
        orderId: orderId ? parseInt(orderId) : null,
        departmentId: departmentId ? parseInt(departmentId) : null,
        employeeId: employeeId ? parseInt(employeeId) : null,
      },
    });

    const inwardItems =
      typeof rawInwardItems === "string"
        ? JSON.parse(rawInwardItems)
        : rawInwardItems;

    await createIssueItems(
      tx,
      inwardItems,
      data,
      userId,
      storeId,
      branchId,
      orderId,
      departmentId,
      employeeId,
    );
  });

  return { statusCode: 0, data };
}

async function calculateFIFOAvailableStock(tx, stockDetail, storeId, branchId) {
  const stockHistory = await tx.stock.findMany({
    where: {
      itemGroupId: stockDetail?.itemGroupId
        ? parseInt(stockDetail.itemGroupId)
        : null,
      itemId: stockDetail?.itemId ? parseInt(stockDetail.itemId) : null,
      sizeId: stockDetail?.sizeId ? parseInt(stockDetail.sizeId) : null,
      colorId: stockDetail?.colorId ? parseInt(stockDetail.colorId) : null,
      uomId: stockDetail?.uomId ? parseInt(stockDetail.uomId) : null,
      storeId: parseInt(storeId),
      branchId: branchId ? parseInt(branchId) : undefined,
    },
    orderBy: { createdAt: "asc" },
  });

  const inBatches = [];
  let totalOutQty = 0;

  for (const stock of stockHistory) {
    const qty = Number(stock.qty || 0);
    if (stock.inOrOut === "In") {
      inBatches.push({ ...stock, availableQty: qty });
    } else if (stock.inOrOut === "Out") {
      totalOutQty += Math.abs(qty);
    }
  }

  for (const batch of inBatches) {
    if (totalOutQty <= 0) break;

    if (totalOutQty >= batch.availableQty) {
      totalOutQty -= batch.availableQty;
      batch.availableQty = 0;
    } else {
      batch.availableQty -= totalOutQty;
      totalOutQty = 0;
    }
  }

  return inBatches.filter((b) => b.availableQty > 0);
}

// ── CREATE INWARD ITEMS ───────────────────────────────────────────────────────
async function createIssueItems(
  tx,
  inwardItems,
  indentRecord,
  userId,
  storeId,
  branchId,
  orderId,
  departmentId,
  employeeId,
) {
  const createdItem = await tx.IndentItems.create({
    data: {
      indentId: parseInt(indentRecord.id),
      itemGroupId: stockDetail?.itemGroupId
        ? parseInt(stockDetail.itemGroupId)
        : null,
      itemId: stockDetail?.itemId ? parseInt(stockDetail.itemId) : null,
      sizeId: stockDetail?.sizeId ? parseInt(stockDetail.sizeId) : null,
      colorId: stockDetail?.colorId ? parseInt(stockDetail.colorId) : null,
      uomId: stockDetail?.uomId ? parseInt(stockDetail.uomId) : null,
      hsnId: stockDetail?.hsnId ? parseInt(stockDetail.hsnId) : null,
      issueQty: String(issueQty), // Single total quantity
      inwardItemsId: stockDetail?.inwardItemsId
        ? parseInt(stockDetail.inwardItemsId)
        : null,
      price: firstBatchPrice,
    },
  });
}

function findRemovedItemsGoods(dataFound, inwardItems) {
  return dataFound.MaterialIssueItems.filter(
    (oldItem) =>
      !inwardItems.find(
        (newItem) => parseInt(newItem.id) === parseInt(oldItem.id),
      ),
  );
}

// ── UPDATE ────────────────────────────────────────────────────────────────────
async function update(id, body, files) {
  const {
    userId,
    branchId,
    storeId,
    docDate,
    supplierId,
    inwardItems: rawInwardItems,
    finYearId,
    draftSave,
    productionType,
    netBillValue,
    orderId,
    departmentId,
    employeeId,
  } = await body;

  const dataFound = await prisma.Indent.findUnique({
    where: { id: parseInt(id) },
    include: {
      IndentItems: true,
    },
  });
  if (!dataFound) return NoRecordFound("MaterialIssue ");

  const inwardItems =
    typeof rawInwardItems === "string"
      ? JSON.parse(rawInwardItems)
      : rawInwardItems;
  const removedItemsGoods = findRemovedItemsGoods(dataFound, inwardItems);
  const removeItemsGoodsIds = removedItemsGoods.map((item) =>
    parseInt(item.id),
  );

  let data;
  await prisma.$transaction(async (tx) => {
    if (removeItemsGoodsIds.length > 0) {
      await tx.stock.deleteMany({
        where: { indentItemsId: { in: removeItemsGoodsIds } },
      });
      await tx.MaterialIssueItems.deleteMany({
        where: { id: { in: removeItemsGoodsIds } },
      });
    }

    data = await tx.Indent.update({
      where: { id: parseInt(id) },
      data: {
        docDate: docDate ? new Date(docDate) : null,
        createdById: parseInt(userId),
        branchId: parseInt(branchId),
        indentType: INDENT_TYPE,
        locationId: parseInt(storeId),
        supplierId: parseInt(supplierId),
        productionType,
        orderId: orderId ? parseInt(orderId) : null,
        departmentId: departmentId ? parseInt(departmentId) : null,
        employeeId: employeeId ? parseInt(employeeId) : null,
      },
    });

    await updateinwardItems(
      tx,
      inwardItems,
      data,
      userId,
      storeId,
      branchId,
      orderId,
      departmentId,
      employeeId,
    );
  });

  return { statusCode: 0, data };
}

// ── UPDATE INWARD ITEMS ───────────────────────────────────────────────────────
async function updateinwardItems(
  tx,
  inwardItems,
  indentRecord,
  userId,
  storeId,
  branchId,
  orderId,
  departmentId,
  employeeId,
) {
  let createdOrUpdatedItem;
  if (inwardItem.id) {
    createdOrUpdatedItem = await tx.IndentItems.update({
      where: { id: parseInt(inwardItem.id) },
      data: {
        itemGroupId: inwardItem?.itemGroupId
          ? parseInt(inwardItem.itemGroupId)
          : null,
        itemId: inwardItem?.itemId ? parseInt(inwardItem.itemId) : null,
        sizeId: stockDetail?.sizeId ? parseInt(stockDetail.sizeId) : null,
        colorId: stockDetail?.colorId ? parseInt(stockDetail.colorId) : null,
        uomId: stockDetail?.uomId ? parseInt(stockDetail.uomId) : null,
        hsnId: stockDetail?.hsnId ? parseInt(stockDetail.hsnId) : null,
        issueQty: String(issueQty), // Single total quantity
        inwardItemsId: stockDetail?.inwardItemsId
          ? parseInt(stockDetail.inwardItemsId)
          : null,
        price: firstBatchPrice,
      },
    });
  } else {
    createdOrUpdatedItem = await tx.IndentItems.create({
      data: {
        indentId: parseInt(indentRecord.id),
        itemGroupId: inwardItem?.itemGroupId
          ? parseInt(inwardItem.itemGroupId)
          : null,
        itemId: inwardItem?.itemId ? parseInt(inwardItem.itemId) : null,
        sizeId: stockDetail?.sizeId ? parseInt(stockDetail.sizeId) : null,
        colorId: stockDetail?.colorId ? parseInt(stockDetail.colorId) : null,
        uomId: stockDetail?.uomId ? parseInt(stockDetail.uomId) : null,
        hsnId: stockDetail?.hsnId ? parseInt(stockDetail.hsnId) : null,
        issueQty: issueQty,
        inwardItemsId: stockDetail?.inwardItemsId
          ? parseInt(stockDetail.inwardItemsId)
          : null,
        price: firstBatchPrice,
      },
    });
  }
}

// ── REMOVE ────────────────────────────────────────────────────────────────────
async function remove(id) {
  const data = await prisma.Indent.delete({
    where: {
      id: parseInt(id),
    },
  });
  return { statusCode: 0, data };
}

// ── Remaining functions unchanged ─────────────────────────────────────────────
async function getPurchaseDetail(req) {
  const { invNo } = req.query;
  let data = await prisma.purchaseInward.findFirst({
    where: { invNo },
    include: {
      fabricInwardItems: {
        select: {
          materialStocks: true,
          id: true,
          purchaseInwardId: true,
          styleNo: true,
          fabricId: true,
          styleItemId: true,
          styleId: true,
          hsnId: true,
          fabWidth: true,
          fabMeter: true,
          uomId: true,
          noOfPcs: true,
          accessoryId: true,
          accessoryGroupId: true,
          accessoryItemId: true,
          qty: true,
          price: true,
          Fabric: true,
          Color: true,
          StyleItem: true,
          Accessory: true,
          AccessoryGroup: true,
          Uom: true,
          Size: true,
          filePath: true,
        },
      },
    },
  });
  if (!data) return NoRecordFound("Purchase Inward");
  return { statusCode: 0, data };
}

async function getPurchaseDetailStock(req) {
  const { invNo, storeId, branchId, returnType } = req.query;
  let purchaseData = await prisma.purchaseInward.findFirst({
    where: { invNo, inwardType: returnType },
    include: { inwardItems: true },
  });
  if (!purchaseData || purchaseData.length === 0)
    return NoRecordFound("Invoice");

  const isMaterial =
    returnType?.toLowerCase().includes("fabric") ||
    returnType?.toLowerCase().includes("accessory");
  let data;

  if (isMaterial) {
    data = await prisma.materialStock.groupBy({
      by: [
        "fabricId",
        "hsnId",
        "fabWidth",
        "accessoryId",
        "accessoryGroupId",
        "uomId",
        "styleId",
        "invNo",
        "portionId",
      ],
      where: {
        branchId: branchId ? parseInt(branchId) : undefined,
        storeId: storeId ? parseInt(storeId) : undefined,
        invNo,
      },
      _sum: { qty: true, fabMeter: true },
    });
  } else {
    const rg =
      purchaseData.inwardItems.filter(
        (item) => item.styleId && item.styleItemId && item.uomId,
      ) || [];
    data = await prisma.stock.groupBy({
      by: ["fabricId", "hsnId", "uomId", "styleId", "styleItemId", "styleNo"],
      where: {
        branchId: branchId ? parseInt(branchId) : undefined,
        storeId: storeId ? parseInt(storeId) : undefined,
        OR: rg.map((item) => ({
          styleId: item.styleId,
          styleItemId: item.styleItemId,
          hsnId: item.hsnId,
          uomId: item.uomId,
        })),
      },
      _sum: { qty: true },
    });
  }

  if (!data || data.length === 0) return NoRecordFound("Invoice not found");

  return {
    statusCode: 0,
    data: isMaterial
      ? data.map((d) => ({
          invNo: d.invNo,
          styleItemId: d.styleItemId,
          fabricId: d.fabricId,
          hsnId: d.hsnId,
          uomId: d.uomId,
          fabWidth: d.fabWidth,
          fabMeter: d._sum.fabMeter,
          accessoryId: d.accessoryId,
          accessoryGroupId: d.accessoryGroupId,
          qty: d._sum.qty,
          styleId: d.styleId,
          portionId: d.portionId,
        }))
      : data.map((d) => ({
          invNo: purchaseData.invNo,
          styleItemId: d.styleItemId,
          fabricId: d.fabricId,
          hsnId: d.hsnId,
          uomId: d.uomId,
          stkQty: d._sum.qty,
          styleId: d.styleId,
          styleNo: d.styleNo,
        })),
    returnType: purchaseData.inwardType,
    supplierId: purchaseData.supplierId,
  };
}

function manualFilterSearchDataPurchaseInwardItems(
  searchDocDate,
  searchDcDate,
  returnType,
  data,
) {
  const returnTypeToSearch =
    returnType === "General Return"
      ? ["Direct Inward"]
      : ["Order Purchase Inward", "General Purchase Inward"];
  return data.filter(
    (item) =>
      (searchDocDate
        ? String(getDateFromDateTime(item.PurchaseInward.docDate)).includes(
            searchDocDate,
          )
        : true) &&
      (searchDcDate
        ? String(getDateFromDateTime(item.PurchaseInward.dcDate)).includes(
            searchDcDate,
          )
        : true) &&
      (returnTypeToSearch
        ? returnTypeToSearch.includes(item.PurchaseInward.inwardType)
        : true),
  );
}

async function getAllDataPurInwardItems(data) {
  const results = await Promise.all(
    data?.map(async (item) => {
      const res = await getPurInwardItemById(item.id);
      return res.data;
    }),
  );
  return results.filter((item) => item.balQty > 0);
}

async function getPurInwardItemById(id) {
  let data = await prisma.inwardItems.findUnique({
    where: { id: parseInt(id) },
    include: {
      PurchaseInward: { select: { docId: true, dcDate: true, docDate: true } },
      Uom: { select: { name: true } },
      StyleItem: { select: { name: true } },
      Hsn: { select: { name: true } },
      Itemgroup: { select: { name: true } },
      Size: { select: { name: true } },
      Color: { select: { name: true } },
      Gsm: { select: { name: true } },
    },
  });
  if (!data) return NoRecordFound("Purchase Inward");

  const [itemWithPoQty, returnItems] = await Promise.all([
    prisma.poItems.findFirst({
      where: {
        styleItemId: data.styleItemId,
        poId: data.poId,
        uomId: data.uomId,
        hsnId: data.hsnId,
        gsmId: data.gsmId,
      },
    }),
    prisma.purchaseReturnItems.findMany({
      where: {
        styleItemId: data.styleItemId,
        purchaseInwardId: data.purchaseInwardId,
        uomId: data.uomId,
        hsnId: data.hsnId,
        gsmId: data.gsmId,
      },
      select: { returnQty: true },
    }),
  ]);

  const returnQty = returnItems.reduce(
    (sum, item) => sum + (item.returnQty ?? 0),
    0,
  );
  return {
    statusCode: 0,
    data: {
      ...data,
      poQty: itemWithPoQty?.qty ?? 0,
      alreadyReturnQty: returnQty,
      balQty: data.inwardQty - returnQty,
    },
  };
}

async function getPurchaseInwardItems(req) {
  const {
    branchId,
    active,
    supplierId,
    pagination,
    searchDocId,
    searchDocDate,
    searchDcDate,
    returnType,
  } = req.query;

  let data;
  let totalCount;
  if (pagination) {
    data = await prisma.inwardItems.findMany({
      where: {
        PurchaseInward: {
          docId: Boolean(searchDocId) ? { contains: searchDocId } : undefined,
          supplierId: supplierId ? parseInt(supplierId) : undefined,
        },
      },
      include: {
        PurchaseInward: {
          select: {
            supplierId: true,
            docDate: true,
            dcDate: true,
            inwardType: true,
          },
        },
        Uom: { select: { name: true } },
      },
    });
    data = manualFilterSearchDataPurchaseInwardItems(
      searchDocDate,
      searchDcDate,
      returnType,
      data,
    );
    data = data?.filter((i) => i.PurchaseInward.supplierId == supplierId);
    data = await getAllDataPurInwardItems(data);
  } else {
    data = await prisma.inwardItems.findMany({
      where: {
        branchId: branchId ? parseInt(branchId) : undefined,
        active: active ? Boolean(active) : undefined,
      },
    });
  }
  return { statusCode: 0, data, totalCount };
}

function manualFilterSearchDataPIItems(searchPIDate, data) {
  return data.filter((item) =>
    searchPIDate
      ? String(getDateFromDateTime(item.PurchaseInward?.docDate)).includes(
          searchPIDate,
        )
      : true,
  );
}

async function getPurchaseInwardBillEntryItems(req) {
  const {
    branchId,
    active,
    supplierId,
    searchInvNo,
    pagination,
    dataPerPage,
    searchDocId,
    searchPIDate,
    searchDcNo,
    billType,
  } = req.query;

  let data;
  let totalCount;

  if (pagination) {
    const billedInwardItemIds = await prisma.purchaseBillEntryItems.findMany({
      where: { purchaseInwardId: { not: null } },
      select: {
        docId: true,
        styleItemId: true,
        sizeId: true,
        colorId: true,
        gsmId: true,
        purchaseInwardId: true,
      },
    });
    const billedKeys = new Set(
      billedInwardItemIds.map(
        (b) =>
          `${b.purchaseInwardId}_${b.styleItemId}_${b.sizeId}_${b.colorId}_${b.gsmId}`,
      ),
    );

    data = await prisma.inwardItems.findMany({
      where: {
        PurchaseInward: {
          docId: Boolean(searchDocId) ? { contains: searchDocId } : undefined,
          invNo: searchInvNo ? { contains: searchInvNo } : undefined,
          dcNo: Boolean(searchDcNo) ? { contains: searchDcNo } : undefined,
          AND: [
            {
              OR: [
                { receiptType: { not: "Against Invoice" } },
                { receiptType: null },
                { receiptType: "" },
              ],
            },
          ],
          supplierId: supplierId ? parseInt(supplierId) : undefined,
          inwardType: billType ? { contains: billType } : undefined,
        },
      },
      include: {
        PurchaseInward: {
          select: {
            supplierId: true,
            docDate: true,
            docId: true,
            invNo: true,
            dcNo: true,
            id: true,
          },
        },
        Hsn: { select: { name: true, tax: true } },
        StyleItem: { select: { name: true } },
        Uom: { select: { name: true } },
        Size: { select: { name: true } },
        Color: { select: { name: true } },
        Gsm: { select: { name: true } },
      },
    });

    data = manualFilterSearchDataPIItems(searchPIDate, data);
    data = data.filter((item) => {
      const key = `${item.purchaseInwardId}_${item.styleItemId}_${item.sizeId}_${item.colorId}_${item.gsmId}`;
      return !billedKeys.has(key);
    });
    data = data.filter((i) => i.PurchaseInward?.supplierId == supplierId);
  } else {
    data = await prisma.inwardItems.findMany({
      where: {
        branchId: branchId ? parseInt(branchId) : undefined,
        active: active ? Boolean(active) : undefined,
      },
    });
  }

  return { statusCode: 0, data, totalCount };
}

export {
  get,
  getOne,
  create,
  update,
  remove,
  getPurchaseDetail,
  getPurchaseDetailStock,
  getPurchaseInwardItems,
  getPurchaseInwardBillEntryItems,
};

async function submit(id, body) {
  const data = await prisma.Indent.update({
    where: { id: parseInt(id) },
    data: { status: "SUBMITTED" },
  });
  return { statusCode: 0, data };
}

async function approve(id, body) {
  const data = await prisma.Indent.update({
    where: { id: parseInt(id) },
    data: { status: "APPROVED" },
  });
  return { statusCode: 0, data };
}

async function reject(id, body) {
  const data = await prisma.Indent.update({
    where: { id: parseInt(id) },
    data: { status: "REJECTED" },
  });
  return { statusCode: 0, data };
}

async function returnIndent(id, body) {
  const data = await prisma.Indent.update({
    where: { id: parseInt(id) },
    data: { status: "RETURNED" },
  });
  return { statusCode: 0, data };
}

async function cancel(id, body) {
  const data = await prisma.Indent.update({
    where: { id: parseInt(id) },
    data: { status: "CANCELLED" },
  });
  return { statusCode: 0, data };
}

export { submit, approve, reject, returnIndent, cancel, getIndentItems, keepApprovedIndentItems };
