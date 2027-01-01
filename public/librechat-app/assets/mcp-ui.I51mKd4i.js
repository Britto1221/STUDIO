import{o as e,r as t}from"./rolldown-runtime.BCiCTKAo.js";import{S as n}from"./markdown-processing.CuU4E4cf.js";import{y as r}from"./tanstack-vendor.SZ01h9LX.js";var i=t({UIResourceRenderer:()=>$,basicComponentLibrary:()=>Q,remoteButtonDefinition:()=>Qe,remoteCardDefinition:()=>Ze,remoteImageDefinition:()=>tt,remoteStackDefinition:()=>et,remoteTextDefinition:()=>$e}),a=n(),o=e(r(),1),s=Object.defineProperty,c=e=>{throw TypeError(e)},l=(e,t,n)=>t in e?s(e,t,{enumerable:!0,configurable:!0,writable:!0,value:n}):e[t]=n,u=(e,t,n)=>l(e,typeof t==`symbol`?t:t+``,n),d=(e,t,n)=>t.has(e)||c(`Cannot `+n),f=(e,t,n)=>(d(e,t,`read from private field`),n?n.call(e):t.get(e)),p=(e,t,n)=>t.has(e)?c(`Cannot add the same private member more than once`):t instanceof WeakSet?t.add(e):t.set(e,n),m=(e,t,n,r)=>(d(e,t,`write to private field`),r?r.call(e,n):t.set(e,n),n),h=(e,t,n)=>(d(e,t,`access private method`),n);function g(e){let t;try{t=new URL(e)}catch(e){return console.error(`Error parsing URL:`,e),!1}return t.protocol===`http:`||t.protocol===`https:`}function ee(e,t){if(e.mimeType!==`text/html`&&e.mimeType!==`text/uri-list`)return{error:`Resource must be of type text/html (for HTML content) or text/uri-list (for URL content).`};if(e.mimeType===`text/uri-list`){let n=``;if(typeof e.text==`string`&&e.text.trim()!==``)n=e.text;else if(typeof e.blob==`string`)try{n=new TextDecoder().decode(Uint8Array.from(atob(e.blob),e=>e.charCodeAt(0)))}catch(e){return console.error(`Error decoding base64 blob for URL content:`,e),{error:`Error decoding URL from blob.`}}else return{error:`URL resource expects a non-empty text or blob field containing the URL.`};if(n.trim()===``)return{error:`URL content is empty.`};let r=n.split(`
`).map(e=>e.trim()).filter(e=>e&&!e.startsWith(`#`)&&g(e));if(r.length===0)return{error:`No valid URLs found in uri-list content.`};r.length>1&&console.warn(`Multiple URLs found in uri-list content. Using the first URL: "${r[0]}". Other URLs ignored:`,r.slice(1));let i=r[0];if(t&&t.trim()!==``)try{let e=new URL(t);if(typeof window<`u`&&e.host===window.location.host)console.error(`For security, the proxy origin must not be the same as the host origin. Using original URL instead.`);else return e.searchParams.set(`url`,i),{iframeSrc:e.toString(),iframeRenderMode:`src`}}catch(e){console.error(`Invalid proxy URL provided: "${t}". Falling back to direct URL.`,e instanceof Error?e.message:String(e))}return{iframeSrc:i,iframeRenderMode:`src`}}if(e.mimeType===`text/html`){if(typeof e.text==`string`)return{htmlString:e.text,iframeRenderMode:`srcDoc`};if(typeof e.blob==`string`)try{return{htmlString:new TextDecoder().decode(Uint8Array.from(atob(e.blob),e=>e.charCodeAt(0))),iframeRenderMode:`srcDoc`}}catch(e){return console.error(`Error decoding base64 blob for HTML content:`,e),{error:`Error decoding HTML content from blob.`}}return{error:`HTML resource requires text or blob content.`}}return{error:`Unsupported mimeType. Expected text/html or text/uri-list.`}}function _(e){if(typeof e.text==`string`&&e.text.trim()!==``)return{code:e.text};if(typeof e.blob==`string`)try{return{code:new TextDecoder().decode(Uint8Array.from(atob(e.blob),e=>e.charCodeAt(0)))}}catch(e){return console.error(`Error decoding base64 blob for remote DOM content:`,e),{error:`Error decoding remote DOM content from blob.`}}return{error:`Remote DOM resource requires non-empty text or blob content.`}}var v={UI_MESSAGE_RECEIVED:`ui-message-received`,UI_MESSAGE_RESPONSE:`ui-message-response`,UI_SIZE_CHANGE:`ui-size-change`,UI_LIFECYCLE_IFRAME_READY:`ui-lifecycle-iframe-ready`,UI_LIFECYCLE_IFRAME_RENDER_DATA:`ui-lifecycle-iframe-render-data`},te={WAIT_FOR_RENDER_DATA:`waitForRenderData`},y=({resource:e,onUIAction:t,style:n,proxy:r,iframeRenderData:i,autoResizeIframe:s,sandboxPermissions:c,iframeProps:l})=>{let u=(0,o.useRef)(null);(0,o.useImperativeHandle)(l?.ref,()=>u.current);let{error:d,iframeSrc:f,iframeRenderMode:p,htmlString:m}=(0,o.useMemo)(()=>ee(e,r),[e,r]),h=(0,o.useMemo)(()=>{if(f&&i){let e=new URL(f);return e.searchParams.set(te.WAIT_FOR_RENDER_DATA,`true`),e.toString()}return f},[f,i]),g=(0,o.useCallback)(e=>{var t;if(i){let t=e.currentTarget.contentWindow,n=h?new URL(h).origin:`*`;b(v.UI_LIFECYCLE_IFRAME_RENDER_DATA,t,n,void 0,{renderData:i})}(t=l?.onLoad)==null||t.call(l,e)},[i,h,l?.onLoad]);if((0,o.useEffect)(()=>{async function e(e){let{source:n,origin:r,data:a}=e;if(u.current&&n===u.current.contentWindow){if(a?.type===v.UI_LIFECYCLE_IFRAME_READY&&i){b(v.UI_LIFECYCLE_IFRAME_RENDER_DATA,n,r,void 0,{renderData:i});return}if(a?.type===v.UI_SIZE_CHANGE){let{width:e,height:t}=a.payload;if(s&&u.current){let n=(typeof s==`boolean`||s.height)&&t,r=(typeof s==`boolean`||s.width)&&e;n&&(u.current.style.height=`${t}px`),r&&(u.current.style.width=`${e}px`)}return}let e=a;if(!e)return;if(t){let i=e.messageId;b(v.UI_MESSAGE_RECEIVED,n,r,i);try{let a=await t(e);b(v.UI_MESSAGE_RESPONSE,n,r,i,{response:a})}catch(e){console.error(`Error handling UI action result in HTMLResourceRenderer:`,e),b(v.UI_MESSAGE_RESPONSE,n,r,i,{error:e})}}}}return window.addEventListener(`message`,e),()=>window.removeEventListener(`message`,e)},[t]),d)return(0,a.jsx)(`p`,{className:`text-red-500`,children:d});let _=(0,o.useMemo)(()=>p===`srcDoc`?ne(c??``,`allow-scripts`):ne(c??``,`allow-scripts allow-same-origin`),[c,p]);return p===`srcDoc`?m==null?d?null:(0,a.jsx)(`p`,{className:`text-orange-500`,children:`No HTML content to display.`}):(0,a.jsx)(`iframe`,{srcDoc:m,sandbox:_,style:{width:`100%`,height:`100%`,...n},title:`MCP HTML Resource (Embedded Content)`,...l,ref:u,onLoad:g}):p===`src`?h==null?d?null:(0,a.jsx)(`p`,{className:`text-orange-500`,children:`No URL provided for HTML resource.`}):(0,a.jsx)(`iframe`,{src:h,sandbox:_,style:{width:`100%`,height:`100%`,...n},title:`MCP HTML Resource (URL)`,...l,ref:u,onLoad:g}):(0,a.jsx)(`p`,{className:`text-gray-500`,children:`Initializing HTML resource display...`})};y.displayName=`HTMLResourceRenderer`;function b(e,t,n,r,i){let a=n&&n!==`null`?n:`*`;t?.postMessage({type:e,messageId:r??void 0,payload:i},a)}function ne(e,t){return[...new Set([...e.split(` `),...t.split(` `)])].filter(Boolean).map(e=>e.trim()).join(` `)}var re=1,ie=3,ae=8,oe=9,se=0,ce=1,le=2,ue=3,x=1,S=2,C=3,w=`~`;function de({call:e,insertChild:t,removeChild:n,updateText:r,updateProperty:i}){let a={[se]:t,[ce]:n,[le]:r,[ue]:i};return{call:e,mutate(e){for(let[t,...n]of e)a[t](...n)}}}var fe=class{constructor({retain:e,release:t,methods:n}={}){u(this,`root`,{id:w,type:oe,children:[],version:0,properties:{},attributes:{},eventListeners:{}}),u(this,`attached`,new Map([[w,this.root]])),u(this,`subscribers`,new Map),u(this,`parents`,new Map),u(this,`implementations`,new Map);let{attached:r,parents:i,subscribers:a}=this;this.connection=de({call:(e,t,...n)=>{let r=this.implementations.get(e)?.[t];if(typeof r!=`function`)throw Error(`Node ${e} does not implement the ${t}() method`);return r(...n)},insertChild:(e,t,n)=>{let i=r.get(e),{children:a}=i,c=s(t,i);n===a.length?a.push(c):a.splice(n,0,c),i.version+=1,this.parents.set(t.id,i.id),o(i)},removeChild:(e,t)=>{let n=r.get(e),{children:i}=n,[a]=i.splice(t,1);a&&(n.version+=1,o(n),c(a))},updateProperty:(n,i,a,s=x)=>{let c=r.get(n);e?.(a);let l;switch(s){case x:l=c.properties;break;case S:l=c.attributes;break;case C:l=c.eventListeners}let u=l[i];l[i]=a,c.version+=1;let d;if(i===`slot`){let e=this.parents.get(n);d=e==null?e:r.get(e),d&&(d.version+=1)}o(c),d&&o(d),t?.(u)},updateText:(e,t)=>{let n=r.get(e);n.data=t,n.version+=1,o(n)}}),n&&this.implement(this.root,n);function o(e){let t=a.get(e.id);if(t)for(let n of t)n(e)}function s(t,n){let a;switch(t.type){case ie:case ae:{let{id:e,type:n,data:r}=t;a={id:e,type:n,data:r,version:0};break}case re:{let{id:n,type:r,element:i,children:o,properties:c,attributes:l,eventListeners:u}=t;e?.(c),e?.(u);let d=[];a={id:n,type:r,element:i,version:0,children:d,properties:{...c},attributes:{...l},eventListeners:{...u}};for(let e of o)d.push(s(e,a));break}default:throw Error(`Unknown node type: ${JSON.stringify(t)}`)}return r.set(a.id,a),i.set(a.id,n.id),a}function c(e){if(r.delete(e.id),i.delete(e.id),t&&(`properties`in e&&t(e.properties),`eventListeners`in e&&t(e.eventListeners)),`children`in e)for(let t of e.children)c(t)}}get({id:e}){return this.attached.get(e)}implement({id:e},t){t==null?this.implementations.delete(e):this.implementations.set(e,t)}subscribe({id:e},t,{signal:n}={}){let r=this.subscribers.get(e);r??(r=new Set,this.subscribers.set(e,r)),r.add(t),n?.addEventListener(`abort`,()=>{r.delete(t),r.size===0&&this.subscribers.delete(e)})}},pe=new WeakMap,T=new WeakMap,me=new WeakMap,he=class{constructor({root:e,retain:t,release:n,call:r,cache:i}={}){u(this,`attached`,new Map),this.root=e??document.createDocumentFragment();let{attached:a}=this,o=new Map;this.connection=de({call:(e,t,...n)=>{let i=e===w&&this.root.nodeType!==11?this.root:a.get(e);return r?r(i,t,...n):i[t](...n)},insertChild:(e,t,n)=>{let r=e===w?this.root:a.get(e),i=o.get(e);i&&clearTimeout(i),r.insertBefore(s(t),r.childNodes[n]||null)},removeChild:(e,t)=>{let n=(e===w?this.root:a.get(e)).childNodes[t];if(n.remove(),i!=null&&i.maxAge){let t=o.get(e);t&&clearTimeout(t);let r=setTimeout(()=>{c(n)},i.maxAge);o.set(e,r)}else c(n)},updateProperty:(e,r,i,o=x)=>{let s=a.get(e);t?.(i);let c=T.get(s),l=c[r];c[r]=i,E(s,r,i,o),n?.(l)},updateText:(e,t)=>{let n=a.get(e);n.data=t}});function s(e){let n=a.get(e.id);if(n)return n;let r;switch(e.type){case re:if(r=document.createElement(e.element),e.properties){T.set(r,e.properties);for(let n of Object.keys(e.properties)){let i=e.properties[n];t?.(i),E(r,n,i,x)}}else T.set(r,{});if(e.attributes)for(let n of Object.keys(e.attributes)){let i=e.attributes[n];t?.(i),E(r,n,i,S)}if(me.set(r,{}),e.eventListeners)for(let n of Object.keys(e.eventListeners)){let i=e.eventListeners[n];t?.(i),E(r,n,i,C)}for(let t of e.children)r.appendChild(s(t));break;case ie:r=document.createTextNode(e.data);break;case ae:r=document.createComment(e.data);break;default:throw Error(`Unknown node type: ${JSON.stringify(e)}`)}return pe.set(r,e.id),a.set(e.id,r),r}function c(e){let t=pe.get(e);t&&a.delete(t);let r=T.get(e);if(r&&n&&n(r),e instanceof Element)for(let t of e.childNodes)c(t)}}connect(e){let t=this.root;this.root=e,t.childNodes.forEach(t=>{e.appendChild(t)})}disconnect(){if(this.root.nodeType===11)return this.root;let e=this.root,t=new DocumentFragment;return this.root=t,e.childNodes.forEach(e=>{t.appendChild(e)}),t}};function E(e,t,n,r){switch(r){case x:e[t]=n;break;case S:n==null?e.removeAttribute(t):e.setAttribute(t,n);break;case C:{let r=me.get(e),i=r?.[t];if(i&&e.removeEventListener(t,i),n!=null){let i=t=>{var r;if(t.target!==e)return;let i=n(t.detail);(r=t.resolve)==null||r.call(t,i)};r&&(r[t]=i),e.addEventListener(t,i)}break}}}function D(e,t){let[n,r]=(0,o.useState)(()=>{let n=t.get(e);return{id:e.id,version:n?.version,value:n,receiver:t}}),i=n.value;if(n.receiver!==t||n.id!==e.id){let n=t.get(e);i=n,r({receiver:t,id:e.id,version:n?.version,value:i})}return(0,o.useDebugValue)(i),(0,o.useEffect)(()=>{let n=new AbortController,i=()=>{n.signal.aborted||r(n=>{let{id:r,version:i,receiver:a}=n,{id:o}=e;if(a!==t||r!==o)return n;let s=t.get(e),c=s?.version;return i===c?n:{receiver:t,value:s,id:o,version:c}})};return t.subscribe(e,i,{signal:n.signal}),i(),()=>{n.abort()}},[t,e.id]),i}function ge({remote:e,receiver:t}){let n=D(e,t);return n?(0,a.jsx)(a.Fragment,{children:n.data}):null}function O(e,{receiver:t,components:n}){switch(e.type){case 1:{let r=n.get(e.element);if(r==null)throw Error(`No component found for remote element: ${e.element}`);return(0,a.jsx)(r,{element:e,receiver:t,components:n},e.id)}case 3:return(0,a.jsx)(ge,{remote:e,receiver:t},e.id);case 8:return null;default:throw Error(`Unknown remote node type: ${String(e)}`)}}function _e(e,t){if(!e)return;let{children:n,properties:r,attributes:i,eventListeners:o}=e,s=[],c={...r,...i,children:s};if(t.eventProps)for(let[e,n]of Object.entries(t.eventProps)){let t=n?.event;if(t==null)continue;let r=o[t];r&&(c[e]=ve(r))}else for(let[e,t]of Object.entries(o))c[`on${e[0].toUpperCase()}${e.slice(1)}`]=ve(t);for(let e of n)if(e.type===1&&typeof e.attributes.slot==`string`){let n=e.attributes.slot,r=O(e,t);c[n]=c[n]?(0,a.jsxs)(a.Fragment,{children:[c[n],r]}):r}else s.push(O(e,t));return c}function ve(e){return function(...t){if(t.length===1&&t[0]instanceof Event){let n=t[0];return n.target===n.currentTarget?`detail`in n?e(n.detail):e():void 0}return e(...t)}}var ye=Symbol.for(`remote-dom.element`),be=Symbol.for(`remote-dom.element.attached`);function xe(e,{name:t,eventProps:n}={}){let r=(0,o.memo)(function({element:t,receiver:r,components:i}){let s=(0,o.useRef)(),c=D(t,r),l=c??t,u=l.id,d=_e(l,{receiver:r,components:i,eventProps:n});if(d[ye]=l,d[be]=c!=null,s.current==null){let e={id:u,receiver:r};e.instanceRef=Se(e),s.current=e}return s.current.id=u,s.current.receiver=r,(0,o.useEffect)(()=>{let e={id:u};return r.implement(e,s.current?.instanceRef.current),()=>{r.implement(e,null)}},[u,r]),(0,a.jsx)(e,{ref:s.current.instanceRef,...d})});return r.displayName=t??`RemoteComponentRenderer(${e.displayName??e.name??`Component`})`,r}function Se(e){let t=null;return{get current(){return t},set current(n){t=n,e.receiver.implement(e,n)}}}function Ce(e){let{receiver:t}=e,{children:n}=D(t.root,t);return(0,a.jsx)(a.Fragment,{children:n.map(t=>O(t,e))})}var we=`<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
</head>
<body>
  <div id="root"></div>
  <script>
"use strict";
(() => {
  var __defProp = Object.defineProperty;
  var __typeError = (msg) => {
    throw TypeError(msg);
  };
  var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
  var __publicField = (obj, key, value) => __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);
  var __accessCheck = (obj, member, msg) => member.has(obj) || __typeError("Cannot " + msg);
  var __privateGet = (obj, member, getter) => (__accessCheck(obj, member, "read from private field"), getter ? getter.call(obj) : member.get(obj));
  var __privateAdd = (obj, member, value) => member.has(obj) ? __typeError("Cannot add the same private member more than once") : member instanceof WeakSet ? member.add(obj) : member.set(obj, value);
  var __privateSet = (obj, member, value, setter) => (__accessCheck(obj, member, "write to private field"), setter ? setter.call(obj, value) : member.set(obj, value), value);
  var __privateMethod = (obj, member, method) => (__accessCheck(obj, member, "access private method"), method);

  // ../../../node_modules/.pnpm/@remote-dom+core@1.8.1_@preact+signals-core@1.10.0/node_modules/@remote-dom/core/build/esm/elements/RemoteEvent.mjs
  var RemoteEvent = class extends CustomEvent {
    /**
     * The last value received from a \`respondWith()\` call.
     */
    /**
     * Provides the \`response\` value to be sent as the return value for
     * the remote property function that triggered this event.
     */
    respondWith(response) {
      this.response = response;
    }
  };

  // ../../../node_modules/.pnpm/@remote-dom+core@1.8.1_@preact+signals-core@1.10.0/node_modules/@remote-dom/core/build/esm/constants.mjs
  var MUTATION_TYPE_INSERT_CHILD = 0;
  var MUTATION_TYPE_REMOVE_CHILD = 1;
  var MUTATION_TYPE_UPDATE_TEXT = 2;
  var MUTATION_TYPE_UPDATE_PROPERTY = 3;
  var UPDATE_PROPERTY_TYPE_PROPERTY = 1;
  var UPDATE_PROPERTY_TYPE_ATTRIBUTE = 2;
  var UPDATE_PROPERTY_TYPE_EVENT_LISTENER = 3;
  var ROOT_ID = "~";

  // ../../../node_modules/.pnpm/@remote-dom+core@1.8.1_@preact+signals-core@1.10.0/node_modules/@remote-dom/core/build/esm/elements/internals.mjs
  var REMOTE_CONNECTIONS = /* @__PURE__ */ new WeakMap();
  var REMOTE_IDS = /* @__PURE__ */ new WeakMap();
  var id = 0;
  function remoteId(node) {
    let remoteID = REMOTE_IDS.get(node);
    if (remoteID == null) {
      remoteID = String(id++);
      REMOTE_IDS.set(node, remoteID);
    }
    return remoteID;
  }
  var REMOTE_PROPERTIES = /* @__PURE__ */ new WeakMap();
  function remoteProperties(node) {
    return REMOTE_PROPERTIES.get(node);
  }
  var REMOTE_ATTRIBUTES = /* @__PURE__ */ new WeakMap();
  function remoteAttributes(node) {
    let attributes = REMOTE_ATTRIBUTES.get(node);
    if (attributes != null) return attributes;
    if (!(node instanceof Element) || node.tagName.includes("-")) return void 0;
    attributes = {};
    for (const {
      name,
      value
    } of node.attributes) {
      attributes[name] = value;
    }
    return attributes;
  }
  var REMOTE_EVENT_LISTENERS = /* @__PURE__ */ new WeakMap();
  function remoteEventListeners(node) {
    return REMOTE_EVENT_LISTENERS.get(node);
  }
  function updateRemoteElementProperty(node, property, value) {
    let properties = REMOTE_PROPERTIES.get(node);
    if (properties == null) {
      properties = {};
      REMOTE_PROPERTIES.set(node, properties);
    }
    if (properties[property] === value) return;
    properties[property] = value;
    const connection = REMOTE_CONNECTIONS.get(node);
    if (connection == null) return;
    connection.mutate([[MUTATION_TYPE_UPDATE_PROPERTY, remoteId(node), property, value, UPDATE_PROPERTY_TYPE_PROPERTY]]);
  }
  function updateRemoteElementAttribute(node, attribute, value) {
    let attributes = REMOTE_ATTRIBUTES.get(node);
    if (attributes == null) {
      attributes = {};
      REMOTE_ATTRIBUTES.set(node, attributes);
    }
    if (attributes[attribute] === value) return;
    if (value == null) {
      delete attributes[attribute];
    } else {
      attributes[attribute] = String(value);
    }
    const connection = REMOTE_CONNECTIONS.get(node);
    if (connection == null) return;
    connection.mutate([[MUTATION_TYPE_UPDATE_PROPERTY, remoteId(node), attribute, value, UPDATE_PROPERTY_TYPE_ATTRIBUTE]]);
  }
  function updateRemoteElementEventListener(node, event, listener) {
    let eventListeners = REMOTE_EVENT_LISTENERS.get(node);
    if (eventListeners == null) {
      eventListeners = {};
      REMOTE_EVENT_LISTENERS.set(node, eventListeners);
    }
    if (eventListeners[event] === listener) return;
    if (listener == null) {
      delete eventListeners[event];
    } else {
      eventListeners[event] = listener;
    }
    const connection = REMOTE_CONNECTIONS.get(node);
    if (connection == null) return;
    connection.mutate([[MUTATION_TYPE_UPDATE_PROPERTY, remoteId(node), event, listener, UPDATE_PROPERTY_TYPE_EVENT_LISTENER]]);
  }
  function connectRemoteNode(node, connection) {
    const existingConnection = REMOTE_CONNECTIONS.get(node);
    if (existingConnection === connection) return;
    REMOTE_CONNECTIONS.set(node, connection);
    if (node.childNodes) {
      for (let i = 0; i < node.childNodes.length; i++) {
        connectRemoteNode(node.childNodes[i], connection);
      }
    }
  }
  function disconnectRemoteNode(node) {
    const existingConnection = REMOTE_CONNECTIONS.get(node);
    if (existingConnection == null) return;
    REMOTE_CONNECTIONS.delete(node);
    if (node.childNodes) {
      for (let i = 0; i < node.childNodes.length; i++) {
        disconnectRemoteNode(node.childNodes[i]);
      }
    }
  }
  function serializeRemoteNode(node) {
    const {
      nodeType
    } = node;
    switch (nodeType) {
      // Element
      case 1: {
        return {
          id: remoteId(node),
          type: nodeType,
          element: node.localName,
          properties: cloneMaybeObject(remoteProperties(node)),
          attributes: cloneMaybeObject(remoteAttributes(node)),
          eventListeners: cloneMaybeObject(remoteEventListeners(node)),
          children: Array.from(node.childNodes).map(serializeRemoteNode)
        };
      }
      // TextNode
      case 3:
      // Comment
      // eslint-disable-next-line no-fallthrough
      case 8: {
        return {
          id: remoteId(node),
          type: nodeType,
          data: node.data
        };
      }
      default: {
        throw new Error(\`Cannot serialize node of type \${node.nodeType} (\${typeof node.nodeType})\`);
      }
    }
  }
  function cloneMaybeObject(maybeObject) {
    return maybeObject ? {
      ...maybeObject
    } : void 0;
  }
  function callRemoteElementMethod(node, method, ...args) {
    const id2 = REMOTE_IDS.get(node);
    const connection = REMOTE_CONNECTIONS.get(node);
    if (id2 == null || connection == null) {
      throw new Error(\`Cannot call method \${method} on an unconnected node\`);
    }
    return connection.call(id2, method, ...args);
  }

  // ../../../node_modules/.pnpm/@remote-dom+core@1.8.1_@preact+signals-core@1.10.0/node_modules/@remote-dom/core/build/esm/elements/RemoteElement.mjs
  var EMPTY_DEFINITION = Object.freeze({});
  var RemoteElement = class extends HTMLElement {
    static get observedAttributes() {
      return this.finalize().__observedAttributes;
    }
    /**
     * The resolved property definitions for this remote element.
     */
    static get remotePropertyDefinitions() {
      return this.finalize().__remotePropertyDefinitions;
    }
    /**
     * The resolved attribute definitions for this remote element.
     */
    static get remoteAttributeDefinitions() {
      return this.finalize().__remoteAttributeDefinitions;
    }
    /**
     * The resolved event listener definitions for this remote element.
     */
    static get remoteEventDefinitions() {
      return this.finalize().__remoteEventDefinitions;
    }
    /**
     * The resolved slot definitions for this remote element.
     */
    static get remoteSlotDefinitions() {
      return this.finalize().__remoteSlotDefinitions;
    }
    /**
     * Creates a new definition for a property that will be synchronized between
     * this remote element and its host representation.
     */
    static createProperty(name, definition) {
      saveRemoteProperty(name, definition, this.observedAttributes, this.remotePropertyDefinitions, this.__attributeToPropertyMap, this.__eventToPropertyMap);
    }
    /**
     * Consumes all the static members defined on the class and converts them
     * into the internal representation used to handle properties, attributes,
     * and event listeners.
     */
    static finalize() {
      if (this.hasOwnProperty("__finalized")) {
        return this;
      }
      this.__finalized = true;
      const {
        slottable,
        remoteSlots,
        remoteProperties: remoteProperties2,
        remoteAttributes: remoteAttributes2,
        remoteEvents,
        remoteMethods
      } = this;
      const SuperConstructor = Object.getPrototypeOf(this);
      const observedAttributes = /* @__PURE__ */ new Set();
      if (slottable) observedAttributes.add("slot");
      const attributeToPropertyMap = /* @__PURE__ */ new Map();
      const eventToPropertyMap = /* @__PURE__ */ new Map();
      const remoteSlotDefinitions = /* @__PURE__ */ new Map();
      const remotePropertyDefinitions = /* @__PURE__ */ new Map();
      const remoteAttributeDefinitions = /* @__PURE__ */ new Map();
      const remoteEventDefinitions = /* @__PURE__ */ new Map();
      if (typeof SuperConstructor.finalize === "function") {
        SuperConstructor.finalize();
        SuperConstructor.observedAttributes.forEach((attribute) => {
          observedAttributes.add(attribute);
        });
        SuperConstructor.remotePropertyDefinitions.forEach((definition, property) => {
          remotePropertyDefinitions.set(property, definition);
        });
        SuperConstructor.remoteAttributeDefinitions.forEach((definition, event) => {
          remoteAttributeDefinitions.set(event, definition);
        });
        SuperConstructor.remoteEventDefinitions.forEach((definition, event) => {
          remoteEventDefinitions.set(event, definition);
        });
        SuperConstructor.remoteSlotDefinitions.forEach((definition, slot) => {
          remoteSlotDefinitions.set(slot, definition);
        });
      }
      if (remoteSlots != null) {
        const slotNames = Array.isArray(remoteSlots) ? remoteSlots : Object.keys(remoteSlots);
        slotNames.forEach((slotName) => {
          remoteSlotDefinitions.set(slotName, EMPTY_DEFINITION);
        });
      }
      if (remoteProperties2 != null) {
        if (Array.isArray(remoteProperties2)) {
          remoteProperties2.forEach((propertyName) => {
            saveRemoteProperty(propertyName, void 0, observedAttributes, remotePropertyDefinitions, attributeToPropertyMap, eventToPropertyMap);
          });
        } else {
          Object.keys(remoteProperties2).forEach((propertyName) => {
            saveRemoteProperty(propertyName, remoteProperties2[propertyName], observedAttributes, remotePropertyDefinitions, attributeToPropertyMap, eventToPropertyMap);
          });
        }
      }
      if (remoteAttributes2 != null) {
        remoteAttributes2.forEach((attribute) => {
          remoteAttributeDefinitions.set(attribute, EMPTY_DEFINITION);
          observedAttributes.add(attribute);
        });
      }
      if (remoteEvents != null) {
        if (Array.isArray(remoteEvents)) {
          remoteEvents.forEach((event) => {
            remoteEventDefinitions.set(event, EMPTY_DEFINITION);
          });
        } else {
          Object.keys(remoteEvents).forEach((event) => {
            remoteEventDefinitions.set(event, remoteEvents[event]);
          });
        }
      }
      if (remoteMethods != null) {
        if (Array.isArray(remoteMethods)) {
          for (const method of remoteMethods) {
            this.prototype[method] = function(...args) {
              return this.callRemoteMethod(method, ...args);
            };
          }
        } else {
          Object.assign(this, remoteMethods);
        }
      }
      Object.defineProperties(this, {
        __observedAttributes: {
          value: [...observedAttributes],
          enumerable: false
        },
        __remoteSlotDefinitions: {
          value: remoteSlotDefinitions,
          enumerable: false
        },
        __remotePropertyDefinitions: {
          value: remotePropertyDefinitions,
          enumerable: false
        },
        __remoteAttributeDefinitions: {
          value: remoteAttributeDefinitions,
          enumerable: false
        },
        __remoteEventDefinitions: {
          value: remoteEventDefinitions,
          enumerable: false
        },
        __attributeToPropertyMap: {
          value: attributeToPropertyMap,
          enumerable: false
        },
        __eventToPropertyMap: {
          value: eventToPropertyMap,
          enumerable: false
        }
      });
      return this;
    }
    // Just need to use these types so TS doesn’t lose track of them.
    /** @internal */
    /** @internal */
    /** @internal */
    /** @internal */
    constructor() {
      super();
      this.constructor.finalize();
      const propertyDescriptors = {};
      const initialPropertiesToSet = {};
      const prototype = Object.getPrototypeOf(this);
      const ThisClass = this.constructor;
      for (const [property, description] of ThisClass.remotePropertyDefinitions.entries()) {
        const aliasedName = description.name;
        if (prototype.hasOwnProperty(property)) {
          continue;
        }
        if (property === aliasedName) {
          initialPropertiesToSet[property] = description.default;
        }
        const propertyDescriptor = {
          configurable: true,
          enumerable: property === aliasedName,
          get: () => {
            return remoteProperties(this)?.[aliasedName];
          },
          set: (value) => {
            updateRemoteElementProperty(this, aliasedName, value);
          }
        };
        propertyDescriptors[property] = propertyDescriptor;
      }
      for (const [event, definition] of ThisClass.remoteEventDefinitions.entries()) {
        const propertyFromDefinition = definition.property ?? true;
        if (!propertyFromDefinition) continue;
        const property = propertyFromDefinition === true ? \`on\${event}\` : propertyFromDefinition;
        propertyDescriptors[property] = {
          configurable: true,
          enumerable: true,
          get: () => {
            return getRemoteEvents(this).properties.get(property) ?? null;
          },
          set: (value) => {
            const remoteEvents = getRemoteEvents(this);
            const currentListener = remoteEvents.properties.get(property);
            if (typeof value === "function") {
              let handler = function(...args) {
                return value.call(this, ...args);
              };
              remoteEvents.properties.set(property, handler);
              this.addEventListener(event, handler);
            } else {
              remoteEvents.properties.delete(property);
            }
            if (currentListener) {
              this.removeEventListener(event, currentListener);
            }
          }
        };
      }
      Object.defineProperties(this, propertyDescriptors);
      Object.assign(this, initialPropertiesToSet);
    }
    attributeChangedCallback(attribute, _oldValue, newValue) {
      if (attribute === "slot" && this.constructor.slottable) {
        updateRemoteElementAttribute(this, attribute, newValue ? String(newValue) : void 0);
        return;
      }
      const {
        remotePropertyDefinitions,
        remoteAttributeDefinitions,
        __attributeToPropertyMap: attributeToPropertyMap
      } = this.constructor;
      if (remoteAttributeDefinitions.has(attribute)) {
        updateRemoteElementAttribute(this, attribute, newValue);
        return;
      }
      const property = attributeToPropertyMap.get(attribute);
      const propertyDefinition = property == null ? property : remotePropertyDefinitions.get(property);
      if (propertyDefinition == null) return;
      this[property] = convertAttributeValueToProperty(newValue, propertyDefinition.type);
    }
    connectedCallback() {
      for (const [event, descriptor] of this.constructor.remoteEventDefinitions.entries()) {
        if (descriptor.bubbles) {
          this.addEventListener(event, noopBubblesEventListener);
        }
      }
    }
    disconnectedCallback() {
      for (const [event, descriptor] of this.constructor.remoteEventDefinitions.entries()) {
        if (descriptor.bubbles) {
          this.removeEventListener(event, noopBubblesEventListener);
        }
      }
    }
    addEventListener(type, listener, options) {
      const {
        remoteEventDefinitions,
        __eventToPropertyMap: eventToPropertyMap
      } = this.constructor;
      const listenerDefinition = remoteEventDefinitions.get(type);
      const property = eventToPropertyMap.get(type);
      if (listenerDefinition == null && property == null) {
        return super.addEventListener(type, listener, options);
      }
      const remoteEvents = getRemoteEvents(this);
      const remoteEvent = getRemoteEventRecord.call(this, type, {
        property,
        definition: listenerDefinition
      });
      const normalizedListener = typeof options === "object" && options?.once ? (...args) => {
        const result = typeof listener === "object" ? listener.handleEvent(...args) : listener.call(this, ...args);
        removeRemoteListener.call(this, type, listener, listenerRecord);
        return result;
      } : listener;
      const listenerRecord = [normalizedListener, remoteEvent];
      remoteEvent.listeners.add(listener);
      remoteEvents.listeners.set(listener, listenerRecord);
      super.addEventListener(type, normalizedListener, options);
      if (typeof options === "object" && options.signal) {
        options.signal.addEventListener("abort", () => {
          removeRemoteListener.call(this, type, listener, listenerRecord);
        }, {
          once: true
        });
      }
      if (listenerDefinition) {
        updateRemoteElementEventListener(this, type, remoteEvent.dispatch);
      } else {
        updateRemoteElementProperty(this, property, remoteEvent.dispatch);
      }
    }
    removeEventListener(type, listener, options) {
      const listenerRecord = REMOTE_EVENTS.get(this)?.listeners.get(listener);
      const normalizedListener = listenerRecord ? listenerRecord[0] : listener;
      super.removeEventListener(type, normalizedListener, options);
      if (listenerRecord == null) return;
      removeRemoteListener.call(this, type, listener, listenerRecord);
    }
    /**
     * Updates a single remote property on an element node. If the element is
     * connected to a remote root, this function will also make a \`mutate()\` call
     * to communicate the change to the host.
     */
    updateRemoteProperty(name, value) {
      updateRemoteElementProperty(this, name, value);
    }
    /**
     * Updates a single remote attribute on an element node. If the element is
     * connected to a remote root, this function will also make a \`mutate()\` call
     * to communicate the change to the host.
     */
    updateRemoteAttribute(name, value) {
      updateRemoteElementAttribute(this, name, value);
    }
    /**
     * Performs a method through \`RemoteConnection.call()\`, using the remote ID and
     * connection for the provided node.
     */
    callRemoteMethod(method, ...args) {
      return callRemoteElementMethod(this, method, ...args);
    }
  };
  __publicField(RemoteElement, "slottable", true);
  __publicField(RemoteElement, "__finalized", true);
  __publicField(RemoteElement, "__observedAttributes", []);
  __publicField(RemoteElement, "__attributeToPropertyMap", /* @__PURE__ */ (() => /* @__PURE__ */ new Map())());
  __publicField(RemoteElement, "__eventToPropertyMap", /* @__PURE__ */ (() => /* @__PURE__ */ new Map())());
  __publicField(RemoteElement, "__remotePropertyDefinitions", /* @__PURE__ */ (() => /* @__PURE__ */ new Map())());
  __publicField(RemoteElement, "__remoteAttributeDefinitions", /* @__PURE__ */ (() => /* @__PURE__ */ new Map())());
  __publicField(RemoteElement, "__remoteEventDefinitions", /* @__PURE__ */ (() => /* @__PURE__ */ new Map())());
  __publicField(RemoteElement, "__remoteSlotDefinitions", /* @__PURE__ */ (() => /* @__PURE__ */ new Map())());
  var REMOTE_EVENTS = /* @__PURE__ */ new WeakMap();
  function getRemoteEvents(element) {
    let events = REMOTE_EVENTS.get(element);
    if (events) return events;
    events = {
      events: /* @__PURE__ */ new Map(),
      properties: /* @__PURE__ */ new Map(),
      listeners: /* @__PURE__ */ new WeakMap()
    };
    REMOTE_EVENTS.set(element, events);
    return events;
  }
  function getRemoteEventRecord(type, {
    property,
    definition
  }) {
    const remoteEvents = getRemoteEvents(this);
    let remoteEvent = remoteEvents.events.get(type);
    if (remoteEvent == null) {
      remoteEvent = {
        name: type,
        property,
        definition,
        listeners: /* @__PURE__ */ new Set(),
        dispatch: (arg) => {
          const event = definition?.dispatchEvent?.call(this, arg) ?? new RemoteEvent(type, {
            detail: arg,
            bubbles: definition?.bubbles
          });
          this.dispatchEvent(event);
          return event.response;
        }
      };
      remoteEvents.events.set(type, remoteEvent);
    }
    return remoteEvent;
  }
  function removeRemoteListener(type, listener, listenerRecord) {
    const remoteEvents = getRemoteEvents(this);
    const remoteEvent = listenerRecord[1];
    remoteEvent.listeners.delete(listener);
    remoteEvents.listeners.delete(listener);
    if (remoteEvent.listeners.size > 0) return;
    remoteEvents.events.delete(type);
    if (remoteEvent.property) {
      if (remoteProperties(this)?.[remoteEvent.property] === remoteEvent.dispatch) {
        updateRemoteElementProperty(this, remoteEvent.property, void 0);
      }
    } else {
      if (remoteEventListeners(this)?.[type] === remoteEvent.dispatch) {
        updateRemoteElementEventListener(this, type, void 0);
      }
    }
  }
  function saveRemoteProperty(name, description, observedAttributes, remotePropertyDefinitions, attributeToPropertyMap, eventToPropertyMap) {
    if (remotePropertyDefinitions.has(name)) {
      return remotePropertyDefinitions.get(name);
    }
    const looksLikeEventCallback = name[0] === "o" && name[1] === "n";
    const resolvedDescription = description ?? {};
    let {
      alias
    } = resolvedDescription;
    const {
      type = looksLikeEventCallback ? Function : String,
      attribute = type !== Function,
      event = looksLikeEventCallback,
      default: defaultValue = type === Boolean ? false : void 0
    } = resolvedDescription;
    if (alias == null) {
      const lowercaseProperty = name.toLowerCase();
      if (lowercaseProperty !== name) {
        alias = [lowercaseProperty];
      }
      if (looksLikeEventCallback) {
        alias ?? (alias = []);
        alias.unshift(\`_\${name}\`);
      }
    }
    let attributeName;
    if (attribute === true) {
      attributeName = camelToKebabCase(name);
    } else if (typeof attribute === "string") {
      attributeName = attribute;
    }
    if (attributeName) {
      if (Array.isArray(observedAttributes)) {
        observedAttributes.push(attributeName);
      } else {
        observedAttributes.add(attributeName);
      }
      attributeToPropertyMap.set(attributeName, name);
    }
    let eventName;
    if (event === true) {
      eventName = camelToKebabCase(looksLikeEventCallback ? name.slice(2) : name);
    } else if (typeof event === "string") {
      eventName = event;
    }
    if (eventName) {
      eventToPropertyMap.set(eventName, name);
    }
    const definition = {
      name,
      type,
      alias,
      event: eventName,
      attribute: attributeName,
      default: defaultValue
    };
    remotePropertyDefinitions.set(name, definition);
    if (alias) {
      for (const propertyAlias of alias) {
        remotePropertyDefinitions.set(propertyAlias, definition);
      }
    }
    return definition;
  }
  function convertAttributeValueToProperty(value, type) {
    if (value == null) return void 0;
    switch (type) {
      case Boolean:
        return value != null && value !== "false";
      case Object:
      case Array:
        try {
          return JSON.parse(value);
        } catch {
          return void 0;
        }
      case String:
        return String(value);
      case Number:
        return Number.parseFloat(value);
      case Function:
        return void 0;
      default: {
        return type.parse?.(value);
      }
    }
  }
  function camelToKebabCase(str) {
    return str.replace(/([a-z])([A-Z])/g, "$1-$2").toLowerCase();
  }
  function noopBubblesEventListener() {
  }

  // ../../../node_modules/.pnpm/@remote-dom+core@1.8.1_@preact+signals-core@1.10.0/node_modules/@remote-dom/core/build/esm/elements/RemoteMutationObserver.mjs
  var RemoteMutationObserver = class extends MutationObserver {
    constructor(connection) {
      super((records) => {
        const addedNodes = [];
        const remoteRecords = [];
        for (const record of records) {
          const targetId = remoteId(record.target);
          if (record.type === "childList") {
            const position = record.previousSibling ? indexOf(record.previousSibling, record.target.childNodes) + 1 : 0;
            record.removedNodes.forEach((node) => {
              disconnectRemoteNode(node);
              remoteRecords.push([MUTATION_TYPE_REMOVE_CHILD, targetId, position]);
            });
            record.addedNodes.forEach((node, index) => {
              if (addedNodes.some((addedNode) => {
                return addedNode === node || addedNode.contains(node);
              })) {
                return;
              }
              addedNodes.push(node);
              connectRemoteNode(node, connection);
              remoteRecords.push([MUTATION_TYPE_INSERT_CHILD, targetId, serializeRemoteNode(node), position + index]);
            });
          } else if (record.type === "characterData") {
            remoteRecords.push([MUTATION_TYPE_UPDATE_TEXT, targetId, record.target.textContent ?? ""]);
          } else if (record.type === "attributes" && record.attributeName != null && record.target instanceof Element && !record.target.tagName.includes("-")) {
            remoteRecords.push([MUTATION_TYPE_UPDATE_PROPERTY, targetId, record.attributeName, record.target.getAttribute(record.attributeName)]);
          }
        }
        connection.mutate(remoteRecords);
      });
      this.connection = connection;
    }
    /**
     * Starts watching changes to the element, and communicates changes to the
     * host environment. By default, this method will also communicate any initial
     * children of the element to the host environment.
     */
    observe(target, options) {
      REMOTE_IDS.set(target, ROOT_ID);
      if (options?.initial !== false && target.childNodes.length > 0) {
        const records = [];
        for (let i = 0; i < target.childNodes.length; i++) {
          const node = target.childNodes[i];
          connectRemoteNode(node, this.connection);
          records.push([MUTATION_TYPE_INSERT_CHILD, ROOT_ID, serializeRemoteNode(node), i]);
        }
        this.connection.mutate(records);
      }
      super.observe(target, {
        subtree: true,
        childList: true,
        attributes: true,
        characterData: true,
        ...options
      });
    }
  };
  function indexOf(node, list) {
    for (let i = 0; i < list.length; i++) {
      if (list[i] === node) return i;
    }
    return -1;
  }

  // ../../../node_modules/.pnpm/@quilted+threads@3.1.3_@preact+signals-core@1.10.0/node_modules/@quilted/threads/build/esm/constants.mjs
  var MESSAGE_CALL = 1;
  var MESSAGE_CALL_RESULT = 2;
  var MESSAGE_FUNCTION_CALL = 3;
  var MESSAGE_FUNCTION_RESULT = 4;
  var MESSAGE_FUNCTION_RELEASE = 5;
  var SERIALIZE_METHOD = Symbol.for("quilt.threads.serialize");
  var TRANSFERABLE = Symbol.for("quilt.threads.transferable");

  // ../../../node_modules/.pnpm/@quilted+events@2.1.3/node_modules/@quilted/events/build/esm/abort/NestedAbortController.mjs
  var NestedAbortController = class extends AbortController {
    constructor(...parents) {
      super();
      const abortedSignal = parents.find((signal) => signal.aborted);
      if (abortedSignal) {
        this.abort(abortedSignal.reason);
      } else {
        const abort = (event) => this.abort(event.target.reason);
        const options = {
          signal: this.signal
        };
        for (const signal of parents) {
          signal.addEventListener("abort", abort, options);
        }
      }
    }
  };

  // ../../../node_modules/.pnpm/@quilted+threads@3.1.3_@preact+signals-core@1.10.0/node_modules/@quilted/threads/build/esm/errors.mjs
  var ThreadClosedError = class extends Error {
    constructor() {
      super("You attempted to call a function on a closed thread.");
    }
  };

  // ../../../node_modules/.pnpm/@quilted+threads@3.1.3_@preact+signals-core@1.10.0/node_modules/@quilted/threads/build/esm/nanoid.mjs
  var a = "useandom-26T198340PX75pxJACKVERYMINDBUSHWOLF_GQZbfghjklqvwyzrict";
  function nanoid(e = 21) {
    let t = "", r = crypto.getRandomValues(new Uint8Array(e));
    for (let n = 0; n < e; n++) t += a[63 & r[n]];
    return t;
  }

  // ../../../node_modules/.pnpm/@quilted+threads@3.1.3_@preact+signals-core@1.10.0/node_modules/@quilted/threads/build/esm/functions/ThreadFunctionsAutomatic.mjs
  var _functionsToId, _idsToFunction, _idsToProxy, _finalization, _ThreadFunctionsAutomatic_instances, finalizationRegistry_fn;
  var ThreadFunctionsAutomatic = class {
    constructor() {
      __privateAdd(this, _ThreadFunctionsAutomatic_instances);
      __privateAdd(this, _functionsToId, /* @__PURE__ */ (() => /* @__PURE__ */ new Map())());
      __privateAdd(this, _idsToFunction, /* @__PURE__ */ (() => /* @__PURE__ */ new Map())());
      __privateAdd(this, _idsToProxy, /* @__PURE__ */ (() => /* @__PURE__ */ new Map())());
      __privateAdd(this, _finalization, /* @__PURE__ */ (() => /* @__PURE__ */ new WeakMap())());
    }
    get(id2) {
      return __privateGet(this, _idsToFunction).get(id2);
    }
    release(id2) {
      const func = __privateGet(this, _idsToFunction).get(id2);
      if (func) {
        __privateGet(this, _idsToFunction).delete(id2);
        __privateGet(this, _functionsToId).delete(func);
      }
      return Boolean(func);
    }
    serialize(func) {
      let id2 = __privateGet(this, _functionsToId).get(func);
      if (id2 == null) {
        id2 = nanoid();
        __privateGet(this, _functionsToId).set(func, id2);
        __privateGet(this, _idsToFunction).set(id2, func);
      }
      return id2;
    }
    deserialize(id2, thread) {
      let proxy = __privateGet(this, _idsToProxy).get(id2)?.deref();
      if (proxy) return proxy;
      proxy = (...args) => {
        if (!__privateGet(this, _idsToProxy).has(id2)) {
          throw new Error("You attempted to call a function that was already revoked.");
        }
        return thread.call((callID, args2, transferable) => {
          thread.messages.send([MESSAGE_FUNCTION_CALL, callID, id2, args2], transferable);
        }, args);
      };
      __privateMethod(this, _ThreadFunctionsAutomatic_instances, finalizationRegistry_fn).call(this, thread)?.register(proxy, id2);
      __privateGet(this, _idsToProxy).set(id2, new WeakRef(proxy));
      return proxy;
    }
  };
  _functionsToId = new WeakMap();
  _idsToFunction = new WeakMap();
  _idsToProxy = new WeakMap();
  _finalization = new WeakMap();
  _ThreadFunctionsAutomatic_instances = new WeakSet();
  finalizationRegistry_fn = function(thread) {
    let finalization = __privateGet(this, _finalization).get(thread);
    if (typeof FinalizationRegistry === "undefined") {
      return void 0;
    }
    if (!finalization) {
      finalization = new FinalizationRegistry((id2) => {
        thread.messages.send([MESSAGE_FUNCTION_RELEASE, id2]);
      });
      __privateGet(this, _finalization).set(thread, finalization);
    }
    return finalization;
  };

  // ../../../node_modules/.pnpm/@quilted+threads@3.1.3_@preact+signals-core@1.10.0/node_modules/@quilted/threads/build/esm/serialization/shared.mjs
  function isIterator(value) {
    return value != null && (Symbol.asyncIterator in value || Symbol.iterator in value) && typeof value.next === "function";
  }
  function isBasicObject(value) {
    if (value == null || typeof value !== "object") return false;
    const prototype = Object.getPrototypeOf(value);
    return prototype == null || prototype === Object.prototype;
  }

  // ../../../node_modules/.pnpm/@quilted+threads@3.1.3_@preact+signals-core@1.10.0/node_modules/@quilted/threads/build/esm/serialization/ThreadSerializationStructuredClone.mjs
  var FUNCTION = "_@f";
  var ASYNC_ITERATOR = "_@i";
  var _customSerializer, _customDeserializer, _ThreadSerializationStructuredClone_instances, serializeInternal_fn, deserializeInternal_fn;
  var ThreadSerializationStructuredClone = class {
    constructor(options) {
      __privateAdd(this, _ThreadSerializationStructuredClone_instances);
      __privateAdd(this, _customSerializer);
      __privateAdd(this, _customDeserializer);
      __privateSet(this, _customSerializer, options?.serialize);
      __privateSet(this, _customDeserializer, options?.deserialize);
    }
    /**
     * Serializes a value into a structured cloning-compatible format that can be transferred between threads.
     */
    serialize(value, thread, transferable) {
      return __privateMethod(this, _ThreadSerializationStructuredClone_instances, serializeInternal_fn).call(this, value, thread, transferable);
    }
    /**
     * Deserializes a structured cloning-compatible value from another thread.
     */
    deserialize(value, thread) {
      return __privateMethod(this, _ThreadSerializationStructuredClone_instances, deserializeInternal_fn).call(this, value, thread);
    }
  };
  _customSerializer = new WeakMap();
  _customDeserializer = new WeakMap();
  _ThreadSerializationStructuredClone_instances = new WeakSet();
  serializeInternal_fn = function(value, thread, transferable, seen = /* @__PURE__ */ new Map(), isApplyingDefault = false) {
    if (value == null) return value;
    if (seen.has(value)) return seen.get(value);
    seen.set(value, void 0);
    if (typeof value === "object") {
      if (__privateGet(this, _customSerializer) && !isApplyingDefault) {
        const customValue = __privateGet(this, _customSerializer).call(this, value, (value2) => __privateMethod(this, _ThreadSerializationStructuredClone_instances, serializeInternal_fn).call(this, value2, thread, transferable, seen, true), thread, transferable);
        if (customValue !== void 0) {
          seen.set(value, customValue);
          return customValue;
        }
      }
      if (value[TRANSFERABLE]) {
        transferable?.push(value);
        seen.set(value, value);
        return value;
      }
      const serializeValue = (value2) => {
        return __privateMethod(this, _ThreadSerializationStructuredClone_instances, serializeInternal_fn).call(this, value2, thread, transferable, seen);
      };
      if (typeof value[SERIALIZE_METHOD] === "function") {
        const result = value[SERIALIZE_METHOD]({
          serialize: serializeValue
        });
        seen.set(value, result);
        return result;
      }
      if (Array.isArray(value)) {
        const result = value.map((item) => serializeValue(item));
        seen.set(value, result);
        return result;
      }
      if (value instanceof Map) {
        const entries = [...value.entries()].map(([key, value2]) => {
          return [serializeValue(key), serializeValue(value2)];
        });
        const result = new Map(entries);
        seen.set(value, result);
        return result;
      }
      if (value instanceof Set) {
        const entries = [...value].map((entry) => serializeValue(entry));
        const result = new Set(entries);
        seen.set(value, result);
        return result;
      }
      const valueIsIterator = isIterator(value);
      if (isBasicObject(value) || valueIsIterator) {
        const result = {};
        for (const key of Object.keys(value)) {
          result[key] = serializeValue(value[key]);
        }
        if (valueIsIterator) {
          result.next ?? (result.next = serializeValue(value.next.bind(value)));
          result.return ?? (result.return = serializeValue(value.return.bind(value)));
          result.throw ?? (result.throw = serializeValue(value.throw.bind(value)));
          result[ASYNC_ITERATOR] = true;
        }
        seen.set(value, result);
        return result;
      }
    }
    if (typeof value === "function") {
      const serialized = thread.functions.serialize(value, thread, transferable);
      const result = {
        [FUNCTION]: serialized
      };
      seen.set(value, result);
      return result;
    }
    seen.set(value, value);
    return value;
  };
  deserializeInternal_fn = function(value, thread, isApplyingDefault = false) {
    if (value == null) return value;
    if (typeof value === "object") {
      if (__privateGet(this, _customDeserializer) && !isApplyingDefault) {
        const customValue = __privateGet(this, _customDeserializer).call(this, value, (value2) => __privateMethod(this, _ThreadSerializationStructuredClone_instances, deserializeInternal_fn).call(this, value2, thread, true), thread);
        if (customValue !== void 0) {
          return customValue;
        }
      }
      if (value == null) {
        return value;
      }
      if (Array.isArray(value)) {
        return value.map((value2) => __privateMethod(this, _ThreadSerializationStructuredClone_instances, deserializeInternal_fn).call(this, value2, thread));
      }
      if (value instanceof Map) {
        return new Map([...value].map(([key, value2]) => [__privateMethod(this, _ThreadSerializationStructuredClone_instances, deserializeInternal_fn).call(this, key, thread), __privateMethod(this, _ThreadSerializationStructuredClone_instances, deserializeInternal_fn).call(this, value2, thread)]));
      }
      if (value instanceof Set) {
        return new Set([...value].map((entry) => __privateMethod(this, _ThreadSerializationStructuredClone_instances, deserializeInternal_fn).call(this, entry, thread)));
      }
      if (FUNCTION in value) {
        const func = thread.functions.deserialize(value[FUNCTION], thread);
        return func;
      }
      if (!isBasicObject(value)) {
        return value;
      }
      const result = {};
      for (const key of Object.keys(value)) {
        if (key === ASYNC_ITERATOR) {
          result[Symbol.asyncIterator] = () => result;
        } else {
          result[key] = __privateMethod(this, _ThreadSerializationStructuredClone_instances, deserializeInternal_fn).call(this, value[key], thread);
        }
      }
      return result;
    }
    return value;
  };

  // ../../../node_modules/.pnpm/@quilted+threads@3.1.3_@preact+signals-core@1.10.0/node_modules/@quilted/threads/build/esm/Thread.mjs
  var _abort, _idsToResolver, _Thread_instances, callLocal_fn, handlerForCall_fn, resolveCall_fn, waitForResult_fn;
  var Thread = class {
    constructor(messages, {
      imports,
      exports,
      functions = new ThreadFunctionsAutomatic(),
      serialization = new ThreadSerializationStructuredClone(),
      signal
    } = {}) {
      __privateAdd(this, _Thread_instances);
      __privateAdd(this, _abort);
      __privateAdd(this, _idsToResolver, /* @__PURE__ */ (() => /* @__PURE__ */ new Map())());
      this.messages = messages;
      __privateSet(this, _abort, signal ? new NestedAbortController(signal) : new AbortController());
      this.exports = exports ?? {};
      this.imports = createThreadImports(__privateMethod(this, _Thread_instances, handlerForCall_fn).bind(this), imports);
      this.functions = functions;
      this.serialization = serialization;
      this.functions.start?.(this);
      this.serialization.start?.(this);
      this.signal.addEventListener("abort", () => {
        for (const id2 of __privateGet(this, _idsToResolver).keys()) {
          __privateMethod(this, _Thread_instances, resolveCall_fn).call(this, id2, void 0, new ThreadClosedError());
        }
        __privateGet(this, _idsToResolver).clear();
      }, {
        once: true
      });
      messages.listen(async (rawData) => {
        const isThreadMessageData = Array.isArray(rawData) && typeof rawData[0] === "number";
        if (!isThreadMessageData) {
          return;
        }
        const data = rawData;
        switch (data[0]) {
          case MESSAGE_CALL: {
            const [, id2, property, args] = data;
            const func = this.exports[property] ?? (() => {
              throw new Error(\`No '\${property}' method is exported from this thread\`);
            });
            await __privateMethod(this, _Thread_instances, callLocal_fn).call(this, func, args, (value, error, transferable) => {
              this.messages.send([MESSAGE_CALL_RESULT, id2, value, error], transferable);
            });
            break;
          }
          case MESSAGE_FUNCTION_CALL: {
            const [, callID, funcID, args] = data;
            const func = this.functions.get(funcID, this) ?? missingThreadFunction;
            await __privateMethod(this, _Thread_instances, callLocal_fn).call(this, func, args, (value, error, transferable) => {
              this.messages.send([MESSAGE_FUNCTION_RESULT, callID, value, error], transferable);
            });
            break;
          }
          case MESSAGE_CALL_RESULT:
          case MESSAGE_FUNCTION_RESULT: {
            __privateMethod(this, _Thread_instances, resolveCall_fn).call(this, ...data.slice(1));
            break;
          }
          case MESSAGE_FUNCTION_RELEASE: {
            const id2 = data[1];
            this.functions.release(id2, this);
            break;
          }
        }
      }, {
        signal: this.signal
      });
    }
    /**
     * An object that exposes the methods that can be called on the paired thread.
     * This object will automatically encode and decode arguments and return values
     * as necessary.
     */
    /**
     * An object that exposes the methods that can be called on this thread by the
     * paired thread. To set these methods, pass the \`exports\` option when creating
     * a new \`Thread\`.
     */
    /**
     * An object that provides the message-passing interface that allows communication
     * to flow between environments.
     */
    /**
     * An object that manages how functions are proxied between threads.
     */
    /**
     * An object that manages how values are serialized and deserialized between threads.
     */
    /**
     * An \`AbortSignal\` that indicates whether the communication channel is still open.
     */
    get signal() {
      return __privateGet(this, _abort).signal;
    }
    /**
     * A boolean indicating whether the communication channel is still open.
     */
    get closed() {
      return __privateGet(this, _abort).signal.aborted;
    }
    /**
     * Closes the communication channel between the two threads. This will prevent
     * any further communication between the threads, and will clean up any memory
     * associated with in-progress communication. It will also reject any inflight
     * function calls between threads with a \`ThreadClosedError\`.
     */
    close() {
      __privateGet(this, _abort).abort();
    }
    /**
     * Requests that the thread provide the context needed to make a function
     * call between threads. You provide this method a function to call and the
     * unserialized arguments you wish to call it with, and the thread will call
     * the function you provided with a serialized call ID, the serialized arguments,
     * and any transferable objects that need to be passed between threads.
     */
    call(func, args) {
      if (this.closed) {
        return Promise.reject(new ThreadClosedError());
      }
      const transferable = [];
      const serialized = this.serialization.serialize(args, this, transferable);
      const id2 = nanoid();
      const done = __privateMethod(this, _Thread_instances, waitForResult_fn).call(this, id2);
      func(id2, serialized, transferable);
      return done;
    }
  };
  _abort = new WeakMap();
  _idsToResolver = new WeakMap();
  _Thread_instances = new WeakSet();
  callLocal_fn = async function(func, args, withResult) {
    try {
      const result = this.functions.call ? await this.functions.call(func, args, this) : await func(...this.serialization.deserialize(args, this));
      const transferable = [];
      const serialized = this.serialization.serialize(result, this, transferable);
      withResult(serialized, void 0, transferable);
    } catch (error) {
      withResult(void 0, this.serialization.serialize(error, this));
    }
  };
  handlerForCall_fn = function(property) {
    return (...args) => {
      try {
        if (typeof property !== "string" && typeof property !== "number") {
          throw new Error(\`Can’t call a symbol method on a thread: \${property.toString()}\`);
        }
        return this.call((id2, serializedArgs, transferable) => {
          this.messages.send([MESSAGE_CALL, id2, property, serializedArgs], transferable);
        }, args);
      } catch (error) {
        return Promise.reject(error);
      }
    };
  };
  resolveCall_fn = function(...args) {
    const callID = args[0];
    const resolver = __privateGet(this, _idsToResolver).get(callID);
    if (resolver) {
      resolver(...args);
      __privateGet(this, _idsToResolver).delete(callID);
    }
  };
  waitForResult_fn = function(id2) {
    const promise = new Promise((resolve, reject) => {
      __privateGet(this, _idsToResolver).set(id2, (_, value, error) => {
        if (error == null) {
          resolve(this.serialization.deserialize(value, this));
        } else {
          reject(this.serialization.deserialize(error, this));
        }
      });
    });
    Object.defineProperty(promise, Symbol.asyncIterator, {
      async *value() {
        const result = await promise;
        Object.defineProperty(result, Symbol.asyncIterator, {
          value: () => result
        });
        yield* result;
      }
    });
    return promise;
  };
  function createThreadImports(handlerForImport, imported) {
    let call;
    if (imported == null) {
      if (typeof Proxy !== "function") {
        throw new Error(\`You must pass an array of callable methods in environments without Proxies.\`);
      }
      const cache = /* @__PURE__ */ new Map();
      call = new Proxy({}, {
        get(_target, property) {
          if (cache.has(property)) {
            return cache.get(property);
          }
          const handler = handlerForImport(property);
          cache.set(property, handler);
          return handler;
        }
      });
    } else {
      call = {};
      for (const method of imported) {
        Object.defineProperty(call, method, {
          value: handlerForImport(method),
          writable: false,
          configurable: true,
          enumerable: true
        });
      }
    }
    return call;
  }
  function missingThreadFunction() {
    throw new Error(\`You attempted to call a function that is not stored. It may have already been released.\`);
  }

  // ../../../node_modules/.pnpm/@quilted+threads@3.1.3_@preact+signals-core@1.10.0/node_modules/@quilted/threads/build/esm/threads/window/shared.mjs
  var CHECK_MESSAGE = "quilt.threads.ping";
  var RESPONSE_MESSAGE = "quilt.threads.pong";

  // ../../../node_modules/.pnpm/@quilted+threads@3.1.3_@preact+signals-core@1.10.0/node_modules/@quilted/threads/build/esm/threads/window/ThreadNestedWindow.mjs
  function nestedWindowToThreadTarget(parent, {
    targetOrigin = "*"
  } = {}) {
    const ready = () => {
      const respond = () => parent.postMessage(RESPONSE_MESSAGE, targetOrigin);
      self.addEventListener("message", ({
        data,
        source
      }) => {
        if (source !== parent) return;
        if (data === CHECK_MESSAGE) respond();
      });
      respond();
    };
    if (document.readyState === "complete") {
      ready();
    } else {
      document.addEventListener("readystatechange", () => {
        if (document.readyState === "complete") {
          ready();
        }
      });
    }
    return {
      send(message, transfer) {
        return parent.postMessage(message, targetOrigin, transfer);
      },
      listen(listen, {
        signal
      }) {
        self.addEventListener("message", (event) => {
          if (event.data === CHECK_MESSAGE) return;
          listen(event.data);
        }, {
          signal
        });
      }
    };
  }

  // ../../../node_modules/.pnpm/@quilted+threads@3.1.3_@preact+signals-core@1.10.0/node_modules/@quilted/threads/build/esm/threads/ThreadNestedIframe.mjs
  var ThreadNestedIframe = class extends Thread {
    constructor({
      parent = globalThis.parent,
      targetOrigin = "*",
      ...options
    } = {}) {
      if (typeof self === "undefined" || parent == null) {
        throw new Error("You are not inside an iframe, because there is no parent window.");
      }
      super(nestedWindowToThreadTarget(parent, {
        targetOrigin
      }), options);
      this.parent = parent;
    }
  };

  // scripts/iframe-entry.js
  new ThreadNestedIframe({
    exports: {
      async render(options, receiver, hostApi) {
        if (options.remoteElements) {
          options.remoteElements.forEach((def) => {
            if (customElements.get(def.tagName)) return;
            const remoteElement = class extends RemoteElement {
              static get remoteAttributes() {
                return def.remoteAttributes || [];
              }
              static get remoteEvents() {
                return def.remoteEvents || [];
              }
            };
            Object.defineProperty(remoteElement, "name", {
              value: \`Remote\${def.tagName.replace(
                /(^w|-w)/g,
                (c) => c.replace("-", "").toUpperCase()
              )}\`
            });
            customElements.define(def.tagName, remoteElement);
          });
        }
        const root = document.querySelector("#root");
        const observer = new RemoteMutationObserver(receiver);
        observer.observe(root);
        const { code } = options;
        if (code && root) {
          try {
            const scriptFunction = new Function("root", "console", code);
            scriptFunction(root, console);
          } catch (e) {
            console.error("Error executing remote script:", e);
          }
        }
      }
    }
  });
})();

  <\/script>
</body>
</html>`,k=1,A=2,j=3,M=4,N=5,P=Symbol.for(`quilt.threads.serialize`),Te=Symbol.for(`quilt.threads.transferable`),Ee=class extends AbortController{constructor(...e){super();let t=e.find(e=>e.aborted);if(t)this.abort(t.reason);else{let t=e=>this.abort(e.target.reason),n={signal:this.signal};for(let r of e)r.addEventListener(`abort`,t,n)}}},F=class extends Error{constructor(){super(`You attempted to call a function on a closed thread.`)}},De=`useandom-26T198340PX75pxJACKVERYMINDBUSHWOLF_GQZbfghjklqvwyzrict`;function Oe(e=21){let t=``,n=crypto.getRandomValues(new Uint8Array(e));for(let r=0;r<e;r++)t+=De[63&n[r]];return t}var I,L,R,z,B,ke,Ae=class{constructor(){p(this,B),p(this,I,new Map),p(this,L,new Map),p(this,R,new Map),p(this,z,new WeakMap)}get(e){return f(this,L).get(e)}release(e){let t=f(this,L).get(e);return t&&(f(this,L).delete(e),f(this,I).delete(t)),!!t}serialize(e){let t=f(this,I).get(e);return t??(t=Oe(),f(this,I).set(e,t),f(this,L).set(t,e)),t}deserialize(e,t){var n;let r=f(this,R).get(e)?.deref();return r||(r=(...n)=>{if(!f(this,R).has(e))throw Error(`You attempted to call a function that was already revoked.`);return t.call((n,r,i)=>{t.messages.send([j,n,e,r],i)},n)},(n=h(this,B,ke).call(this,t))==null||n.register(r,e),f(this,R).set(e,new WeakRef(r)),r)}};I=new WeakMap,L=new WeakMap,R=new WeakMap,z=new WeakMap,B=new WeakSet,ke=function(e){let t=f(this,z).get(e);if(typeof FinalizationRegistry<`u`)return t||(t=new FinalizationRegistry(t=>{e.messages.send([N,t])}),f(this,z).set(e,t)),t};function je(e){return e!=null&&(Symbol.asyncIterator in e||Symbol.iterator in e)&&typeof e.next==`function`}function Me(e){if(typeof e!=`object`||!e)return!1;let t=Object.getPrototypeOf(e);return t==null||t===Object.prototype}var V=`_@f`,Ne=`_@i`,H,U,W,G,K,Pe=class{constructor(e){p(this,W),p(this,H),p(this,U),m(this,H,e?.serialize),m(this,U,e?.deserialize)}serialize(e,t,n){return h(this,W,G).call(this,e,t,n)}deserialize(e,t){return h(this,W,K).call(this,e,t)}};H=new WeakMap,U=new WeakMap,W=new WeakSet,G=function(e,t,n,r=new Map,i=!1){if(e==null)return e;if(r.has(e))return r.get(e);if(r.set(e,void 0),typeof e==`object`){if(f(this,H)&&!i){let i=f(this,H).call(this,e,e=>h(this,W,G).call(this,e,t,n,r,!0),t,n);if(i!==void 0)return r.set(e,i),i}if(e[Te])return n?.push(e),r.set(e,e),e;let a=e=>h(this,W,G).call(this,e,t,n,r);if(typeof e[P]==`function`){let t=e[P]({serialize:a});return r.set(e,t),t}if(Array.isArray(e)){let t=e.map(e=>a(e));return r.set(e,t),t}if(e instanceof Map){let t=[...e.entries()].map(([e,t])=>[a(e),a(t)]),n=new Map(t);return r.set(e,n),n}if(e instanceof Set){let t=[...e].map(e=>a(e)),n=new Set(t);return r.set(e,n),n}let o=je(e);if(Me(e)||o){let t={};for(let n of Object.keys(e))t[n]=a(e[n]);return o&&(t.next??=a(e.next.bind(e)),t.return??=a(e.return.bind(e)),t.throw??=a(e.throw.bind(e)),t[Ne]=!0),r.set(e,t),t}}if(typeof e==`function`){let i=t.functions.serialize(e,t,n),a={[V]:i};return r.set(e,a),a}return r.set(e,e),e},K=function(e,t,n=!1){if(e==null)return e;if(typeof e==`object`){if(f(this,U)&&!n){let n=f(this,U).call(this,e,e=>h(this,W,K).call(this,e,t,!0),t);if(n!==void 0)return n}if(e==null)return e;if(Array.isArray(e))return e.map(e=>h(this,W,K).call(this,e,t));if(e instanceof Map)return new Map([...e].map(([e,n])=>[h(this,W,K).call(this,e,t),h(this,W,K).call(this,n,t)]));if(e instanceof Set)return new Set([...e].map(e=>h(this,W,K).call(this,e,t)));if(V in e)return t.functions.deserialize(e[V],t);if(!Me(e))return e;let r={};for(let n of Object.keys(e))n===Ne?r[Symbol.asyncIterator]=()=>r:r[n]=h(this,W,K).call(this,e[n],t);return r}return e};var q,J,Y,X,Fe,Z,Ie,Le=class{constructor(e,{imports:t,exports:n,functions:r=new Ae,serialization:i=new Pe,signal:a}={}){p(this,Y),p(this,q),p(this,J,new Map);var o,s,c,l;this.messages=e,m(this,q,a?new Ee(a):new AbortController),this.exports=n??{},this.imports=Re(h(this,Y,Fe).bind(this),t),this.functions=r,this.serialization=i,(s=(o=this.functions).start)==null||s.call(o,this),(l=(c=this.serialization).start)==null||l.call(c,this),this.signal.addEventListener(`abort`,()=>{for(let e of f(this,J).keys())h(this,Y,Z).call(this,e,void 0,new F);f(this,J).clear()},{once:!0}),e.listen(async e=>{if(!(Array.isArray(e)&&typeof e[0]==`number`))return;let t=e;switch(t[0]){case k:{let[,e,n,r]=t,i=this.exports[n]??(()=>{throw Error(`No '${n}' method is exported from this thread`)});await h(this,Y,X).call(this,i,r,(t,n,r)=>{this.messages.send([A,e,t,n],r)});break}case j:{let[,e,n,r]=t,i=this.functions.get(n,this)??ze;await h(this,Y,X).call(this,i,r,(t,n,r)=>{this.messages.send([M,e,t,n],r)});break}case A:case M:h(this,Y,Z).call(this,...t.slice(1));break;case N:{let e=t[1];this.functions.release(e,this);break}}},{signal:this.signal})}get signal(){return f(this,q).signal}get closed(){return f(this,q).signal.aborted}close(){f(this,q).abort()}call(e,t){if(this.closed)return Promise.reject(new F);let n=[],r=this.serialization.serialize(t,this,n),i=Oe(),a=h(this,Y,Ie).call(this,i);return e(i,r,n),a}};q=new WeakMap,J=new WeakMap,Y=new WeakSet,X=async function(e,t,n){try{let r=this.functions.call?await this.functions.call(e,t,this):await e(...this.serialization.deserialize(t,this)),i=[];n(this.serialization.serialize(r,this,i),void 0,i)}catch(e){n(void 0,this.serialization.serialize(e,this))}},Fe=function(e){return(...t)=>{try{if(typeof e!=`string`&&typeof e!=`number`)throw Error(`Can’t call a symbol method on a thread: ${e.toString()}`);return this.call((t,n,r)=>{this.messages.send([k,t,e,n],r)},t)}catch(e){return Promise.reject(e)}}},Z=function(...e){let t=e[0],n=f(this,J).get(t);n&&(n(...e),f(this,J).delete(t))},Ie=function(e){let t=new Promise((t,n)=>{f(this,J).set(e,(e,r,i)=>{i==null?t(this.serialization.deserialize(r,this)):n(this.serialization.deserialize(i,this))})});return Object.defineProperty(t,Symbol.asyncIterator,{async*value(){let e=await t;Object.defineProperty(e,Symbol.asyncIterator,{value:()=>e}),yield*e}}),t};function Re(e,t){let n;if(t==null){if(typeof Proxy!=`function`)throw Error(`You must pass an array of callable methods in environments without Proxies.`);let t=new Map;n=new Proxy({},{get(n,r){if(t.has(r))return t.get(r);let i=e(r);return t.set(r,i),i}})}else{n={};for(let r of t)Object.defineProperty(n,r,{value:e(r),writable:!1,configurable:!0,enumerable:!0})}return n}function ze(){throw Error(`You attempted to call a function that is not stored. It may have already been released.`)}var Be=`quilt.threads.ping`,Ve=`quilt.threads.pong`;function He(e,{targetOrigin:t=`*`}={}){let n=!1,r=function(n,r){e.postMessage(n,t,r)},i=new Promise(t=>{let i=new AbortController;globalThis.window.addEventListener(`message`,r=>{r.source===e&&r.data===Ve&&(n=!0,i.abort(),t())},{signal:i.signal}),i.signal.addEventListener(`abort`,()=>t(),{once:!0}),r(Be)});return{send(e,t){return n?r(e,t):i.then(()=>{if(n)return r(e,t)})},listen(t,{signal:n}){self.addEventListener(`message`,n=>{n.source===e&&n.data!==Ve&&t(n.data)},{signal:n})}}}var Ue=class extends Le{constructor(e,{targetOrigin:t=`*`,...n}={}){super(He(e.contentWindow,{targetOrigin:t}),n),this.iframe=e}},We=o.forwardRef(({content:e,children:t,...n},r)=>(0,a.jsx)(`span`,{ref:r,...n,children:e||t}));We.displayName=`UIText`;var Ge=o.forwardRef(({label:e,onPress:t,onClick:n,children:r,...i},o)=>(0,a.jsx)(`button`,{ref:o,onClick:e=>{t&&t(),n&&n(e)},style:{padding:`8px 16px`,backgroundColor:`#007bff`,color:`white`,border:`none`,borderRadius:`4px`,cursor:`pointer`},...i,children:e||r}));Ge.displayName=`UIButton`;var Ke=o.forwardRef(({direction:e=`vertical`,spacing:t=`8`,align:n=`stretch`,justify:r=`flex-start`,children:i,...o},s)=>(0,a.jsx)(`div`,{ref:s,style:{display:`flex`,flexDirection:e===`horizontal`?`row`:`column`,gap:`${t}px`,alignItems:n,justifyContent:r},...o,children:i}));Ke.displayName=`UIStack`;var qe=o.forwardRef(({src:e,alt:t,width:n,height:r,children:i,...o},s)=>(0,a.jsx)(`img`,{ref:s,src:e,alt:t,width:n,height:r,style:{maxWidth:`100%`,height:`auto`,borderRadius:`8px`,boxShadow:`0 2px 8px rgba(0, 0, 0, 0.1)`},...o}));qe.displayName=`UIImage`;var Q={name:`basic`,elements:[{tagName:`ui-text`,component:We,propMapping:{content:`content`},eventMapping:{}},{tagName:`ui-button`,component:Ge,propMapping:{label:`label`},eventMapping:{press:`onPress`}},{tagName:`ui-stack`,component:Ke,propMapping:{direction:`direction`,spacing:`spacing`,align:`align`,justify:`justify`},eventMapping:{}},{tagName:`ui-image`,component:qe,propMapping:{src:`src`,alt:`alt`,width:`width`,height:`height`},eventMapping:{}}]},Je=({receiver:e})=>{let t=(0,o.useRef)(null);return(0,o.useEffect)(()=>{if(t.current)return e.connect(t.current),()=>{e.disconnect()}},[e]),(0,a.jsx)(`div`,{ref:t,"data-testid":`standard-dom-renderer-container`})},Ye=({resource:e,library:t,remoteElements:n=[],onUIAction:r})=>{let i=(0,o.useRef)(null),s=(0,o.useRef)(null),[c,l]=(0,o.useState)(null),u=(0,o.useMemo)(()=>(e.mimeType||``).includes(`framework=react`)?`react`:`webcomponents`,[e.mimeType]),d=`${t?.name}-${u}`,{receiver:f,components:p}=(0,o.useMemo)(()=>{switch(u){case`react`:{let e=new fe,n=t||Q,r=new Map;return n&&n.elements.forEach(e=>{let t=xe(e.component);r.set(e.tagName,t)}),{receiver:e,components:r}}default:return{receiver:new he,components:null}}},[e,t,n]);return(0,o.useEffect)(()=>{function e(e){var t;if(i.current&&e.source===i.current.contentWindow){let n=e.data;if(!n)return;(t=r?.(n))==null||t.catch(e=>{console.error(`Error handling UI action result in RemoteDOMResourceRenderer:`,e)})}}return window.addEventListener(`message`,e),()=>window.removeEventListener(`message`,e)},[r]),(0,o.useEffect)(()=>{let e=s.current;return s.current=null,()=>{e?.close()}},[d]),c?(0,a.jsx)(`p`,{className:`text-red-500`,children:c}):(0,a.jsxs)(a.Fragment,{children:[(0,a.jsx)(`iframe`,{ref:i,srcDoc:we,sandbox:`allow-scripts`,style:{display:`none`},title:`Remote DOM Sandbox`,onLoad:()=>{let r=i.current;if(!r||s.current)return;let a=new Ue(r);s.current=a;let{code:o,error:c}=_(e);if(c)l(c);else if(o&&f!=null&&f.connection){let e={code:o,remoteElements:n,useReactRenderer:u===`react`,componentLibrary:t?.name};a.imports.render(e,f.connection).catch(e=>console.error(`Error calling remote render:`,e))}}},d),u===`react`&&p?(0,a.jsx)(Ce,{receiver:f,components:p}):(0,a.jsx)(Je,{receiver:f})]})};function Xe(e){var t;if(e.contentType)return e.contentType;if(e.mimeType===`text/html`)return`rawHtml`;if(e.mimeType===`text/uri-list`)return`externalUrl`;if((t=e.mimeType)!=null&&t.startsWith(`application/vnd.mcp-ui.remote-dom`))return`remoteDom`}var $=e=>{let{resource:t,onUIAction:n,supportedContentTypes:r,htmlProps:i,remoteDomProps:o}=e,s=Xe(t);if(r&&s&&!r.includes(s))return(0,a.jsxs)(`p`,{className:`text-red-500`,children:[`Unsupported content type: `,s,`.`]});switch(s){case`rawHtml`:{let{proxy:e,...r}=i||{};return(0,a.jsx)(y,{resource:t,onUIAction:n,...r})}case`externalUrl`:return(0,a.jsx)(y,{resource:t,onUIAction:n,...i});case`remoteDom`:return(0,a.jsx)(Ye,{resource:t,onUIAction:n,library:o?.library||Q,...o});default:return(0,a.jsx)(`p`,{className:`text-red-500`,children:`Unsupported resource type.`})}};$.displayName=`UIResourceRenderer`;var Ze={tagName:`ui-card`},Qe={tagName:`ui-button`,remoteAttributes:[`label`],remoteEvents:[`click`,`press`]},$e={tagName:`ui-text`,remoteAttributes:[`content`]},et={tagName:`ui-stack`,remoteAttributes:[`direction`,`spacing`,`align`,`justify`]},tt={tagName:`ui-image`,remoteAttributes:[`src`,`alt`,`width`,`height`]};export{i as t};
//# sourceMappingURL=mcp-ui.I51mKd4i.js.map