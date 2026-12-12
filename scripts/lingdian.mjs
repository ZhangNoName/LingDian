#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { z } from 'zod/v4';
import { createPosClient, PosError } from './pos/client.mjs';
import { availableCommands, safeMessage, validateInput } from './pos/commands.mjs';

const help = `LingDian POS
  inspect                               查看当前命令与 JSON 输入格式
  pos menu [--input <JSON>]             查询菜单
  pos quote --input <JSON>              获取报价与待确认的 draft
  pos order --input <JSON>              按 orderId 查单
  pos submit --input <draft> --confirm  按原报价创建待收款订单
  mcp [--http]                          启动 stdio 或回环 Streamable HTTP

--input - 从标准输入读取 JSON。默认只读。详见 docs/pos-cli-mcp.md。`;

async function readInput(value) {
  if (value === undefined) return {};
  if (value === '-') {
    if (process.stdin.isTTY) throw new PosError('请通过管道输入 JSON。');
    const chunks = [];
    let bytes = 0;
    for await (const chunk of process.stdin) {
      bytes += chunk.length;
      if (bytes > 64 * 1024) throw new PosError('输入不能超过 64 KiB。');
      chunks.push(chunk);
    }
    value = Buffer.concat(chunks).toString('utf8');
  }
  try {
    return JSON.parse(value);
  } catch {
    throw new PosError('请输入有效的 JSON。');
  }
}

async function run([scope, action, ...args]) {
  if (!scope || ['help', '-h', '--help'].includes(scope)) return console.log(help);
  const commands = availableCommands(process.env);
  if (scope === 'inspect' && !action) {
    return console.log(JSON.stringify({
      name: '@lingdian/cli', protocolVersion: '1',
      commands: commands.map(({ name }) => 'pos ' + name),
      capabilities: commands.map(({ name, description, inputSchema, write }) => ({
        id: 'pos.' + name, description, effect: write ? 'write' : 'read',
        inputSchema: z.toJSONSchema(write ? inputSchema.shape.draft : inputSchema),
      })),
    }));
  }
  if (scope === 'mcp' && (!action || action === '--http') && !args.length) {
    const { serve } = await import('./pos/mcp.mjs');
    return serve(action === '--http', process.env);
  }
  if (scope !== 'pos') throw new PosError('未知命令，请使用 --help 查看用法。');
  const command = commands.find(candidate => candidate.name === action);
  if (!command) throw new PosError('命令不可用，请使用 inspect 查看当前已启用的命令。');
  let options;
  try {
    options = parseArgs({
      args, options: { input: { type: 'string' }, ...(command.write && { confirm: { type: 'boolean' } }) },
    }).values;
  } catch {
    throw new PosError('命令参数无效，请使用 --help 查看用法。');
  }
  if (command.write && !options.confirm) throw new PosError('请先确认门店、商品和金额，再添加 --confirm。');
  const input = await readInput(options.input);
  const params = validateInput(command, command.write ? { draft: input, confirm: true } : input);
  const result = await createPosClient(process.env)[command.name](params);
  console.log(JSON.stringify(result));
}

try {
  await run(process.argv.slice(2));
} catch (error) {
  console.error(JSON.stringify({ error: safeMessage(error) }));
  process.exitCode = 1;
}
