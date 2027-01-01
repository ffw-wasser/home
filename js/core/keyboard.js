"use strict";
(() => {
  const root=document.documentElement,viewport=window.visualViewport;
  let active=null,host=null,raf=0,reportTimer=0,reportRevealPending=false,reportKeyboardOpen=false;
  const isManagedInput=element=>!element?.readOnly&&!element?.disabled&&(
    element instanceof HTMLInputElement&&["text","search","email","tel","url","number","password"].includes(element.type)||element instanceof HTMLTextAreaElement);
  const isPassword=element=>element instanceof HTMLInputElement&&element.type==="password";
  const isReportInput=element=>Boolean(element?.closest("#operationReportForm"));
  function cancelReportReveal(){
    clearTimeout(reportTimer);reportTimer=0;reportRevealPending=false;
  }
  // Safari already moves the caret into view. For long, page-scrolling reports,
  // wait for the keyboard animation, then help only once if the field is still obscured.
  // Never run this correction in response to a scroll event or while the user scrolls.
  function scheduleReportReveal(){
    if(!reportRevealPending||!active||!isReportInput(active))return;
    if((viewport?.scale||1)>1.05||innerHeight-(viewport?.height||innerHeight)<=120)return;
    const input=active;clearTimeout(reportTimer);
    reportTimer=setTimeout(()=>{
      reportTimer=0;reportRevealPending=false;
      if(input!==active||input!==document.activeElement||!input.isConnected||
         input.closest("#operationReportForm")?.hidden||(viewport?.scale||1)>1.05||
         innerHeight-(viewport?.height||innerHeight)<=120)return;
      const bounds=input.getBoundingClientRect(),top=(viewport?.offsetTop||0)+12,bottom=(viewport?.offsetTop||0)+(viewport?.height||innerHeight)-18;
      const available=bottom-top;
      if(available<=0||bounds.bottom<=bounds.top)return;
      // Tall text areas cannot fit in a short keyboard viewport. Leave an already
      // visible writing area and its caret alone rather than oscillating between edges.
      let delta=0;
      if(bounds.bottom-bounds.top<=available){
        if(bounds.top<top)delta=bounds.top-top;
        else if(bounds.bottom>bottom)delta=bounds.bottom-bottom;
      }else{
        const minimum=Math.min(48,available);
        if(bounds.top>bottom-minimum)delta=bounds.top-(bottom-minimum);
        else if(bounds.bottom<top+minimum)delta=bounds.bottom-(top+minimum);
      }
      if(Math.abs(delta)>2)window.scrollBy({top:delta,behavior:"instant"});
    },240);
  }
  function update(event){
    const height=viewport?viewport.height:innerHeight,top=viewport?viewport.offsetTop:0;
    const report=isReportInput(active)&&active===document.activeElement;
    if(report&&event?.type==="scroll")return;
    // In a report the visual viewport offset changes while scrolling. Its height,
    // not its offset, determines the bottom padding while the keyboard is present.
    const keyboardHeight=Math.max(0,innerHeight-height-(report?0:top));
    // Once the report field was made visible, keep its keyboard padding stable
    // through suggestion-bar/offset changes. A new focus or a real close may
    // recalculate it. In WebKit a padding mutation alone can move the caret/page.
    if(report&&reportKeyboardOpen&&keyboardHeight>120&&!reportRevealPending)return;
    if(report)reportKeyboardOpen=keyboardHeight>120;
    root.style.setProperty("--ios-visual-height",`${Math.max(120,height)}px`);
    root.style.setProperty("--ios-visual-top",`${report?0:Math.max(0,top)}px`);root.style.setProperty("--ios-keyboard-height",`${keyboardHeight}px`);
    document.body.classList.toggle("ios-keyboard-visible",keyboardHeight>120);
    if(!active||active!==document.activeElement)return;
    cancelAnimationFrame(raf);
    if(report){
      scheduleReportReveal();
      return;
    }
    raf=requestAnimationFrame(()=>{
      if(!active?.isConnected||active!==document.activeElement)return;
      const bounds=active.getBoundingClientRect(),visibleTop=(viewport?.offsetTop||0)+12;
      const action=keyboardHeight>120?host?.querySelector?.("[data-keyboard-action]"):null;
      const visibleBottom=(viewport?.offsetTop||0)+(viewport?.height||innerHeight)-18-(action?.getBoundingClientRect().height||0);
      if(bounds.top<visibleTop||bounds.bottom>visibleBottom){
        active.scrollIntoView({block:"center",inline:"nearest",behavior:"instant"});
        const after=active.getBoundingClientRect();
        const delta=after.bottom>visibleBottom?after.bottom-visibleBottom:after.top<visibleTop?after.top-visibleTop:0;
        if(delta&&!active.closest('dialog'))window.scrollBy({top:delta,behavior:'instant'});
      }
    });
  }
  function open(input){
    cancelReportReveal();cancelAnimationFrame(raf);reportKeyboardOpen=false;
    active=input;host?.classList.remove("ios-keyboard-host");
    host=input.closest("dialog,[role=dialog],[data-keyboard-action-host],.page-access-gate-critical,.cloud-sync-dialog,.panel")||input.parentElement;
    host?.classList.add("ios-keyboard-host");document.body.classList.toggle("ios-password-keyboard-open",isPassword(input));document.body.classList.toggle("ios-input-keyboard-open",!isPassword(input));
    if(isReportInput(input)){
      reportRevealPending=true;update();
    }else{
      update();
      // Ignore timers from an earlier field after the user has switched inputs.
      for(const delay of [80,280,520])setTimeout(()=>{if(active===input&&!isReportInput(active))update();},delay);
    }
  }
  function close(){
    cancelReportReveal();
    setTimeout(()=>{
      if(isManagedInput(document.activeElement))return;
      active=null;host?.classList.remove("ios-keyboard-host");host=null;reportKeyboardOpen=false;
      document.body.classList.remove("ios-password-keyboard-open","ios-input-keyboard-open","ios-keyboard-visible");
      root.style.removeProperty("--ios-visual-height");root.style.removeProperty("--ios-visual-top");root.style.removeProperty("--ios-keyboard-height");
    },140);
  }
  document.addEventListener("focusin",event=>{if(isManagedInput(event.target))open(event.target);});
  document.addEventListener("focusout",event=>{if(isManagedInput(event.target))close();});
  // A dialog may close while its textarea still owns focus in Safari.
  document.addEventListener("close",event=>{if(event.target===host){active?.blur();close();}},true);
  document.addEventListener("touchmove",()=>{if(isReportInput(active))cancelReportReveal();},{passive:true});
  document.addEventListener("wheel",()=>{if(isReportInput(active))cancelReportReveal();},{passive:true});
  viewport?.addEventListener("resize",update,{passive:true});viewport?.addEventListener("scroll",update,{passive:true});
  addEventListener("orientationchange",()=>setTimeout(update,180),{passive:true});
})();

