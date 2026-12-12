import { z } from 'zod/v4';
import { PosError } from './client.mjs';

const id = z.string().min(1).max(191).regex(/\S/);
const quantity = z.number().int().min(1).max(99);
const cents = z.number().int().min(0).max(9_999_999_999);
const remark = z.string().max(191).optional();
const item = z.strictObject({
  skuId: id, quantity, remark,
  selections: z.array(z.strictObject({
    selectionGroupId: id.optional(), selectionOptionId: id, quantity: quantity.optional(),
  })).optional(),
});
const cart = z.strictObject({
  orderType: z.enum(['dine_in', 'pickup']), items: z.array(item).min(1).max(100), remark,
});
const draft = cart.extend({
  storeId: id,
  clientRequestId: z.string().min(8).max(64).regex(/\S/),
  expectedPayableCents: cents,
  items: z.array(item.extend({ expectedUnitCents: cents })).min(1).max(100),
});

const commands = [
  {
    name: 'menu',
    description: '按分类、商品或规格名搜索当前门店菜单。价格单位为分，默认每页 10 个商品。选项组 targetSkuId 为空时适用全部规格。',
    inputSchema: z.strictObject({
      keyword: z.string().trim().max(100).optional(),
      page: z.number().int().min(1).optional(),
      pageSize: z.number().int().min(1).max(50).optional(),
    }),
  },
  {
    name: 'quote',
    description: '查询堂食或自提报价，单位为分，不锁库存。提交前请展示明细与总额并保留返回的 draft。',
    inputSchema: cart,
  },
  {
    name: 'order',
    description: '使用提交结果的 orderId 查询当前门店 POS 订单状态、商品及金额，单位为分。',
    inputSchema: z.strictObject({ orderId: z.string().regex(/^[a-zA-Z0-9_-]{1,191}$/) }),
  },
  {
    name: 'submit',
    write: true,
    description: '仅经顾客明确确认后，使用报价中的完整 draft 创建待收款订单并锁库存。不会收款。重试必须复用原 draft。',
    inputSchema: z.strictObject({ draft, confirm: z.literal(true) }),
  },
];

export function availableCommands(env) {
  return commands.filter(command => !command.write || env.LINGDIAN_POS_ALLOW_SUBMIT === '1');
}

export function safeMessage(error) {
  return error instanceof PosError ? error.message : '无法完成操作，请核对商家服务和输入。';
}

export function validateInput(command, input) {
  const parsed = command.inputSchema.safeParse(input);
  if (!parsed.success) {
    const field = parsed.error.issues[0].path.join('.') || 'input';
    throw new PosError('参数不符合要求，请检查 ' + field + '。');
  }
  return parsed.data;
}
