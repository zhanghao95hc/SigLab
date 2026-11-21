import { Component } from 'react';
import type { ReactNode } from 'react';
import { RotateCcw } from 'lucide-react';

export class LessonBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (!this.state.failed) return this.props.children;
    return <section className="panel lesson-load-error" role="alert">
      <h2>这部分课程暂时无法加载</h2>
      <p>重新加载可再次读取课程文件。也可以切换到其他章节继续学习。</p>
      <button className="primary" onClick={() => window.location.reload()}><RotateCcw size={15}/>重新加载教程</button>
      <p className="muted">已成功保存到浏览器的参数、笔记与探索进度会重新读取；本次未保存的仿真结果需要重新运行。</p>
    </section>;
  }
}
