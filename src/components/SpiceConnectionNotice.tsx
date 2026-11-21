import { RotateCcw } from 'lucide-react';
import type { SpiceConnection } from '../spiceConnection';

export function SpiceConnectionNotice({ connection }: { connection: SpiceConnection }) {
  if (connection.status === 'ready' || connection.status === 'checking') return null;
  return <div className="notice" role="status">
    <p>{connection.status === 'service-offline'
      ? '网页暂时无法访问本机仿真服务。请双击项目中的 Start-Signal-Lab.cmd，服务启动后页面会自动重连。'
      : '本地服务已连接，但未检测到 ngspice。请按项目 README 配置 NGSPICE_PATH 后重启服务。'}</p>
    <button onClick={connection.reconnect} disabled={connection.checking}><RotateCcw size={14}/>{connection.checking ? '正在检查…' : '重新连接'}</button>
  </div>;
}
