import katex from 'katex';
export default function Formula({ expression }: { expression: string }) {
  return <div className="formula" dangerouslySetInnerHTML={{ __html: katex.renderToString(expression, { displayMode: true, throwOnError: false, trust: false }) }}/ >;
}
