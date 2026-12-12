import katex from 'katex';
import 'katex/dist/katex.min.css';
export default function Formula({ expression }: { expression: string }) {
  return <div className="formula" dangerouslySetInnerHTML={{ __html: katex.renderToString(expression, { displayMode: true, throwOnError: false, trust: false }) }}/ >;
}
