import katex from 'katex';
import { memo } from 'react';
import { formulaParts } from '../courseMath';
import 'katex/dist/katex.min.css';
export default memo(function Formula({ expression }: { expression: string }) {
  const html=formulaParts(expression).map(part=>katex.renderToString(part,{
    displayMode:true, throwOnError:false, trust:false,
  })).join('');
  return <div className="formula" dangerouslySetInnerHTML={{__html:html}}/>;
});
