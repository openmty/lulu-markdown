import React, {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {useComposerPopup} from './composer-popup.js';
import {AtSign,ImagePlus,X} from 'lucide-react';
import {t} from '../shared/i18n.js';
import {fileTab,pathKey} from './temporary-files.js';

async function photo(file) {
  if (!['image/jpeg','image/png','image/webp'].includes(file.type) || file.size > 10*1024*1024) throw Error();
  const bitmap = await createImageBitmap(file);
  try {
    if (bitmap.width*bitmap.height > 40000000) throw Error();
    // Send pixels only, with no EXIF, clipboard origin or local paths.
    const scale = Math.min(1,2048/Math.max(bitmap.width,bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1,Math.round(scale*bitmap.width));
    canvas.height = Math.max(1,Math.round(scale*bitmap.height));
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
    const url = canvas.toDataURL('image/jpeg',.94);
    if (url.length > 6*1024*1024) throw Error();
    return {id:crypto.randomUUID(),name:file.name,url};
  } finally { bitmap.close(); }
}

export function useAttachments(tabs,error,onImage) {
  const [docs,setDocs] = useState([]);
  const [images,setImages] = useState([]);
  const [loading,setLoading] = useState(false);
  const [picker,setPicker] = useState(false);
  function reset() {
    setPicker(false);
    setDocs([]);
    setImages([]);
  }
  async function attach(files) {
    if (loading || !files.length) return;
    if (files.length+images.length > 4) return error(t('最多引用 8 篇文档和 4 张图片'));
    error('');
    setLoading(true);
    try {
      const batch = [];
      for (const file of files) batch.push(await photo(file));
      setImages([...images,...batch]);
      onImage();
    } catch { error(t('请检查图片格式或大小')); }
    finally { setLoading(false); }
  }
  function paste(event) {
    const files = Array.from(event.clipboardData.files).filter(file => file.type.startsWith('image/'));
    if (!files.length) return;
    event.preventDefault();
    void attach(files);
  }
  async function select(tab) {
    if (loading) return;
    setLoading(true);
    error('');
    try {
      const paths = tab ? [tab.path] : await window.lulu.chooseMarkdown();
      const batch = new Map(docs.map(doc => [doc.id,doc]));
      for (const path of paths) {
        const id = path ? pathKey(path) : tab.id;
        if (batch.has(id)) continue;
        if (batch.size >= 8) return error(t('最多引用 8 篇文档和 4 张图片'));
        let item = tab || tabs.find(entry => entry.path && pathKey(entry.path) === id);
        if (!item) {
          const result = await window.lulu.fsReadFile(path);
          if (!result.ok) throw Error();
          item = fileTab(path,path.split(/[\\/]/).pop(),result);
        }
        batch.set(id,{id,name:item.name,path:item.path,content:item.content});
      }
      if (Array.from(batch.values()).reduce((n,d) => n+d.content.length,0) > 200000) {
        return error(t('内容过长，请缩小范围或新建对话'));
      }
      setDocs([...batch.values()]);
      setPicker(false);
    } catch { error(t('打开文件失败')); }
    finally { setLoading(false); }
  }
  return {docs,setDocs,images,setImages,loading,attach,paste,select,reset,picker,setPicker};
}

function DocumentPicker({anchor,items,tabs,busy}) {
  const popup=useRef(),search=useRef();
  const [filter,setFilter]=useState('');
  const {setPicker}=items;
  useComposerPopup(anchor,popup,336,{matchRow:true});
  useLayoutEffect(()=>{search.current.focus({preventScroll:true});},[]);
  useEffect(()=>{
    function outside(event){
      if(!popup.current?.contains(event.target)&&!anchor.current?.contains(event.target))setPicker(false);
    }
    document.addEventListener('pointerdown',outside,true);
    document.addEventListener('focusin',outside,true);
    return ()=>{
      document.removeEventListener('pointerdown',outside,true);
      document.removeEventListener('focusin',outside,true);
    };
  },[anchor,setPicker]);
  function keyDown(event){
    if(event.nativeEvent.isComposing||event.key!=='Escape')return;
    event.preventDefault();
    event.stopPropagation();
    setPicker(false);
    anchor.current.focus({preventScroll:true});
  }
  const query=filter.trim().toLowerCase();
  return createPortal(<div className="ai-picker" ref={popup} role="dialog" aria-label={t('引用文档')} onKeyDown={keyDown}>
    <input ref={search} value={filter} aria-label={t('筛选已打开的文档')} placeholder={t('筛选已打开的文档')} onChange={e=>setFilter(e.target.value)}/>
    <div className="ai-picker-list">
      {tabs.filter(tab=>tab.name.toLowerCase().includes(query)).map(tab=>
        <button key={tab.id} title={tab.path} disabled={busy} onClick={()=>items.select(tab)}>{tab.name}{tab.dirty && ' *'}</button>)}
    </div>
    <button disabled={busy} data-ai="browse" onClick={()=>items.select()}>{t('打开文件')}…</button>
  </div>,document.body);
}

export function AttachmentTools({items,tabs,busy}) {
  const input=useRef(),anchor=useRef();
  return <>
    <button className="icon-btn" ref={anchor} data-ai="reference" aria-label={t('引用文档')} title={t('引用文档')}
      disabled={busy} onClick={()=>items.setPicker(!items.picker)} aria-haspopup="dialog" aria-expanded={items.picker}><AtSign size={16}/></button>
    <button className="icon-btn" data-ai="photo" aria-label={t('添加图片')} title={t('添加图片')}
      disabled={busy} onClick={() => input.current.click()}><ImagePlus size={16}/></button>
    <input hidden ref={input} data-ai="images" type="file" multiple accept="image/png,image/jpeg,image/webp"
      onChange={e => {items.attach(Array.from(e.target.files)); e.target.value = '';}}/>
    {items.picker&&<DocumentPicker anchor={anchor} items={items} tabs={tabs} busy={busy}/>}
  </>;
}

export function Attachments({items,busy}) {
  const {docs,setDocs,images,setImages} = items;
  if (!docs.length && !images.length) return null;
  return <div className="ai-attachments">
    {!!docs.length && <small>{t('将发送添加时的文档快照')}</small>}
    {docs.map(doc => <div className="ai-row" key={doc.id}>
      <details className="ai-context"><summary>{doc.name} · {t('{count} 字符',{count:doc.content.length})}</summary>
        <pre>{doc.content}</pre></details>
      <button className="icon-btn" aria-label={t('移除引用')} disabled={busy}
        onClick={() => setDocs(docs.filter(d => d !== doc))}><X size={14}/></button>
    </div>)}
    {!!images.length && <><small>{t('需要视觉模型，每张最多 10 MB')}</small>
      <div className="ai-images">{images.map(item => <figure key={item.id}>
        <img src={item.url} alt={item.name} title={item.name}/>
        <button className="icon-btn" aria-label={t('移除引用')} disabled={busy}
          onClick={() => setImages(images.filter(i => i !== item))}><X size={13}/></button>
      </figure>)}</div></>}
  </div>;
}
