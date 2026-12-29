import {useLayoutEffect} from 'react';

// The prompt bar can scroll. Place its portalled menus against the visible
// control or the full toolbar, independently of the composer's scroll area.
export function useComposerPopup(anchor,popup,maxHeight,{matchRow=false}={}) {
  useLayoutEffect(()=>{
    const node=popup.current,button=anchor.current;
    const target=matchRow?button.closest('.ai-send'):button;
    function position(event) {
      if(event?.type==='scroll'&&node.contains(event.target))return;
      const box=target.getBoundingClientRect();
      const above=box.top-15,below=innerHeight-box.bottom-15;
      const flip=above<120&&below>above;
      if(matchRow)node.style.width=Math.min(box.width,innerWidth-16)+'px';
      node.style.maxHeight=Math.min(maxHeight,flip?below:above)+'px';
      node.style.left=Math.max(8,Math.min(box.right-node.offsetWidth,innerWidth-node.offsetWidth-8))+'px';
      node.style.top=flip?(box.bottom+7)+'px':'auto';
      node.style.bottom=flip?'auto':(innerHeight-box.top+7)+'px';
    }
    position();
    const resize=new ResizeObserver(position);
    resize.observe(target);
    resize.observe(node);
    window.addEventListener('resize',position);
    window.addEventListener('scroll',position,true);
    return ()=>{
      resize.disconnect();
      window.removeEventListener('resize',position);
      window.removeEventListener('scroll',position,true);
    };
  },[anchor,popup,maxHeight,matchRow]);
}
