import{o as e}from"./rolldown-runtime.BCiCTKAo.js";import{y as t}from"./tanstack-vendor.SZ01h9LX.js";import{v as n}from"./vendor.8LebG7YO.js";import{B as r,I as i,J_ as a,Kv as o,L as s,R as c,S as l,V as u,Vv as d,Xv as f,Yv as ee,Zv as p,ay as m,ey as h,ic as te,ny as ne,qv as g,ry as _}from"./ToolMermaidArtifact.DSM59zLo.js";import{Bo as re,Ho as ie,Ra as v,X_ as y,Z_ as b,fC as x}from"./chat-boot.C5uFAp65.js";import{s as S}from"./utilities.BIEMKVC2.js";import{M as ae}from"./AnnouncerContext.SF0pD_rJ.js";import{n as oe}from"./mutations.DKTFe5Ye.js";import{t as se}from"./code-editor.CHeqzZXq.js";var C=e(t(),1);function w(e,t){if(!e)return e;let n=t?y:b,r=(e,t)=>{let r=n[e]?.trim().split(/\s+/).map(Number);return r?.length!==3||r.some(Number.isNaN)?t:`#${r.map(e=>e.toString(16).padStart(2,`0`)).join(``)}`},i=r(`rgb-surface-primary`,t?`#000000`:`#ffffff`),a=r(`rgb-text-primary`,t?`#ffffff`:`#000000`),o=r(`rgb-border-medium`,a),s=r(`rgb-surface-active`,i),c=r(`rgb-surface-hover`,i),l=r(`rgb-surface-hover-alt`,c),u=r(`rgb-link`,t?`#8cc8ff`:`#0000cc`),d=`<style>${`
:root {
  color-scheme: ${t?`dark`:`light`};
  --bg: ${i};
  --fg: ${a};
  --muted: ${a};
  --border: ${o};
  --row-alt: ${s};
  --row-hover: ${c};
  --header-bg: ${l};
  --tab-active-bg: ${l};
  --tab-bg: ${i};
  --link: ${u};
}
/** WCAG 1.4.1: a link in running text must not be colour alone. */
a { text-decoration: underline; }
`}</style>`,f=e.toLowerCase().indexOf(`</head>`);return f>=0?`${e.slice(0,f)}${d}${e.slice(f)}`:`${d}${e}`}var T=`
/* GitHub Markdown CSS - Light theme base */
.markdown-body {
  -ms-text-size-adjust: 100%;
  -webkit-text-size-adjust: 100%;
  line-height: 1.5;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans", Helvetica, Arial, sans-serif;
  font-size: 16px;
  line-height: 1.5;
  word-wrap: break-word;
  color: #24292f;
  background-color: #ffffff;
}

.markdown-body h1, .markdown-body h2 {
  border-bottom: 1px solid #d0d7de;
  margin: 0.6em 0;
}

.markdown-body h1 { font-size: 2em; margin: 0.67em 0; }
.markdown-body h2 { font-size: 1.5em; }
.markdown-body h3 { font-size: 1.25em; }
.markdown-body h4 { font-size: 1em; }
.markdown-body h5 { font-size: 0.875em; }
.markdown-body h6 { font-size: 0.85em; }

.markdown-body ul, .markdown-body ol {
  list-style: revert !important;
  padding-left: 2em !important;
  margin-top: 0;
  margin-bottom: 16px;
}

.markdown-body ul { list-style-type: disc !important; }
.markdown-body ol { list-style-type: decimal !important; }
.markdown-body ul ul { list-style-type: circle !important; }
.markdown-body ul ul ul { list-style-type: square !important; }

.markdown-body li { margin-top: 0.25em; }

.markdown-body li:has(> input[type="checkbox"]) {
  list-style-type: none !important;
}

.markdown-body li > input[type="checkbox"] {
  margin-right: 0.75em;
  margin-left: -1.5em;
  vertical-align: middle;
  pointer-events: none;
  width: 16px;
  height: 16px;
}

.markdown-body .task-list-item {
  list-style-type: none !important;
}

.markdown-body .task-list-item > input[type="checkbox"] {
  margin-right: 0.75em;
  margin-left: -1.5em;
  vertical-align: middle;
  pointer-events: none;
  width: 16px;
  height: 16px;
}

.markdown-body code {
  padding: 0.2em 0.4em;
  margin: 0;
  font-size: 85%;
  border-radius: 6px;
  background-color: rgba(175, 184, 193, 0.2);
  color: #24292f;
  font-family: ui-monospace, monospace;
  white-space: pre-wrap;
}

.markdown-body pre {
  padding: 16px;
  overflow: auto;
  font-size: 85%;
  line-height: 1.45;
  border-radius: 6px;
  margin-top: 0;
  margin-bottom: 16px;
  background-color: #f6f8fa;
  color: #24292f;
}

.markdown-body pre code {
  display: inline-block;
  padding: 0;
  margin: 0;
  overflow: visible;
  line-height: inherit;
  word-wrap: normal;
  background-color: transparent;
  border: 0;
}

.markdown-body a {
  text-decoration: none;
  color: #0969da;
}

.markdown-body a:hover {
  text-decoration: underline;
}

.markdown-body table {
  border-spacing: 0;
  border-collapse: collapse;
  display: block;
  width: max-content;
  max-width: 100%;
  overflow: auto;
}

.markdown-body table thead {
  background-color: #f6f8fa;
}

.markdown-body table th, .markdown-body table td {
  padding: 6px 13px;
  border: 1px solid #d0d7de;
}

.markdown-body blockquote {
  padding: 0 1em;
  border-left: 0.25em solid #d0d7de;
  margin: 0 0 16px 0;
  color: #57606a;
}

.markdown-body hr {
  height: 0.25em;
  padding: 0;
  margin: 24px 0;
  border: 0;
  background-color: #d0d7de;
}

.markdown-body img {
  max-width: 100%;
  box-sizing: content-box;
}

/* Rendered in place of the document when the marked CDN does not load. Its own
   rule rather than an inline style so a contrast mode can reach it. */
.markdown-error {
  color: #e53e3e;
  padding: 1rem;
}

/* Dark theme */
@media (prefers-color-scheme: dark) {
  .markdown-body {
    color: #c9d1d9;
    background-color: #0d1117;
  }

  .markdown-body h1, .markdown-body h2 {
    border-bottom-color: #21262d;
  }

  .markdown-body code {
    background-color: rgba(110, 118, 129, 0.4);
    color: #c9d1d9;
  }

  .markdown-body pre {
    background-color: #161b22;
    color: #c9d1d9;
  }

  .markdown-body a {
    color: #58a6ff;
  }

  .markdown-body table thead {
    background-color: #161b22;
  }

  .markdown-body table th, .markdown-body table td {
    border-color: #30363d;
  }

  .markdown-body blockquote {
    border-left-color: #3b434b;
    color: #8b949e;
  }

  .markdown-body hr {
    background-color: #21262d;
  }
}

/* Scrollbar */
::-webkit-scrollbar { height: 0.1em; width: 0.5rem; }
::-webkit-scrollbar-thumb { background-color: rgba(0,0,0,0.1); border-radius: 9999px; }
::-webkit-scrollbar-track { background-color: transparent; border-radius: 9999px; }
@media (prefers-color-scheme: dark) {
  ::-webkit-scrollbar-thumb { background-color: hsla(0,0%,100%,0.1); }
}
* { scrollbar-width: thin; scrollbar-color: rgba(0,0,0,0.1) transparent; }
@media (prefers-color-scheme: dark) {
  * { scrollbar-color: hsla(0,0%,100%,0.1) transparent; }
}
`;function E(e){return e.replace(/\\/g,`\\\\`).replace(/`/g,"\\`").replace(/\$/g,`\\$`).replace(/<\/script/gi,`<\\/script`)}var D=`https://cdn.jsdelivr.net/npm/marked@15.0.12/marked.min.js`,O=`sha384-948ahk4ZmxYVYOc+rxN1H2gM1EJ2Duhp7uHtZ4WSLkV4Vtx5MUqnV+l7u9B+jFv+`,k=`const SAFE_PROTOCOLS = new Set(['http:', 'https:', 'mailto:', 'tel:']);
const isSafeUrl = (url) => {
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/') || trimmed.startsWith('#') || trimmed.startsWith('.')) return true;
  try { return SAFE_PROTOCOLS.has(new URL(trimmed).protocol); } catch(e) { return false; }
};`;function A(e){let t=e?y:b,n=(e,n)=>{let r=t[e]?.trim().split(/\s+/).map(Number);return r?.length!==3||r.some(Number.isNaN)?n:`#${r.map(e=>e.toString(16).padStart(2,`0`)).join(``)}`},r=n(`rgb-surface-primary`,e?`#000000`:`#ffffff`),i=n(`rgb-text-primary`,e?`#ffffff`:`#000000`),a=n(`rgb-link`,e?`#8cc8ff`:`#0000cc`),o=n(`rgb-border-medium`,i);return`
.markdown-body { color: ${i}; background-color: ${r}; }
body { background-color: ${r}; }
.markdown-body h1, .markdown-body h2 { border-bottom-color: ${o}; }
.markdown-body a, .markdown-body a:hover { color: ${a}; text-decoration: underline; }
.markdown-body table th, .markdown-body table td { border-color: ${o}; }
.markdown-body table thead { background-color: ${r}; }
.markdown-body blockquote { border-left-color: ${o}; color: ${i}; }
.markdown-body hr { background-color: ${o}; }
.markdown-body code, .markdown-body pre { color: ${i}; background-color: ${n(`rgb-surface-secondary`,r)}; }
.markdown-body pre { border: 1px solid ${o}; }
::-webkit-scrollbar-thumb { background-color: ${i}; }
* { scrollbar-color: ${i} ${r}; }
.markdown-error { color: ${n(`rgb-text-destructive`,e?`#ff8f8f`:`#a10000`)}; }
`}function j(e,t=``){return`<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Markdown Preview</title>
<style>${T}${t}</style>
</head>
<body>
<div class="markdown-body" id="content" style="padding:2rem;margin:1rem;min-height:100vh"></div>
<script src="${D}" integrity="${O}" crossorigin="anonymous"><\/script>
<script>
if (typeof marked === 'undefined') {
  document.getElementById('content').innerHTML =
    '<p class="markdown-error">Markdown renderer failed to load. Check network connectivity.</p>';
} else {
${k}
marked.use({
  gfm: true,
  breaks: true,
  tokenizer: {
    del(src) {
      if (!src.startsWith('~~')) return undefined;
      return false;
    }
  },
  renderer: {
    html() { return ''; },
    link(token) {
      if (!isSafeUrl(token.href || '')) return '';
      return false; // fall through to marked's default link renderer
    },
    image(token) {
      if (!isSafeUrl(token.href || '')) return '';
      return false; // fall through to marked's default image renderer
    }
  }
});
document.getElementById('content').innerHTML = marked.parse(\`${E(e.replace(/^( {2})(-|\d+\.)/gm,`    $2`))}\`);
}
<\/script>
</body>
</html>`}var M=(e,t=!1,n=!1)=>{let r=e||`# No content provided`;return{"content.md":r,"index.html":j(r,n?A(t):``)}};function N({artifact:e}){let{resolvedMode:t,highContrast:n}=(0,C.useContext)(v),r=t===`dark`,[i,a]=(0,C.useMemo)(()=>{let t=_(e.type??``);if(g(t,e.language).includes(`mermaid`))return[`diagram.mmd`,te(e.content??``,r,n)];if(t===d.CODE){let t=e.language??ne(e.title);return[`content.md`,M(m(e.content??``,t),r,n)]}if(t===d.MARKDOWN||t===d.PLAIN_TEXT)return[`content.md`,M(e.content??``,r,n)];if(t===d.DOCX||t===d.SPREADSHEET||t===d.PRESENTATION){let t=e.content??``;return[`index.html`,{"index.html":n?w(t,r):t}]}if(h(t))return[o(t),f(e.content??``)];let i=o(t,e.language);return[i,x({[i]:e.content})]},[e.type,e.content,e.language,e.title,r,n]);return{files:a,fileKey:i,template:(0,C.useMemo)(()=>p(e.type??``,e.language),[e.type,e.language]),sharedProps:(0,C.useMemo)(()=>ee(e.type??``),[e.type]),deriveFiles:(0,C.useMemo)(()=>h(e.type??``)?f:void 0,[e.type])}}var ce=e(S(),1),le=n(),ue=`C:/Users/joys0/.gemini/antigravity/brain/057e7a42-7a67-43da-8ba3-4d710005d360/scratch/LibreChat/client/src/components/Artifacts/ArtifactCodeEditor.tsx`,de=13,P={javascript:`javascript`,typescript:`typescript`,python:`python`,css:`css`,json:`json`,markdown:`markdown`,html:`html`,xml:`xml`,sql:`sql`,yaml:`yaml`,shell:`shell`,bash:`shell`,tsx:`typescript`,jsx:`javascript`,c:`c`,cpp:`cpp`,java:`java`,go:`go`,rust:`rust`,kotlin:`kotlin`,swift:`swift`,php:`php`,ruby:`ruby`,r:`r`,lua:`lua`,scala:`scala`,perl:`perl`},F={"text/html":`html`,"application/vnd.react":`typescript`,"text/markdown":`markdown`,"text/plain":`plaintext`,"application/vnd.mermaid":`markdown`},fe=`librechat-high-contrast-light`,I=`librechat-high-contrast-dark`,L=`#1e1e1e`,R=(e,t)=>{let n=e[t];if(n==null)throw Error(`Missing Monaco theme token: ${t}`);let r=n.split(/\s+/).map(e=>Number(e));if(r.length!==3||r.some(e=>!Number.isInteger(e)))throw Error(`Invalid Monaco theme token: ${t}`);return`#${r.map(e=>e.toString(16).padStart(2,`0`)).join(``)}`},z=(e,t,n)=>{let r=t=>R(e,t),i=e=>r(e).slice(1);return{base:t,inherit:!1,rules:[{token:``,foreground:i(`rgb-syntax-text`)},{token:`identifier`,foreground:i(`rgb-syntax-text`)},{token:`comment`,foreground:i(`rgb-syntax-comment`)},{token:`meta`,foreground:i(`rgb-syntax-meta`)},{token:`annotation`,foreground:i(`rgb-syntax-meta`)},{token:`delimiter`,foreground:i(`rgb-syntax-meta`)},{token:`predefined`,foreground:i(`rgb-syntax-builtin`)},{token:`class`,foreground:i(`rgb-syntax-builtin`)},{token:`keyword`,foreground:i(`rgb-syntax-keyword`)},{token:`literal`,foreground:i(`rgb-syntax-keyword`)},{token:`string`,foreground:i(`rgb-syntax-string`)},{token:`regexp`,foreground:i(`rgb-syntax-string`)},{token:`variable`,foreground:i(`rgb-syntax-attr`)},{token:`number`,foreground:i(`rgb-syntax-attr`)},{token:`type`,foreground:i(`rgb-syntax-attr`)},{token:`attribute.name`,foreground:i(`rgb-syntax-attr`)},{token:`tag`,foreground:i(`rgb-syntax-title`)},{token:`symbol`,foreground:i(`rgb-syntax-title`)}],colors:{"editor.background":r(n),"editor.foreground":r(`rgb-syntax-text`),"editorLineNumber.foreground":r(`rgb-text-secondary`),"editorLineNumber.activeForeground":r(`rgb-text-primary`),"editorCursor.foreground":r(`rgb-ring-primary`),"editor.selectionBackground":r(`rgb-text-primary`),"editor.selectionForeground":r(`rgb-surface-primary`),"editor.inactiveSelectionBackground":r(`rgb-surface-hover-alt`),"editor.selectionHighlightBackground":r(`rgb-surface-hover-alt`),"editor.lineHighlightBackground":r(`rgb-surface-hover`),"editor.findMatchBackground":r(`rgb-surface-hover-alt`),"editor.findMatchBorder":r(`rgb-border-heavy`),"editor.findMatchHighlightBackground":r(`rgb-surface-hover-alt`),"editorWidget.background":r(`rgb-surface-dialog`),"editorWidget.border":r(`rgb-border-medium`),"input.background":r(`rgb-surface-primary`),"input.foreground":r(`rgb-text-primary`),"input.border":r(`rgb-border-medium`),focusBorder:r(`rgb-ring-primary`),"editorIndentGuide.background1":r(`rgb-border-light`),"editorIndentGuide.activeBackground1":r(`rgb-border-heavy`),"scrollbarSlider.background":r(`rgb-border-light`),"scrollbarSlider.hoverBackground":r(`rgb-border-heavy`),"scrollbarSlider.activeBackground":r(`rgb-border-xheavy`)}}},B=z(b,`vs`,`rgb-surface-primary-alt`),V=z(y,`vs-dark`,`rgb-presentation`),pe={theme:`vs-dark`,background:L},me={theme:fe,background:B.colors[`editor.background`]},he={theme:I,background:V.colors[`editor.background`]};function ge(e,t){return t&&P[t]?P[t]:F[_(e??``)]??`plaintext`}function H(e){return e.index==null?null:{artifactId:e.id,messageId:e.messageId??``,index:e.index}}function U(e,t){return e.artifactId===t.artifactId&&e.messageId===t.messageId&&e.index===t.index}function _e(e,t){return e.messageId===t.messageId&&e.index===t.index}var W=function({artifact:e,monacoRef:t,readOnly:n}){let{showToast:o}=ie(),d=ae(),{resolvedMode:f,highContrast:ee}=(0,C.useContext)(v),{isSubmitting:p}=l(),m=(n??!1)||p,{currentCode:h,codeArtifactId:te,retainedCode:ne,setCurrentCode:g,rejectedCode:_,setRejectedCode:y,clearCode:b,codeSession:x,typedCode:S,draftBases:w,savedContent:T}=r(),E=te===e.id?h:ne[e.id],[D,O]=(0,C.useState)(null),{isMutating:k}=u(),A=(0,C.useRef)(e),j=(0,C.useRef)(k),M=(0,C.useRef)(D),N=(0,C.useRef)(g),P=(0,C.useRef)(_),F=(0,C.useRef)(null),L=(0,C.useRef)(()=>{}),R=(0,C.useRef)(E),z=(0,C.useRef)(x.current),W=(0,C.useRef)(null),G=(0,C.useRef)(E??null),K=(0,C.useRef)(null),ve=()=>x.current!==z.current,ye=e=>S.current[e.artifactId]??e.code,be=oe({onMutate:e=>{j.current=!0,M.current=e.updated,O(e.updated)},onSuccess:(e,t)=>{M.current=null;let n=W.current??A.current.id,r=e.artifactRevisions?.[t.index],i=w.current[n];if(i&&i!==`conflict`&&i.revision===t.revision&&r!=null&&(i.code===t.updated?delete w.current[n]:w.current[n]={...i,original:t.updated,revision:r}),s(T,n,t.original,t.updated,r),ve())return;let a=F.current;F.current=null,O(null),y(void 0,n);let o=H(A.current);if(a==null||o==null||!U(a,o))return;let c=ye(a),l=_e(a,t)?t.updated:a.original;c.length>0&&c.trim()!==l.trim()&&(N.current(c,A.current.id),L.current(c,l))},onError:e=>{let t=M.current;if(M.current=null,ve())return;let n=a(e),r=W.current??A.current.id,i=w.current[r],s=i!=null&&i!==`conflict`&&A.current.id===r&&A.current.content!==i.original;if(n===409||n===400&&s){w.current[r]=`conflict`,A.current.id===r&&Z.cancel(),F.current?.artifactId===r&&(F.current=null),O(null),o({status:`error`,message:d(`com_ui_artifact_save_conflict`)});return}let c=F.current;F.current=null,n===400&&t!=null&&y(t,r),O(null);let l=H(A.current);if(c==null||l==null||!U(c,l))return;let u=ye(c);u.length>0&&u.trim()!==c.original.trim()&&(N.current(u,A.current.id),L.current(u,c.original))}}),xe=(0,C.useRef)(be),q=(0,C.useRef)(e.content??``),J=(0,C.useRef)(e.id),Se=(0,C.useRef)(e.revision),Ce=(0,C.useRef)(m);A.current=e,j.current=k,M.current=D,xe.current=be,N.current=g,P.current=_,R.current=E,L.current=(0,C.useCallback)((e,t)=>{let n=A.current,r=H(n),i=w.current[n.id];if(m||r==null||i===`conflict`||e.length===0)return;let a=i?.original??(n.revision==null?t:void 0)??c(T,n.id,n.content,n.revision)??``;if(G.current!==e&&(K.current=G.current),j.current){F.current={...r,code:e,original:a};return}let o=e.trim()!==a.trim(),s=M.current==null||e.trim()!==M.current.trim();if(!o||!s)return;let l=P.current[n.id];(l==null||e.trim()!==l.trim())&&(z.current=x.current,W.current=r.artifactId,N.current(e,n.id),xe.current.mutate({...n.revision!=null&&{revision:i?.revision??Math.max(n.revision,T.current[n.id]?.revision??0)},index:r.index,messageId:r.messageId,original:a,updated:e}))},[x,w,m,T]);let Y=(0,C.useRef)(null),X=(0,C.useCallback)((e,t,n=!1)=>{let r=e.getModel();if(!r||r.getValue()===t)return;let i=n?e.saveViewState():null;Y.current=t,r.setValue(t),i&&e.restoreViewState(i)},[]),Z=(0,C.useMemo)(()=>(0,ce.default)(e=>{L.current(e)},500),[]);(0,C.useEffect)(()=>()=>Z.cancel(),[e.id,Z]),(0,C.useEffect)(()=>{let n=Ce.current&&!m;if(Ce.current=m,!n||e.id!==J.current)return;let r=R.current,a=r!=null&&!i(T,e.id,r)?r:void 0,o=a??e.content,s=t.current;s&&o!=null&&(X(s,o),q.current=o),a!=null&&(K.current=G.current,L.current(a))},[m,e.id,e.content,T,t,X]),(0,C.useEffect)(()=>{if(k||m)return;let e=F.current;if(e!=null){F.current=null;let t=H(A.current);if(t!=null&&U(e,t)){let n=c(T,t.artifactId,A.current.content,A.current.revision)??e.original,r=S.current[e.artifactId]??e.code;if(r.length>0&&r.trim()!==n.trim()){N.current(r,A.current.id),L.current(r,n);return}}}let n=G.current;if(n==null||K.current===n||A.current.id!==J.current)return;let r=H(A.current),a=c(T,A.current.id,A.current.content,A.current.revision)??``;if(n===a)return;K.current=n;let o=t.current;if(i(T,A.current.id,n)){b(A.current.id),q.current=a,o&&X(o,a);return}q.current=n,o&&X(o,n);let s=P.current[A.current.id];(r==null||s==null||n.trim()!==s.trim())&&L.current(n,a)},[k,m,T,S,b,t,X]),(0,C.useEffect)(()=>{c(T,e.id,e.content,e.revision)},[e.id,e.content,e.revision,T]),(0,C.useEffect)(()=>{let n=t.current;if(!n||!m)return;let r=e.content??``,i=q.current;if(r===i)return;let a=n.getModel();if(a){if(r.startsWith(i)&&i.length>0){let e=r.slice(i.length),t=a.getPositionAt(a.getValueLength());a.applyEdits([{range:{startLineNumber:t.lineNumber,startColumn:t.column,endLineNumber:t.lineNumber,endColumn:t.column},text:e}])}else a.setValue(r);q.current=r,n.revealLine(a.getLineCount())}},[e.content,m,t]),(0,C.useEffect)(()=>{let n=e.id!==J.current,r=e.revision!=null&&e.revision!==Se.current&&e.revision===T.current[e.id]?.revision;if(J.current=e.id,Se.current=e.revision,!n&&(m||r))return;n&&(F.current=null,K.current=G.current);let a=c(T,e.id,e.content,e.revision),o=R.current!=null&&R.current!==a&&i(T,e.id,R.current);o&&(b(e.id),K.current=G.current);let s=o?void 0:R.current;if(s!=null&&!n)return;let l=s??a;q.current=l??``;let u=t.current;u&&l!=null&&X(u,l,!n),s!=null&&L.current(s)},[e.id,e.content,e.revision,m,T,b,t,X]);let we=(0,C.useCallback)(e=>{if(e===void 0)return;let t=Y.current;if(Y.current=null,m||(q.current=e,t!=null&&e===t))return;let n=A.current,r=w.current[n.id];n.revision==null?delete w.current[n.id]:w.current[n.id]=r&&r!==`conflict`?{...r,code:e}:{original:c(T,n.id,n.content,n.revision)??``,revision:Math.max(n.revision,T.current[n.id]?.revision??0),code:e},g(e,n.id),K.current=G.current,S.current[n.id]=e,e.length>0?Z(e):(Z.cancel(),F.current=null)},[S,w,m,Z,T,g]),Te=(0,C.useCallback)(e=>{e.editor.defineTheme(fe,B),e.editor.defineTheme(I,V);let{typescriptDefaults:t,javascriptDefaults:n,JsxEmit:r}=e.languages.typescript,i={noSemanticValidation:!0,noSyntaxValidation:!0},a={allowNonTsExtensions:!0,allowJs:!0,jsx:r.React};t.setDiagnosticsOptions(i),n.setDiagnosticsOptions(i),t.setCompilerOptions(a),n.setCompilerOptions(a)},[]),Ee=(0,C.useCallback)(n=>{if(t.current=n,q.current=n.getModel()?.getValue()??e.content??``,m){let e=n.getModel();e&&n.revealLine(e.getLineCount())}},[t]),De=ge(e.type,e.language),Q=pe;ee&&(Q=f===`dark`?he:me);let $=re(),Oe=(0,C.useMemo)(()=>({readOnly:m,minimap:{enabled:!1},lineNumbers:`on`,scrollBeyondLastLine:!1,fontSize:Math.round(de*$),tabSize:2,wordWrap:`on`,automaticLayout:!0,padding:{top:8},renderLineHighlight:m?`none`:`line`,cursorStyle:m?`underline-thin`:`line`,scrollbar:{vertical:`visible`,horizontal:`auto`,verticalScrollbarSize:8,horizontalScrollbarSize:8,useShadows:!1,alwaysConsumeMouseWheel:!1},overviewRulerLanes:0,hideCursorInOverviewRuler:!0,overviewRulerBorder:!1,folding:!1,glyphMargin:!1,colorDecorators:!m,occurrencesHighlight:m?`off`:`singleFile`,selectionHighlight:!m,renderValidationDecorations:m?`off`:`editable`,quickSuggestions:!m,suggestOnTriggerCharacters:!m,parameterHints:{enabled:!m},hover:{enabled:m?`off`:`on`},matchBrackets:m?`never`:`always`}),[m,$]);return e.content?(0,le.jsxDEV)(`div`,{className:`h-full w-full`,style:{backgroundColor:Q.background},children:(0,le.jsxDEV)(se,{height:`100%`,language:m?`plaintext`:De,theme:Q.theme,defaultValue:E??e.content,onChange:we,beforeMount:Te,onMount:Ee,options:Oe},void 0,!1,{fileName:ue,lineNumber:946,columnNumber:7},this)},void 0,!1,{fileName:ue,lineNumber:945,columnNumber:5},this):null};export{N as n,W as t};
//# sourceMappingURL=ArtifactCodeEditor.VTtoIeMb.js.map