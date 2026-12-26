import React, { lazy, Suspense, useEffect, useRef, useState } from 'react';
import ReactDOM from 'react-dom/client';
import './styles.css';
import './ic-theme.css';
import './sram.css';
import './explorations.css';
import './learning.css';
import './ui-polish.css';

const CourseApp = lazy(() => import('./App'));
const SchematicWorkbench = lazy(() => import('./components/SchematicWorkbench'));

function App() {
  const [workbench, setWorkbench] = useState(() => location.hash === '#workbench');
  const previousCourse = useRef('#folded');
  useEffect(() => {
    const update = (event: HashChangeEvent) => {
      const open = location.hash === '#workbench';
      const previous = new URL(event.oldURL);
      if(open!==(previous.hash==='#workbench')&&!window.dispatchEvent(new Event('signal-lab:leave-workspace',{cancelable:true}))){
        history.replaceState(history.state,'',previous.href);
        return;
      }
      if (open) {
        const previousHash = new URL(event.oldURL).hash;
        if (previousHash !== '#workbench') previousCourse.current = previousHash || '#intro';
      }
      setWorkbench(open);
    };
    window.addEventListener('hashchange', update);
    return () => window.removeEventListener('hashchange', update);
  }, []);
  return <Suspense fallback={<p role="status">正在加载{workbench ? '电路工作台' : '课程'}…</p>}>
    {workbench ? <SchematicWorkbench courseLink={previousCourse.current}/> : <CourseApp/>}
  </Suspense>;
}

ReactDOM.createRoot(document.getElementById('root')!).render(<React.StrictMode><App/></React.StrictMode>);
