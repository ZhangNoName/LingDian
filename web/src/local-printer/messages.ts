import { useLocale } from '@/i18n/locale'

const zh = {
  footer: '票尾留言', footerExample: '如对本次用餐有任何不满意，欢迎联系店长。\n可在下一行填写门店电话。', saveFooter: '保存留言', footerSaved: '留言已保存',
  loading: '正在读取打印设置…', settings: '打印设置', close: '关闭',
  title: '本机 USB 打印机', unbound: '未绑定', online: '助手在线', offline: '助手离线',
  setup: '连接收银电脑', replace: '更换收银电脑', download: '下载门店打印助手', downloaded: '助手已下载',
  guide: '解压助手后，Windows 右键 Print.ps1 选择「使用 PowerShell 运行」，macOS 双击 Print.command。选择已安装的打印机或「保存为 PDF（测试）」，并保持助手运行。PDF 存在助手目录下的「测试小票」文件夹。',
  expires: '请在下载后 10 分钟内完成首次绑定。', replacing: '新助手绑定成功后会替换原电脑。',
  auto: '来单自动打印', test: '打测试小票', gateway: '外部打印网关', copy: '补打小票',
  disconnect: '解除绑定', confirmDisconnect: '解除后将清除本门店待打印任务，停止自动打印。', cancel: '取消',
  queued: '已加入打印队列', offlineQueue: '助手恢复后会继续处理待打印任务。',
  last: '最近任务', TEST: '测试小票', COPY: '补打', ORDER: '新订单',
  PENDING: '等待助手', DISPATCHING: '出纸待核对', PDF_SAVED: '已保存为 PDF', SUBMITTED: '已提交到系统打印队列', FAILED: '打印失败，请检查设备',
  failed: '操作未确认，请重试。', loadFailed: '无法读取打印机状态。', retry: '重试',
  copyFailed: '补打未确认，请检查系统设置中的本机打印机后重试。',
}
const en: Record<keyof typeof zh, string> = {
  footer: 'Receipt footer', footerExample: 'If anything about your meal fell short, please contact the manager.\nYou can add the store phone number on the next line.', saveFooter: 'Save message', footerSaved: 'Message saved',
  loading: 'Loading print settings…', settings: 'Print settings', close: 'Close',
  title: 'Local USB printer', unbound: 'Not paired', online: 'Assistant online', offline: 'Assistant offline',
  setup: 'Connect till', replace: 'Change till', download: 'Download store print assistant', downloaded: 'Assistant downloaded',
  guide: 'Extract the download. On Windows, right-click Print.ps1 and choose Run with PowerShell. On macOS, open Print.command. Select an installed printer or “保存为 PDF（测试）” and keep the assistant running. PDFs are saved in the 测试小票 folder next to the assistant.',
  expires: 'Complete first-time pairing within 10 minutes of download.', replacing: 'Pairing the new till will replace the previous one.',
  auto: 'Print new orders automatically', test: 'Print test receipt', gateway: 'External print gateway', copy: 'Reprint receipt',
  disconnect: 'Unpair', confirmDisconnect: 'Unpairing clears queued receipts for this store and stops automatic printing.', cancel: 'Cancel',
  queued: 'Added to print queue', offlineQueue: 'Queued receipts will resume when the assistant reconnects.',
  last: 'Latest job', TEST: 'Test receipt', COPY: 'Reprint', ORDER: 'New order',
  PENDING: 'Waiting for assistant', DISPATCHING: 'Check print outcome', PDF_SAVED: 'Saved as PDF', SUBMITTED: 'Submitted to system print queue', FAILED: 'Print failed. Check the printer.',
  failed: 'Action unconfirmed. Please retry.', loadFailed: 'Could not load printer status.', retry: 'Retry',
  copyFailed: 'Reprint unconfirmed. Check the local printer in Settings and retry.',
}
export function usePrinterLocale() {
  const { locale } = useLocale()
  return (key: keyof typeof zh) => (locale.value === 'en-US' ? en : zh)[key]
}
